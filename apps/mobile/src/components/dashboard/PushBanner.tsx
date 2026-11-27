import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  type AppStateStatus,
  Linking,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontFamilies, radii, shadows, spacing, statusColors, typeScale } from '@/theme';
import { Button, PressableScale, useToast } from '@/components/ui';
import {
  NotificationService,
  PUSH_STATUS_ACTIVE_LABEL,
  type PushPermissionStatus,
} from '@/services/users/notification-service';

export interface PushBannerProps {
  uid: string;
}

export function PushBanner({ uid }: PushBannerProps) {
  const { showToast } = useToast();
  const [status, setStatus] = useState<PushPermissionStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const pendingAutoEnableAfterSettingsRef = useRef(false);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  const loadStatus = useCallback(async () => {
    if (!uid) {
      setStatus(null);
      return;
    }
    const next = await NotificationService.getStatus(uid);
    setStatus(next);
  }, [uid]);

  useEffect(() => {
    void loadStatus();
    const unsub = NotificationService.subscribeStatusChange(() => {
      void loadStatus();
    });
    return unsub;
  }, [loadStatus]);

  const handleEnable = useCallback(async () => {
    if (!uid || busy) return;
    setBusy(true);
    try {
      const result = await NotificationService.enable(uid);
      setStatus(result.status);
      if (result.ok) {
        showToast('התראות הופעלו במכשיר זה', 'success');
      } else if (result.reason === 'denied') {
        showToast('המכשיר חסם את ההתראות. ניתן לאפשר אותן בהגדרות המכשיר.', 'error', 4200);
      } else if (result.reason === 'not-granted') {
        showToast('הרשאת ההתראות לא אושרה. ניתן לנסות שוב בכל עת.', 'info', 3500);
      } else {
        showToast('הפעלת ההתראות נכשלה. נסו שוב.', 'error');
      }
    } finally {
      setBusy(false);
    }
  }, [uid, busy, showToast]);

  const handleEnableRef = useRef(handleEnable);
  handleEnableRef.current = handleEnable;

  const handleOpenSettings = useCallback(async () => {
    if (busy) return;
    pendingAutoEnableAfterSettingsRef.current = true;
    try {
      await Linking.openSettings();
    } catch {
      pendingAutoEnableAfterSettingsRef.current = false;
      showToast('לא ניתן לפתוח את הגדרות המכשיר. פתחו אותן ידנית.', 'error');
    }
  }, [busy, showToast]);

  useEffect(() => {
    let active = true;
    const subscription = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;
      if (prevState === 'active' || nextState !== 'active' || !uid) {
        return;
      }

      void NotificationService.getStatus(uid).then((next) => {
        if (!active) return;
        setStatus(next);
        if (pendingAutoEnableAfterSettingsRef.current) {
          pendingAutoEnableAfterSettingsRef.current = false;
          if (next === 'granted-unregistered') {
            void handleEnableRef.current();
          }
        }
      });
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, [uid]);

  const handleOptOut = useCallback(async () => {
    if (!uid || busy) return;
    setBusy(true);
    try {
      const result = await NotificationService.disable(uid);
      setStatus(result.status);
      setDismissed(false);
      if (result.ok) {
        showToast('ההתראות כובו במכשיר זה', 'info');
      }
    } finally {
      setBusy(false);
    }
  }, [uid, busy, showToast]);

  if (!status || status === 'unsupported') {
    return null;
  }

  if (dismissed && status !== 'granted-registered') {
    return null;
  }

  if (status === 'granted-registered') {
    return (
      <View
        testID="dashboard-push-banner"
        collapsable={false}
        style={[styles.banner, styles.bannerActiveCompact]}
      >
        <View style={styles.compactRow}>
          <Ionicons name="notifications" size={16} color={colors.primaryDark} />
          <Text testID="push-permission-status" style={styles.activeTitleCompact} numberOfLines={1}>
            {PUSH_STATUS_ACTIVE_LABEL}
          </Text>
          <PressableScale
            testID="push-opt-out-btn"
            disabled={busy}
            hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
            onPress={() => {
              void handleOptOut();
            }}
            accessibilityRole="button"
            accessibilityLabel="כבה התראות"
            style={styles.optOutLink}
          >
            {busy ? (
              <ActivityIndicator size="small" color={colors.primaryDark} />
            ) : (
              <Text style={styles.optOutLinkText} maxFontSizeMultiplier={1.2}>
                כבה
              </Text>
            )}
          </PressableScale>
        </View>
      </View>
    );
  }

  if (status === 'denied') {
    return (
      <View
        testID="dashboard-push-banner"
        collapsable={false}
        style={[styles.banner, styles.bannerMuted]}
      >
        <View style={styles.topRow}>
          <View style={styles.iconWrap}>
            <Ionicons name="notifications-off-outline" size={18} color={colors.ink3} />
          </View>
          <View style={styles.textCol}>
            <Text testID="push-permission-status" style={styles.title}>
              התראות חסומות בהגדרות המכשיר
            </Text>
            <Text style={styles.subtitle}>
              כדי לקבל התראה מיידית כשמתכון חדש ממתין לאישור, אפשרו התראות בהגדרות המכשיר.
            </Text>
          </View>
        </View>

        <View style={styles.actionsRow}>
          <Button
            testID="dashboard-push-dismiss-btn"
            label="סגור"
            variant="ghost"
            size="sm"
            disabled={busy}
            onPress={() => setDismissed(true)}
          />
          <Button
            testID="dashboard-push-settings-btn"
            label="פתח הגדרות"
            variant="secondary"
            size="sm"
            loading={busy}
            onPress={() => {
              void handleOpenSettings();
            }}
            style={styles.enableBtn}
          />
        </View>
      </View>
    );
  }

  // 'default' | 'granted-unregistered'
  return (
    <View testID="dashboard-push-banner" collapsable={false} style={styles.banner}>
      <View style={styles.topRow}>
        <View style={styles.iconWrap}>
          <Ionicons name="notifications-outline" size={18} color={colors.primaryDark} />
        </View>
        <View style={styles.textCol}>
          <Text style={styles.title}>קבל התראה מיידית כשמתכון חדש ממתין לאישור</Text>
          <Text testID="push-permission-status" style={styles.statusSubtle}>
            התראות לא מופעלות במכשיר זה
          </Text>
        </View>
      </View>

      <View style={styles.actionsRow}>
        <Button
          testID="dashboard-push-dismiss-btn"
          label="סגור"
          variant="ghost"
          size="sm"
          disabled={busy}
          onPress={() => setDismissed(true)}
        />
        <Button
          testID="dashboard-push-enable-btn"
          label={busy ? 'מפעיל...' : 'הפעל התראות במכשיר זה'}
          variant="primary"
          size="sm"
          loading={busy}
          onPress={() => {
            void handleEnable();
          }}
          style={styles.enableBtn}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    gap: 6,
    ...shadows.level1,
  },
  bannerActiveCompact: {
    paddingVertical: 8,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    backgroundColor: statusColors.approvedBg,
    borderColor: colors.primary,
  },
  bannerMuted: {
    backgroundColor: colors.surface2,
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  textCol: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  title: {
    fontFamily: fontFamilies.bodyBold,
    fontSize: typeScale.step0,
    color: colors.ink,
    textAlign: 'left',
  },
  activeTitleCompact: {
    flex: 1,
    fontFamily: fontFamilies.bodyBold,
    fontSize: typeScale.stepMinus1,
    color: statusColors.approvedText,
    textAlign: 'left',
    includeFontPadding: false,
  },
  optOutLink: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    flexShrink: 0,
  },
  optOutLinkText: {
    fontFamily: fontFamilies.bodyMedium,
    fontSize: 12,
    color: colors.ink2,
    includeFontPadding: false,
  },
  subtitle: {
    fontFamily: fontFamilies.body,
    fontSize: typeScale.stepMinus1,
    color: colors.ink2,
    textAlign: 'left',
    lineHeight: 18,
  },
  statusSubtle: {
    fontFamily: fontFamilies.body,
    fontSize: typeScale.stepMinus1,
    color: colors.ink3,
    textAlign: 'left',
    includeFontPadding: false,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  enableBtn: {
    flex: 1,
  },
});
