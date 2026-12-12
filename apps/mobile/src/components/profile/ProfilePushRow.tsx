import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  type AppStateStatus,
  Linking,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  getVisibleNotificationCategories,
  normalizeNotificationPrefs,
  type NotificationCategoryKey,
} from '@cookbook/core/notification-prefs';
import { colors, fontStyles, radii, spacing, typeScale } from '@/theme';
import { Badge, useToast } from '@/components/ui';
import {
  NotificationService,
  type PushPermissionStatus,
} from '@/services/users/notification-service';
import type { UserRole } from '@/services/users/session-service';
import { UserService } from '@/services/users/user-service';
import { captureError } from '@/services/logger';

export interface ProfilePushRowProps {
  uid: string;
  role?: UserRole;
  isManager?: boolean;
  notificationPrefs?: Record<string, boolean>;
}

export function ProfilePushRow({
  uid,
  role,
  isManager = false,
  notificationPrefs,
}: ProfilePushRowProps) {
  const { showToast } = useToast();
  const [status, setStatus] = useState<PushPermissionStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [prefsExpanded, setPrefsExpanded] = useState(false);
  const [localPrefs, setLocalPrefs] = useState<Record<NotificationCategoryKey, boolean>>(() =>
    normalizeNotificationPrefs(notificationPrefs),
  );
  const [savingKey, setSavingKey] = useState<NotificationCategoryKey | null>(null);
  const pendingAutoEnableAfterSettingsRef = useRef(false);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  const effectiveRole: UserRole = role || (isManager ? 'manager' : 'user');
  const visibleCategories = useMemo(
    () => getVisibleNotificationCategories(effectiveRole),
    [effectiveRole],
  );

  useEffect(() => {
    setLocalPrefs(normalizeNotificationPrefs(notificationPrefs));
  }, [notificationPrefs]);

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
      const result = await NotificationService.enable(uid, effectiveRole);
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
  }, [uid, effectiveRole, busy, showToast]);

  const handleEnableRef = useRef(handleEnable);
  handleEnableRef.current = handleEnable;

  const handleDisable = useCallback(async () => {
    if (!uid || busy) return;
    setBusy(true);
    try {
      const result = await NotificationService.disable(uid);
      setStatus(result.status);
      if (result.ok) {
        setPrefsExpanded(false);
        showToast('ההתראות כובו במכשיר זה', 'info');
      }
    } finally {
      setBusy(false);
    }
  }, [uid, effectiveRole, busy, showToast]);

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

  const handleToggleCategory = useCallback(
    async (key: NotificationCategoryKey, nextValue: boolean) => {
      if (!uid || savingKey) return;
      const previous = localPrefs;
      const updated = { ...localPrefs, [key]: nextValue };
      setLocalPrefs(updated);
      setSavingKey(key);
      try {
        await UserService.update(uid, { notificationPrefs: updated });
      } catch (err) {
        setLocalPrefs(previous);
        captureError(err, { service: 'profilePushRow', op: 'toggleCategory', key });
        showToast('לא הצלחנו לשמור את ההעדפה. נסו שוב.', 'error');
      } finally {
        setSavingKey(null);
      }
    },
    [uid, savingKey, localPrefs, showToast],
  );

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

  const activeCategoryCount = useMemo(
    () => visibleCategories.filter((cat) => Boolean(localPrefs[cat.key])).length,
    [visibleCategories, localPrefs],
  );

  if (!status || status === 'unsupported') {
    return null;
  }

  const isEnabled = status === 'granted-registered';
  const isDenied = status === 'denied';

  const title = isEnabled
    ? 'התראות פעילות במכשיר זה'
    : isDenied
      ? 'התראות חסומות בהגדרות'
      : 'הפעלת התראות';

  const subtitle = isDenied
    ? 'אפשרו התראות בהגדרות המכשיר כדי לקבל עדכונים'
    : effectiveRole === 'manager'
      ? 'ייבוא מתכונים, שיתופים, עדכונים והתראות ניהול'
      : effectiveRole === 'approved'
        ? 'ייבוא מתכונים ברקע, מתכונים ששותפו ועדכוני אפליקציה'
        : 'עדכונים על מתכונים ששלחתם וחדשות באפליקציה';

  const handleMasterToggle = (nextValue: boolean) => {
    if (busy) return;
    if (nextValue) {
      void handleEnable();
    } else {
      void handleDisable();
    }
  };

  const mainRowContent = (
    <>
      <View style={[styles.iconWrap, isDenied && styles.iconWrapMuted]}>
        <Ionicons
          name={
            isEnabled
              ? 'notifications'
              : isDenied
                ? 'notifications-off-outline'
                : 'notifications-outline'
          }
          size={20}
          color={isDenied ? colors.ink3 : colors.primaryDark}
        />
      </View>

      <View style={styles.textCol}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.subtitle} numberOfLines={2}>
          {subtitle}
        </Text>
      </View>

      {isDenied ? (
        busy ? (
          <View style={styles.trailingControlSlot}>
            <ActivityIndicator size="small" color={colors.primaryDark} />
          </View>
        ) : (
          <Badge label="הגדרות" tone="neutral" />
        )
      ) : (
        <View style={styles.trailingControlSlot}>
          {busy ? (
            <ActivityIndicator size="small" color={colors.primaryDark} />
          ) : (
            <Switch
              testID="more-push-master-switch"
              value={isEnabled}
              disabled={busy}
              onValueChange={handleMasterToggle}
              trackColor={{ false: colors.hairlineStrong, true: colors.primary }}
              thumbColor={isEnabled ? colors.primaryDark : colors.surface0}
              accessibilityLabel={title}
            />
          )}
        </View>
      )}
    </>
  );

  return (
    <View>
      {isDenied ? (
        <Pressable
          testID="more-push-notifications-row"
          accessibilityRole="button"
          accessibilityLabel={title}
          disabled={busy}
          onPress={() => {
            void handleOpenSettings();
          }}
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        >
          {mainRowContent}
        </Pressable>
      ) : (
        <View testID="more-push-notifications-row" style={styles.row}>
          {mainRowContent}
        </View>
      )}

      {isEnabled && visibleCategories.length > 0 ? (
        <View style={styles.prefsWrap}>
          <Pressable
            testID="more-push-prefs-toggle"
            accessibilityRole="button"
            accessibilityLabel="התאמת סוגי התראות"
            onPress={() => setPrefsExpanded((prev) => !prev)}
            style={({ pressed }) => [styles.prefsToggleRow, pressed && styles.rowPressed]}
          >
            <View style={styles.prefsToggleLeft}>
              <Ionicons name="options-outline" size={18} color={colors.primaryDark} />
              <Text style={styles.prefsToggleText}>התאמת סוגי התראות</Text>
            </View>
            <View style={styles.prefsToggleRight}>
              <Text style={styles.prefsCountText}>
                {activeCategoryCount}/{visibleCategories.length} פעילים
              </Text>
              <Ionicons
                name={prefsExpanded ? 'chevron-up' : 'chevron-down'}
                size={20}
                color={colors.ink3}
              />
            </View>
          </Pressable>

          {prefsExpanded ? (
            <View style={styles.prefsList}>
              {visibleCategories.map((cat) => {
                const value = Boolean(localPrefs[cat.key]);
                return (
                  <View
                    key={cat.key}
                    testID={`push-pref-${cat.key}`}
                    style={[styles.prefItem, styles.prefItemDivider]}
                  >
                    <View style={styles.prefTextCol}>
                      <Text style={styles.prefTitle}>{cat.title}</Text>
                      <Text style={styles.prefSubtitle}>{cat.subtitle}</Text>
                    </View>
                    <Switch
                      value={value}
                      disabled={savingKey !== null}
                      onValueChange={(next) => {
                        void handleToggleCategory(cat.key, next);
                      }}
                      trackColor={{ false: colors.hairlineStrong, true: colors.primary }}
                      thumbColor={value ? colors.primaryDark : colors.surface0}
                      accessibilityLabel={cat.title}
                    />
                  </View>
                );
              })}

              <Pressable
                testID="more-push-device-settings-btn"
                accessibilityRole="button"
                accessibilityLabel="הגדרות צליל והתראות במכשיר"
                onPress={() => {
                  void handleOpenSettings();
                }}
                style={({ pressed }) => [styles.deviceSettingsRow, pressed && styles.rowPressed]}
              >
                <View style={styles.prefsToggleLeft}>
                  <Ionicons name="settings-outline" size={17} color={colors.ink2} />
                  <Text style={styles.deviceSettingsText}>הגדרות צליל והתראות במכשיר</Text>
                </View>
                <Ionicons name="open-outline" size={16} color={colors.ink3} />
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: 62,
  },
  rowPressed: {
    backgroundColor: colors.surface2,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconWrapMuted: {
    backgroundColor: colors.surface2,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontSize: typeScale.step0,
    ...fontStyles.bodyMedium,
    color: colors.ink,
    textAlign: 'left',
  },
  subtitle: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.body,
    color: colors.ink2,
    lineHeight: 18,
    textAlign: 'left',
  },
  trailingControlSlot: {
    width: 52,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  prefsWrap: {
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  prefsToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  prefsToggleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  prefsToggleRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  prefsToggleText: {
    fontSize: typeScale.step0,
    ...fontStyles.bodyMedium,
    color: colors.primaryDark,
    textAlign: 'left',
  },
  prefsCountText: {
    fontSize: 12.5,
    ...fontStyles.body,
    color: colors.ink3,
  },
  prefsList: {
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
    backgroundColor: colors.surface0,
  },
  prefItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 4,
  },
  prefItemDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  prefTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  prefTitle: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyMedium,
    color: colors.ink,
    textAlign: 'left',
  },
  prefSubtitle: {
    fontSize: 12,
    ...fontStyles.body,
    color: colors.ink3,
    lineHeight: 16,
    textAlign: 'left',
  },
  deviceSettingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 4,
  },
  deviceSettingsText: {
    fontSize: typeScale.stepMinus1,
    ...fontStyles.bodyMedium,
    color: colors.ink2,
    textAlign: 'left',
  },
});
