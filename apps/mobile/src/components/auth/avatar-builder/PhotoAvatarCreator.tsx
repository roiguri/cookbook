import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import {
  AVATAR_COLOR_OPTIONS,
  AVATAR_HEADWEAR_OPTIONS,
  AVATAR_HELD_ITEM_OPTIONS,
  AVATAR_OUTFIT_OPTIONS,
} from '@cookbook/core/avatar/avatar-catalog';
import { colors, fontStyles, radii, shadows, spacing, statusColors } from '@/theme';
import { PressableScale, useToast } from '@/components/ui';
import { AvatarGenService, type GeneratedAvatarResult } from '@/services/users/avatar-gen-service';

export interface PhotoAvatarCreatorProps {
  uid: string;
  hasExistingCustomAvatar: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onSavedCustomAvatar: (downloadUrl: string) => Promise<void>;
}

/**
 * Approved/manager-only "Create Avatar from Photo" studio card.
 * Lets users pick/snap a photo, choose headwear (incl. bandana), outfit, color,
 * and optional held kitchen item, generate a Style C clay avatar via Gemini,
 * preview it, tweak options on retry, and save.
 */
export function PhotoAvatarCreator({
  uid,
  hasExistingCustomAvatar,
  onDirtyChange,
  onSavedCustomAvatar,
}: PhotoAvatarCreatorProps) {
  const { showToast } = useToast();

  const [expanded, setExpanded] = useState(false);
  const [sourceUri, setSourceUri] = useState<string | null>(null);
  const [headwear, setHeadwear] = useState('none');
  const [outfit, setOutfit] = useState('apron');
  const [color, setColor] = useState('sage');
  const [heldItem, setHeldItem] = useState('none');

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generated, setGenerated] = useState<GeneratedAvatarResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    onDirtyChange(Boolean(generated));
  }, [generated, onDirtyChange]);

  const pickPhoto = async (mode: 'library' | 'camera') => {
    setErrorMsg(null);
    try {
      if (mode === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          showToast('נדרשת הרשאת מצלמה כדי לצלם תמונה', 'error');
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          showToast('נדרשת הרשאת גלריה כדי לבחור תמונה', 'error');
          return;
        }
      }

      const pickerFn =
        mode === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;

      const res = await pickerFn({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });

      if (!res.canceled && res.assets?.[0]?.uri) {
        setSourceUri(res.assets[0].uri);
        setGenerated(null);
        setExpanded(true);
      }
    } catch (err: any) {
      showToast(err?.message || 'בחירת התמונה נכשלה', 'error');
    }
  };

  const handleGenerate = async () => {
    if (!sourceUri || generating) return;
    setGenerating(true);
    setErrorMsg(null);
    try {
      const result = await AvatarGenService.generateFromPhotoUri(sourceUri, {
        headwear,
        outfit,
        color,
        heldItem,
      });
      setGenerated(result);
    } catch (err: any) {
      const msg =
        err?.message ||
        'לא הצלחנו ליצור אווטאר מהתמונה הזו. נסו תמונה ברורה יותר של הפנים בתאורה טובה.';
      setErrorMsg(msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleEditAndRetry = () => {
    if (saving || generating) return;
    setGenerated(null);
    setErrorMsg(null);
  };

  const handleSaveGenerated = async () => {
    if (!generated || saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const url = await AvatarGenService.uploadGeneratedAvatar(
        uid,
        generated.base64,
        generated.mimeType,
      );
      await onSavedCustomAvatar(url);
      setGenerated(null);
      setSourceUri(null);
      setExpanded(false);
    } catch (err: any) {
      setErrorMsg(err?.message || 'שמירת האווטאר נכשלה. נסו שוב.');
    } finally {
      setSaving(false);
    }
  };

  const previewDataUri = generated
    ? `data:${generated.mimeType || 'image/png'};base64,${generated.base64}`
    : null;

  const renderChipGroup = (
    label: string,
    options: ReadonlyArray<{ id: string; label: string }>,
    currentVal: string,
    onChange: (id: string) => void,
  ) => (
    <View style={styles.optionGroup}>
      <Text style={styles.optionLabel}>{label}</Text>
      <View style={styles.chipRow}>
        {options.map((opt) => {
          const active = currentVal === opt.id;
          return (
            <Pressable
              key={opt.id}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              disabled={generating}
              onPress={() => onChange(opt.id)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{opt.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  return (
    <View testID="photo-avatar-creator" style={styles.card}>
      <Pressable
        testID="photo-avatar-toggle"
        accessibilityRole="button"
        onPress={() => setExpanded((prev) => !prev)}
        style={styles.headerRow}
      >
        <View style={styles.sparkIcon}>
          <Ionicons name="sparkles" size={18} color={colors.primaryDark} />
        </View>
        <View style={styles.headerMeta}>
          <Text style={styles.headerTitle}>צור אווטאר אישי מתמונה</Text>
          <Text style={styles.headerSub}>
            מעלים סלפי וה-AI יוצר דמות חימר תואמת לסגנון האפליקציה
          </Text>
        </View>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.ink3} />
      </Pressable>

      {expanded ? (
        <View style={styles.body}>
          {generating ? (
            /* Clean centered loading state */
            <View style={styles.loadingBox}>
              <View style={styles.loadingCircle}>
                <ActivityIndicator size="large" color={colors.primary} />
              </View>
              <Text style={styles.loadingTitle}>מפסל את האווטאר שלך בחימר...</Text>
              <Text style={styles.loadingSub}>זה לוקח בדרך כלל כמה שניות</Text>
            </View>
          ) : previewDataUri ? (
            /* Preview state (after generation) */
            <View style={styles.previewBox}>
              <View style={styles.generatedCircle}>
                <Image source={{ uri: previewDataUri }} style={styles.fullImg} resizeMode="cover" />
              </View>
              {hasExistingCustomAvatar ? (
                <Text style={styles.replaceHint}>שמירה תחליף את האווטאר האישי הקיים שלך</Text>
              ) : null}
              {generated ? (
                <Text style={styles.quotaText}>
                  נותרו {generated.remainingToday} מתוך {generated.dailyLimit} יצירות להיום
                </Text>
              ) : null}
              <View style={styles.previewActions}>
                <PressableScale
                  testID="photo-avatar-save-btn"
                  accessibilityRole="button"
                  disabled={saving}
                  onPress={() => {
                    void handleSaveGenerated();
                  }}
                  style={[styles.primaryBtn, saving && styles.btnDisabled]}
                >
                  {saving ? (
                    <ActivityIndicator size="small" color={colors.surface0} />
                  ) : (
                    <Ionicons name="checkmark-circle-outline" size={18} color={colors.surface0} />
                  )}
                  <Text style={styles.primaryBtnText}>
                    {saving ? 'שומר...' : 'שמור כאווטאר שלי'}
                  </Text>
                </PressableScale>

                <Pressable
                  testID="photo-avatar-retry-btn"
                  accessibilityRole="button"
                  disabled={saving}
                  onPress={handleEditAndRetry}
                  style={styles.secondaryBtn}
                >
                  <Ionicons name="options-outline" size={16} color={colors.primaryDark} />
                  <Text style={styles.secondaryBtnText}>שנה אפשרויות ונסה שוב</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            /* Form state: photo selection + separated styling chips */
            <>
              {sourceUri ? (
                <View style={styles.selectedPhotoCard}>
                  <View style={styles.sourceThumbWrap}>
                    <Image source={{ uri: sourceUri }} style={styles.fullImg} resizeMode="cover" />
                  </View>
                  <View style={styles.selectedPhotoMeta}>
                    <Text style={styles.selectedPhotoTitle}>התמונה מוכנה</Text>
                    <Text style={styles.selectedPhotoSub}>
                      אפשר לבחור עיצוב למטה או להחליף תמונה
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="הסר תמונה"
                    onPress={() => setSourceUri(null)}
                    style={styles.clearPhotoBtn}
                  >
                    <Ionicons name="close" size={18} color={colors.ink3} />
                  </Pressable>
                </View>
              ) : null}

              <View style={styles.pickBtnsRow}>
                <Pressable
                  testID="photo-avatar-gallery-btn"
                  accessibilityRole="button"
                  onPress={() => {
                    void pickPhoto('library');
                  }}
                  style={styles.pickBtn}
                >
                  <Ionicons name="images-outline" size={17} color={colors.primaryDark} />
                  <Text style={styles.pickBtnText} numberOfLines={1}>
                    {sourceUri ? 'החלף מגלריה' : 'בחר מגלריה'}
                  </Text>
                </Pressable>
                <Pressable
                  testID="photo-avatar-camera-btn"
                  accessibilityRole="button"
                  onPress={() => {
                    void pickPhoto('camera');
                  }}
                  style={styles.pickBtn}
                >
                  <Ionicons name="camera-outline" size={17} color={colors.primaryDark} />
                  <Text style={styles.pickBtnText} numberOfLines={1}>
                    {sourceUri ? 'צלם מחדש' : 'צלם תמונה'}
                  </Text>
                </Pressable>
              </View>

              {renderChipGroup('כיסוי ראש', AVATAR_HEADWEAR_OPTIONS, headwear, setHeadwear)}
              {renderChipGroup('לבוש', AVATAR_OUTFIT_OPTIONS, outfit, setOutfit)}
              {renderChipGroup('צבע', AVATAR_COLOR_OPTIONS, color, setColor)}
              {renderChipGroup('אביזר ביד', AVATAR_HELD_ITEM_OPTIONS, heldItem, setHeldItem)}

              <PressableScale
                testID="photo-avatar-generate-btn"
                accessibilityRole="button"
                disabled={!sourceUri}
                onPress={() => {
                  void handleGenerate();
                }}
                style={[styles.primaryBtn, !sourceUri && styles.btnDisabled]}
              >
                <Ionicons name="sparkles-outline" size={18} color={colors.surface0} />
                <Text style={styles.primaryBtnText}>צור אווטאר</Text>
              </PressableScale>
            </>
          )}

          {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.xl,
    backgroundColor: colors.surface0,
    borderWidth: 1,
    borderColor: colors.primary,
    overflow: 'hidden',
    ...shadows.level1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: statusColors.approvedBg,
  },
  sparkIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerMeta: {
    flex: 1,
    gap: 2,
  },
  headerTitle: {
    fontSize: 14.5,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    textAlign: 'left',
  },
  headerSub: {
    fontSize: 12,
    ...fontStyles.body,
    color: colors.ink2,
    textAlign: 'left',
  },
  body: {
    padding: spacing.md,
    gap: spacing.md,
  },
  selectedPhotoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.xs,
    paddingEnd: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  sourceThumbWrap: {
    width: 56,
    height: 56,
    borderRadius: radii.md,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
  },
  selectedPhotoMeta: {
    flex: 1,
    gap: 2,
  },
  selectedPhotoTitle: {
    fontSize: 13.5,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
  },
  selectedPhotoSub: {
    fontSize: 11.5,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
  clearPhotoBtn: {
    padding: 6,
    borderRadius: radii.pill,
  },
  fullImg: {
    width: '100%',
    height: '100%',
  },
  pickBtnsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  pickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
  },
  pickBtnText: {
    fontSize: 13,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  optionGroup: {
    gap: 6,
  },
  optionLabel: {
    fontSize: 12.5,
    ...fontStyles.bodyBold,
    color: colors.ink2,
    textAlign: 'left',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  chipActive: {
    backgroundColor: statusColors.approvedBg,
    borderColor: colors.primary,
  },
  chipText: {
    fontSize: 12.5,
    ...fontStyles.bodyMedium,
    color: colors.ink2,
  },
  chipTextActive: {
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    paddingHorizontal: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.primary,
  },
  btnDisabled: {
    opacity: 0.5,
  },
  primaryBtnText: {
    fontSize: 14.5,
    ...fontStyles.bodyBold,
    color: colors.surface0,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
  },
  secondaryBtnText: {
    fontSize: 13.5,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  loadingBox: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    gap: spacing.sm,
  },
  loadingCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: statusColors.approvedBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingTitle: {
    fontSize: 15,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'center',
  },
  loadingSub: {
    fontSize: 12.5,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'center',
  },
  previewBox: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  generatedCircle: {
    width: 136,
    height: 136,
    borderRadius: 68,
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: colors.primary,
    backgroundColor: colors.surface2,
  },
  replaceHint: {
    fontSize: 12,
    ...fontStyles.bodyMedium,
    color: statusColors.pendingText,
    textAlign: 'center',
  },
  quotaText: {
    fontSize: 12,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'center',
  },
  previewActions: {
    width: '100%',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  errorText: {
    fontSize: 12.5,
    ...fontStyles.bodyMedium,
    color: statusColors.rejectedText,
    textAlign: 'center',
  },
});
