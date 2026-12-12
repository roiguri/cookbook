import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, spacing, statusColors, typeScale } from '@/theme';
import { Button, ConfirmDialog, ModalSheet, useToast } from '@/components/ui';
import { AnnouncementService } from '@/services/admin/announcement-service';

const MAX_TITLE_LEN = 120;
const MAX_BODY_LEN = 300;
const NAME_SIGNAL = '{{name}}';

const LINK_PRESETS = [
  { id: 'home', label: 'דף הבית', url: '/home' },
  { id: 'library', label: 'הספרייה שלי', url: '/my-recipes' },
  { id: 'categories', label: 'כל המתכונים', url: '/categories' },
  { id: 'propose', label: 'מתכון חדש', url: '/propose-recipe' },
  { id: 'custom', label: 'נתיב מותאם', url: '' },
] as const;

type LinkPresetId = (typeof LINK_PRESETS)[number]['id'];

function extractFirstName(fullName?: string | null): string {
  const trimmed = String(fullName || '').trim();
  if (!trimmed) return 'חבר/ה';
  return trimmed.split(/\s+/)[0] || 'חבר/ה';
}

function renderPreviewText(template: string, firstName: string): string {
  return template.replace(/\{\{\s*name\s*\}\}/gi, firstName);
}

export interface AnnouncementModalProps {
  visible: boolean;
  managerName?: string | null;
  onClose: () => void;
}

export function AnnouncementModal({ visible, managerName, onClose }: AnnouncementModalProps) {
  const { showToast } = useToast();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [activeField, setActiveField] = useState<'title' | 'body'>('body');
  const [linkPreset, setLinkPreset] = useState<LinkPresetId>('home');
  const [customUrl, setCustomUrl] = useState('/recipe?id=');
  const [sendingTest, setSendingTest] = useState(false);
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const previewFirstName = useMemo(() => extractFirstName(managerName), [managerName]);

  useEffect(() => {
    if (!visible) {
      setConfirmOpen(false);
    }
  }, [visible]);

  const resolvedUrl = useMemo(() => {
    if (linkPreset === 'custom') {
      const trimmed = customUrl.trim();
      return trimmed.startsWith('/') ? trimmed : '/home';
    }
    const found = LINK_PRESETS.find((p) => p.id === linkPreset);
    return found?.url || '/home';
  }, [linkPreset, customUrl]);

  const customUrlInvalid = useMemo(() => {
    if (linkPreset !== 'custom') return false;
    const trimmed = customUrl.trim();
    return !trimmed.startsWith('/') || trimmed.length < 2;
  }, [linkPreset, customUrl]);

  const canSend = useMemo(() => {
    return (
      title.trim().length > 0 &&
      body.trim().length > 0 &&
      !customUrlInvalid &&
      !sendingTest &&
      !sendingBroadcast
    );
  }, [title, body, customUrlInvalid, sendingTest, sendingBroadcast]);

  const handleInsertNameSignal = useCallback(() => {
    if (activeField === 'title') {
      setTitle((prev) => {
        const next = prev ? `${prev} ${NAME_SIGNAL}` : NAME_SIGNAL;
        return next.slice(0, MAX_TITLE_LEN);
      });
    } else {
      setBody((prev) => {
        const next = prev ? `${prev} ${NAME_SIGNAL}` : NAME_SIGNAL;
        return next.slice(0, MAX_BODY_LEN);
      });
    }
  }, [activeField]);

  const handleSendTest = useCallback(async () => {
    if (!canSend) return;
    setSendingTest(true);
    try {
      const res = await AnnouncementService.send({
        title,
        body,
        url: resolvedUrl,
        testOnly: true,
      });
      if (res.sent > 0) {
        showToast(`התראת בדיקה נשלחה אליך (${res.sent} מכשירים)`, 'success', 3500);
      } else {
        showToast('לא נמצאו מכשירים רשומים להתראות בחשבון שלך', 'info', 3800);
      }
    } catch {
      showToast('שליחת הבדיקה נכשלה. נסו שוב.', 'error');
    } finally {
      setSendingTest(false);
    }
  }, [canSend, title, body, resolvedUrl, showToast]);

  const handleConfirmBroadcast = useCallback(async () => {
    if (!canSend) return;
    setSendingBroadcast(true);
    try {
      const res = await AnnouncementService.send({
        title,
        body,
        url: resolvedUrl,
        testOnly: false,
      });
      setConfirmOpen(false);
      setTitle('');
      setBody('');
      setLinkPreset('home');
      showToast(
        res.sent > 0
          ? `ההודעה נשלחה בהצלחה ל־${res.sent} מכשירים`
          : 'לא נמצאו משתמשים עם התראות פעילות בקטגוריה זו',
        res.sent > 0 ? 'success' : 'info',
        4000,
      );
      onClose();
    } catch {
      showToast('שליחת ההודעה נכשלה. נסו שוב.', 'error');
    } finally {
      setSendingBroadcast(false);
    }
  }, [canSend, title, body, resolvedUrl, showToast, onClose]);

  const previewTitle = renderPreviewText(title.trim() || 'כותרת ההתראה', previewFirstName);
  const previewBody = renderPreviewText(
    body.trim() || 'תוכן ההודעה שיופיע בהתראה במכשירי המשתמשים...',
    previewFirstName,
  );

  return (
    <>
      <ModalSheet
        visible={visible}
        testID="announcement-modal"
        title="שליחת הודעה למשתמשים"
        onClose={() => {
          if (!sendingTest && !sendingBroadcast) onClose();
        }}
        footer={
          <View style={styles.footerRow}>
            <Button
              testID="announcement-test-btn"
              label={sendingTest ? 'שולח בדיקה...' : 'שלח בדיקה אליי'}
              variant="secondary"
              size="md"
              disabled={!canSend}
              loading={sendingTest}
              onPress={() => {
                void handleSendTest();
              }}
              style={styles.footerBtn}
            />
            <Button
              testID="announcement-send-btn"
              label="שלח לכולם"
              variant="primary"
              size="md"
              disabled={!canSend}
              loading={sendingBroadcast}
              onPress={() => setConfirmOpen(true)}
              style={styles.footerBtn}
            />
          </View>
        }
      >
        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Signals Bar */}
          <View style={styles.signalsWrap}>
            <Text style={styles.fieldLabel}>משתנים דינמיים (לחצו להוספה לשדה הפעיל):</Text>
            <View style={styles.chipsRow}>
              <Pressable
                testID="announcement-signal-name"
                accessibilityRole="button"
                accessibilityLabel="הוסף שם המשתמש"
                onPress={handleInsertNameSignal}
                style={({ pressed }) => [styles.signalChip, pressed && styles.chipPressed]}
              >
                <Ionicons name="add-circle-outline" size={15} color={colors.primaryDark} />
                <Text style={styles.signalChipText}>שם המשתמש ({NAME_SIGNAL})</Text>
              </Pressable>
            </View>
          </View>

          {/* Title Input */}
          <View style={styles.fieldGroup}>
            <View style={styles.fieldHeader}>
              <Text style={styles.fieldLabel}>כותרת</Text>
              <Text style={styles.charCount}>
                {title.length}/{MAX_TITLE_LEN}
              </Text>
            </View>
            <TextInput
              testID="announcement-title-input"
              value={title}
              onChangeText={(t) => setTitle(t.slice(0, MAX_TITLE_LEN))}
              onFocus={() => setActiveField('title')}
              placeholder="לדוגמה: היי {{name}}, יש עדכון חדש!"
              placeholderTextColor={colors.ink4}
              style={styles.input}
              maxLength={MAX_TITLE_LEN}
            />
          </View>

          {/* Body Input */}
          <View style={styles.fieldGroup}>
            <View style={styles.fieldHeader}>
              <Text style={styles.fieldLabel}>תוכן ההודעה</Text>
              <Text style={styles.charCount}>
                {body.length}/{MAX_BODY_LEN}
              </Text>
            </View>
            <TextInput
              testID="announcement-body-input"
              value={body}
              onChangeText={(t) => setBody(t.slice(0, MAX_BODY_LEN))}
              onFocus={() => setActiveField('body')}
              placeholder="כתבו כאן את תוכן ההתראה..."
              placeholderTextColor={colors.ink4}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              style={[styles.input, styles.textArea]}
              maxLength={MAX_BODY_LEN}
            />
          </View>

          {/* Deep-link target */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>לאן תפתח הלחיצה על ההתראה?</Text>
            <View style={styles.chipsRow}>
              {LINK_PRESETS.map((preset) => {
                const selected = linkPreset === preset.id;
                return (
                  <Pressable
                    key={preset.id}
                    testID={`announcement-link-${preset.id}`}
                    accessibilityRole="button"
                    onPress={() => setLinkPreset(preset.id)}
                    style={[styles.presetChip, selected && styles.presetChipSelected]}
                  >
                    <Text
                      style={[styles.presetChipText, selected && styles.presetChipTextSelected]}
                    >
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {linkPreset === 'custom' ? (
              <View style={styles.customUrlWrap}>
                <TextInput
                  testID="announcement-custom-url-input"
                  value={customUrl}
                  onChangeText={setCustomUrl}
                  placeholder="/recipe?id=..."
                  placeholderTextColor={colors.ink4}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[styles.input, styles.ltrInput, customUrlInvalid && styles.inputError]}
                />
                {customUrlInvalid ? (
                  <Text style={styles.errorHint}>
                    הנתיב חייב להתחיל ב־/ (לדוגמה: /recipe?id=123)
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* Live Preview */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>תצוגה מקדימה (כפי שתיראה אצלך):</Text>
            <View style={styles.previewCard}>
              <View style={styles.previewHeader}>
                <Ionicons name="notifications" size={14} color={colors.primaryDark} />
                <Text style={styles.previewAppName}>Cookbook</Text>
                <Text style={styles.previewRoute} numberOfLines={1}>
                  {resolvedUrl}
                </Text>
              </View>
              <Text style={styles.previewTitle} numberOfLines={2}>
                {previewTitle}
              </Text>
              <Text style={styles.previewBody} numberOfLines={4}>
                {previewBody}
              </Text>
            </View>
          </View>

          <Text style={styles.footnote}>
            ההודעה תישלח רק למשתמשים שהפעילו התראות ולא כיבו את קטגוריית ״עדכוני אפליקציה והודעות״.
          </Text>
        </ScrollView>
      </ModalSheet>

      <ConfirmDialog
        visible={confirmOpen}
        testID="announcement-confirm-dialog"
        title="שליחת הודעה לכולם"
        message={`לשלוח את ההתראה ״${title.trim()}״ לכל המשתמשים הרשומים?`}
        confirmLabel="שלח עכשיו"
        cancelLabel="ביטול"
        loading={sendingBroadcast}
        onConfirm={() => {
          void handleConfirmBroadcast();
        }}
        onCancel={() => {
          if (!sendingBroadcast) setConfirmOpen(false);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  signalsWrap: {
    gap: spacing.xs,
  },
  fieldGroup: {
    gap: spacing.xs,
  },
  fieldHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldLabel: {
    ...fontStyles.bodyMedium,
    fontSize: typeScale.stepMinus1,
    color: colors.ink2,
    textAlign: 'left',
  },
  charCount: {
    ...fontStyles.body,
    fontSize: 12,
    color: colors.ink4,
  },
  input: {
    backgroundColor: colors.surface0,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    ...fontStyles.body,
    fontSize: typeScale.step0,
    color: colors.ink,
    textAlign: 'right',
  },
  ltrInput: {
    textAlign: 'left',
    writingDirection: 'ltr',
  },
  inputError: {
    borderColor: colors.secondary,
  },
  textArea: {
    minHeight: 84,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  signalChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  chipPressed: {
    opacity: 0.75,
  },
  signalChipText: {
    ...fontStyles.bodyMedium,
    fontSize: 12.5,
    color: colors.primaryDark,
  },
  presetChip: {
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
  },
  presetChipSelected: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  presetChipText: {
    ...fontStyles.bodyMedium,
    fontSize: 12.5,
    color: colors.ink2,
  },
  presetChipTextSelected: {
    color: colors.buttonColor,
  },
  customUrlWrap: {
    marginTop: spacing.xs,
    gap: 4,
  },
  errorHint: {
    ...fontStyles.body,
    fontSize: 12,
    color: colors.secondary,
    textAlign: 'left',
  },
  previewCard: {
    backgroundColor: colors.surface0,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    padding: spacing.md,
    gap: 4,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  previewAppName: {
    ...fontStyles.bodyBold,
    fontSize: 12,
    color: colors.primaryDark,
  },
  previewRoute: {
    ...fontStyles.body,
    fontSize: 11,
    color: colors.ink4,
    marginStart: 'auto',
    maxWidth: 160,
  },
  previewTitle: {
    ...fontStyles.bodyBold,
    fontSize: typeScale.step0,
    color: colors.ink,
    textAlign: 'left',
  },
  previewBody: {
    ...fontStyles.body,
    fontSize: typeScale.stepMinus1,
    color: colors.ink2,
    lineHeight: 19,
    textAlign: 'left',
  },
  footnote: {
    ...fontStyles.body,
    fontSize: 12,
    color: colors.ink3,
    lineHeight: 17,
    textAlign: 'left',
  },
  footerRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  footerBtn: {
    flex: 1,
  },
});
