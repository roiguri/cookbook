import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { isBuiltAvatarUrl } from '@cookbook/core/avatar/avatar-url';
import { colors, fontStyles, radii, spacing, statusColors, typeScale } from '@/theme';
import { Button, Card, ConfirmDialog, useToast } from '@/components/ui';
import { useSession } from '@/context/SessionContext';
import { AuthService } from '@/services/auth/auth-service';
import { AvatarBuilder, AvatarUnsavedDialog, resolveAvatarImageSource } from './avatar-builder';
import { GoogleSignInButton } from './GoogleSignInButton';

export type AvatarTabRenderer = (props: {
  onDirtyChange: (dirty: boolean) => void;
  onSaved: () => void;
}) => React.ReactNode;

let registeredAvatarTabRenderer: AvatarTabRenderer | null = null;

export function registerAvatarTabRenderer(renderer: AvatarTabRenderer) {
  registeredAvatarTabRenderer = renderer;
}

type ProfileTabKey = 'info' | 'avatar' | 'security';

const PROFILE_TABS: Array<{ key: ProfileTabKey; label: string; testID: string }> = [
  { key: 'info', label: 'פרטים', testID: 'profile-tab-info' },
  { key: 'avatar', label: 'אווטאר', testID: 'profile-tab-avatar' },
  { key: 'security', label: 'אבטחה', testID: 'profile-tab-security' },
];

interface UserProfileSheetProps {
  onRequestClose: () => void;
  onAvatarDirtyChange?: (dirty: boolean) => void;
}

export function UserProfileSheet({ onRequestClose, onAvatarDirtyChange }: UserProfileSheetProps) {
  const insets = useSafeAreaInsets();
  const { user, profile, refreshProfile } = useSession();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<ProfileTabKey>('info');
  const [fullName, setFullName] = useState(profile?.fullName || user?.displayName || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [saving, setSaving] = useState(false);

  // Security tab state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [securityLoading, setSecurityLoading] = useState(false);
  const [securityMsg, setSecurityMsg] = useState('');
  const [securityErr, setSecurityErr] = useState('');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Avatar unsaved guard
  const [avatarDirty, setAvatarDirty] = useState(false);
  const [discardTarget, setDiscardTarget] = useState<(() => void) | null>(null);

  useEffect(() => {
    setFullName(profile?.fullName || user?.displayName || '');
    setBio(profile?.bio || '');
  }, [profile?.fullName, profile?.bio, user?.displayName]);

  const handleDirty = useCallback(
    (dirty: boolean) => {
      setAvatarDirty(dirty);
      onAvatarDirtyChange?.(dirty);
    },
    [onAvatarDirtyChange],
  );

  const guardAvatarDirty = (action: () => void) => {
    if (activeTab === 'avatar' && avatarDirty) {
      setDiscardTarget(() => action);
    } else {
      action();
    }
  };

  const providers = user?.providerIds || [];
  const hasPasswordProvider = providers.includes('password');
  const hasGoogleProvider = providers.includes('google.com');
  const isGoogleOnlyAccount = hasGoogleProvider && !hasPasswordProvider;

  const displayName = profile?.fullName || user?.displayName || 'משתמש';
  const email = user?.email || profile?.email || '';
  const initial = displayName.trim() ? displayName.trim().charAt(0).toUpperCase() : 'ש';
  const avatarUrl = profile?.avatarUrl || null;
  const avatarSource = resolveAvatarImageSource(avatarUrl);
  const builtAvatar = isBuiltAvatarUrl(avatarUrl);

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      await AuthService.updateProfile({ fullName, bio });
      await refreshProfile();
      showToast('הפרופיל נשמר', 'success');
    } catch (err: any) {
      showToast(err?.message || 'שמירת הפרופיל נכשלה', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async () => {
    setSecurityErr('');
    setSecurityMsg('');
    if (!currentPassword || newPassword.length < 6) {
      setSecurityErr('יש להזין סיסמה נוכחית וסיסמה חדשה בת 6 תווים לפחות.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setSecurityErr('הסיסמאות החדשות אינן תואמות.');
      return;
    }
    setSecurityLoading(true);
    try {
      await AuthService.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setSecurityMsg('הסיסמה עודכנה בהצלחה.');
      showToast('הסיסמה עודכנה בהצלחה', 'success');
    } catch (err: any) {
      setSecurityErr(err?.message || 'שינוי הסיסמה נכשל.');
    } finally {
      setSecurityLoading(false);
    }
  };

  const handleToggleGoogle = async () => {
    setSecurityErr('');
    setSecurityMsg('');
    setSecurityLoading(true);
    try {
      if (hasGoogleProvider) {
        await AuthService.unlinkGoogle();
        await refreshProfile();
        setSecurityMsg('חשבון Google נותק בהצלחה.');
      } else {
        const linked = await AuthService.linkWithGoogle();
        if (linked) {
          await refreshProfile();
          setSecurityMsg('חשבון Google חובר בהצלחה.');
        }
      }
    } catch (err: any) {
      setSecurityErr(err?.message || 'פעולת Google נכשלה.');
    } finally {
      setSecurityLoading(false);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    setDeleting(true);
    setSecurityErr('');
    try {
      await AuthService.deleteAccount(deletePassword || undefined);
      setDeleteDialogOpen(false);
      showToast('החשבון נמחק בהצלחה', 'info');
      onRequestClose();
      router.replace('/(tabs)/home');
    } catch (err: any) {
      setSecurityErr(err?.message || 'מחיקת החשבון נכשלה.');
      setDeleteDialogOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <View style={styles.root}>
      {/* Pinned Full-Width Underline Tabs (פרטים | אווטאר | אבטחה) */}
      <View style={styles.tabsBar} accessibilityRole="tablist">
        {PROFILE_TABS.map((tab) => {
          const selected = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              testID={tab.testID}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => {
                if (tab.key === activeTab) return;
                if (tab.key === 'avatar') {
                  setActiveTab('avatar');
                } else {
                  guardAvatarDirty(() => setActiveTab(tab.key));
                }
              }}
              style={({ pressed }) => [styles.tab, pressed && styles.tabPressed]}
            >
              <Text
                style={[styles.tabLabel, selected && styles.tabLabelActive]}
                maxFontSizeMultiplier={1.2}
              >
                {tab.label}
              </Text>
              {selected ? <View style={styles.tabIndicator} /> : null}
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, spacing.xl) },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        {activeTab === 'info' ? (
          <Card style={styles.sectionCard}>
            {/* Avatar Quick-Jump Row */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="עריכת אווטאר"
              onPress={() => setActiveTab('avatar')}
              style={({ pressed }) => [styles.avatarRow, pressed && styles.avatarRowPressed]}
            >
              <View style={[styles.avatarWrap, builtAvatar && styles.avatarBuiltRing]}>
                {avatarSource ? (
                  <Image
                    source={avatarSource}
                    style={styles.avatarImage}
                    contentFit={builtAvatar ? 'contain' : 'cover'}
                    cachePolicy="memory-disk"
                  />
                ) : (
                  <Text style={styles.avatarInitial} allowFontScaling={false}>
                    {initial}
                  </Text>
                )}
              </View>
              <View style={styles.avatarMeta}>
                {email ? (
                  <Text style={styles.emailText} numberOfLines={1}>
                    {email}
                  </Text>
                ) : null}
                <Text style={styles.avatarLinkText}>שינוי אווטאר</Text>
              </View>
              <Ionicons name="chevron-back" size={18} color={colors.ink3} />
            </Pressable>

            <View style={styles.cardDivider} />

            <View style={styles.field}>
              <Text style={styles.label}>שם תצוגה</Text>
              <TextInput
                testID="profile-fullname-input"
                value={fullName}
                onChangeText={setFullName}
                placeholder="שם מלא"
                placeholderTextColor={colors.ink4}
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>קצת עליי</Text>
                <Text style={styles.counter}>{bio.length}/160</Text>
              </View>
              <TextInput
                testID="profile-bio-input"
                value={bio}
                onChangeText={(t) => setBio(t.slice(0, 160))}
                maxLength={160}
                multiline
                numberOfLines={3}
                placeholder="ספרו בקצרה על הבישול שלכם..."
                placeholderTextColor={colors.ink4}
                style={[styles.input, styles.bioInput]}
              />
            </View>

            <Button
              label="שמור שינויים"
              onPress={handleSaveProfile}
              loading={saving}
              fullWidth
              testID="profile-save-btn"
            />
          </Card>
        ) : null}

        {activeTab === 'avatar' ? (
          <View style={styles.tabBody}>
            {registeredAvatarTabRenderer ? (
              registeredAvatarTabRenderer({
                onDirtyChange: handleDirty,
                onSaved: () => {
                  handleDirty(false);
                  void refreshProfile();
                },
              })
            ) : (
              <AvatarBuilder
                onDirtyChange={handleDirty}
                onSaved={() => {
                  handleDirty(false);
                  void refreshProfile();
                }}
              />
            )}
          </View>
        ) : null}

        {activeTab === 'security' ? (
          <View style={styles.tabBody}>
            {securityErr ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{securityErr}</Text>
              </View>
            ) : null}
            {securityMsg ? (
              <View style={styles.successBox}>
                <Text style={styles.successText}>{securityMsg}</Text>
              </View>
            ) : null}

            <Card style={styles.sectionCard}>
              <Text style={styles.secHeading}>שינוי סיסמה</Text>
              {hasPasswordProvider ? (
                <View style={styles.secFields}>
                  <TextInput
                    testID="profile-current-password-input"
                    value={currentPassword}
                    onChangeText={setCurrentPassword}
                    secureTextEntry
                    placeholder="סיסמה נוכחית"
                    placeholderTextColor={colors.ink4}
                    style={styles.input}
                  />
                  <TextInput
                    testID="profile-new-password-input"
                    value={newPassword}
                    onChangeText={setNewPassword}
                    secureTextEntry
                    placeholder="סיסמה חדשה"
                    placeholderTextColor={colors.ink4}
                    style={styles.input}
                  />
                  <TextInput
                    testID="profile-confirm-new-password-input"
                    value={confirmNewPassword}
                    onChangeText={setConfirmNewPassword}
                    secureTextEntry
                    placeholder="אימות סיסמה חדשה"
                    placeholderTextColor={colors.ink4}
                    style={styles.input}
                  />
                  <Button
                    label="עדכן סיסמה"
                    onPress={handleChangePassword}
                    loading={securityLoading}
                    fullWidth
                    testID="profile-change-password-btn"
                  />
                </View>
              ) : (
                <Text style={styles.mutedNote}>
                  החשבון שלך משתמש ב-Google Sign-In — אימות בסיסמה אינו מופעל.
                </Text>
              )}
            </Card>

            <Card style={styles.sectionCard}>
              <Text style={styles.secHeading}>חשבונות מחוברים</Text>
              <GoogleSignInButton
                label={hasGoogleProvider ? 'ניתוק של חשבון Google' : 'חיבור של חשבון Google'}
                onPress={handleToggleGoogle}
                loading={securityLoading}
                disabled={isGoogleOnlyAccount}
                testID="profile-google-link-btn"
              />
              {isGoogleOnlyAccount ? (
                <Text style={styles.mutedNote}>
                  זהו אמצעי ההתחברות היחיד שלך — לא ניתן לנתק את חשבון Google ללא סיסמה.
                </Text>
              ) : null}
            </Card>

            <Card style={[styles.sectionCard, styles.dangerCard]}>
              <Text style={styles.dangerHeading}>אזור מסוכן</Text>
              <Text style={styles.mutedNote}>
                מחיקת החשבון תסיר את הפרופיל, האווטאר, הארוחה הפעילה והתראות המכשיר לצמיתות.
              </Text>
              <Button
                label="מחק חשבון"
                variant="danger"
                onPress={() => setDeleteDialogOpen(true)}
                fullWidth
                testID="profile-delete-btn"
              />
            </Card>
          </View>
        ) : null}
      </ScrollView>

      <ConfirmDialog
        visible={deleteDialogOpen}
        title="מחיקת חשבון"
        message="פעולה זו אינה ניתנת לביטול. האם למחוק את החשבון לצמיתות?"
        confirmLabel="מחק לצמיתות"
        destructive
        loading={deleting}
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={handleConfirmDeleteAccount}
        confirmTestID="confirm-delete-account-btn"
      >
        {hasPasswordProvider ? (
          <TextInput
            value={deletePassword}
            onChangeText={setDeletePassword}
            secureTextEntry
            placeholder="סיסמה לאימות (אופציונלי אם התחברת כעת)"
            placeholderTextColor={colors.ink4}
            style={styles.input}
          />
        ) : null}
      </ConfirmDialog>

      <AvatarUnsavedDialog
        visible={Boolean(discardTarget)}
        onKeepEditing={() => setDiscardTarget(null)}
        onDiscard={() => {
          const fn = discardTarget;
          setDiscardTarget(null);
          handleDirty(false);
          fn?.();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  tabsBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
    backgroundColor: colors.surface0,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    paddingVertical: 11,
    position: 'relative',
  },
  tabPressed: {
    opacity: 0.72,
  },
  tabLabel: {
    fontSize: 14.5,
    ...fontStyles.bodyMedium,
    color: colors.ink3,
    includeFontPadding: false,
  },
  tabLabelActive: {
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
  tabIndicator: {
    position: 'absolute',
    bottom: 0,
    left: spacing.md,
    right: spacing.md,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  tabBody: {
    gap: spacing.md,
  },
  sectionCard: {
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surface1,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 2,
    borderRadius: radii.md,
  },
  avatarRowPressed: {
    opacity: 0.72,
  },
  avatarWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  avatarBuiltRing: {
    borderWidth: 2,
    borderColor: colors.primaryDark,
    backgroundColor: colors.surface1,
  },
  avatarImage: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  avatarInitial: {
    color: colors.buttonColor,
    fontSize: typeScale.step1,
    ...fontStyles.bodyBold,
    includeFontPadding: false,
  },
  avatarMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  emailText: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
  avatarLinkText: {
    fontSize: 13,
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
    textAlign: 'left',
  },
  cardDivider: {
    height: 1,
    backgroundColor: colors.hairline,
  },
  field: {
    gap: 6,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyMedium,
    color: colors.ink2,
    textAlign: 'left',
  },
  counter: {
    fontSize: 12,
    ...fontStyles.body,
    color: colors.ink3,
  },
  input: {
    backgroundColor: colors.surface0,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    fontSize: typeScale.step0,
    ...fontStyles.body,
    color: colors.ink,
    textAlign: 'right',
  },
  bioInput: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
  dangerCard: {
    borderColor: colors.secondaryLight,
  },
  secHeading: {
    fontSize: typeScale.step0,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
  },
  dangerHeading: {
    fontSize: typeScale.step0,
    ...fontStyles.bodyBold,
    color: colors.secondary,
    textAlign: 'left',
  },
  secFields: {
    gap: spacing.sm,
  },
  mutedNote: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.body,
    color: colors.ink3,
    lineHeight: 20,
    textAlign: 'left',
  },
  errorBox: {
    backgroundColor: statusColors.rejectedBg,
    borderRadius: radii.sm,
    padding: spacing.md,
  },
  errorText: {
    color: statusColors.rejectedText,
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyMedium,
    textAlign: 'left',
  },
  successBox: {
    backgroundColor: statusColors.approvedBg,
    borderRadius: radii.sm,
    padding: spacing.md,
  },
  successText: {
    color: statusColors.approvedText,
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyMedium,
    textAlign: 'left',
  },
});
