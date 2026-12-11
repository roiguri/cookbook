import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  type AppStateStatus,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, spacing, typeScale } from '@/theme';
import { Badge, useToast } from '@/components/ui';
import {
  NotificationService,
  type PushPermissionStatus,
} from '@/services/users/notification-service';

export interface ProfilePushRowProps {
  uid: string;
  isManager?: boolean;
}

export function ProfilePushRow({ uid, isManager = false }: ProfilePushRowProps) {
  const { showToast } = useToast();
  const [status, setStatus] = useState<PushPermissionStatus | null>(null);
  const [busy, setBusy] = useState(false);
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

  const handleDisable = useCallback(async () => {
    if (!uid || busy) return;
    setBusy(true);
    try {
      const result = await NotificationService.disable(uid);
      setStatus(result.status);
      if (result.ok) {
        showToast('ההתראות כובו במכשיר זה', 'info');
      }
    } finally {
      setBusy(false);
    }
  }, [uid, busy, showToast]);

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
    ? 'אפשרו התראות בהגדרות המכשיר כדי לקבל עדכון כשהמתכון מוכן'
    : isManager
      ? 'עדכון כשייבוא מתכון מסתיים או כשמתכון חדש ממתין לאישור'
      : 'קבלו התראה כשמתכון שייבאתם ברקע מוכן בספרייה';

  const onPress = () => {
    if (busy) return;
    if (isEnabled) {
      void handleDisable();
    } else if (isDenied) {
      void handleOpenSettings();
    } else {
      void handleEnable();
    }
  };

  return (
    <Pressable
      testID="more-push-notifications-row"
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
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

      {busy ? (
        <ActivityIndicator size="small" color={colors.primaryDark} />
      ) : isEnabled ? (
        <Badge label="פעיל" tone="success" />
      ) : isDenied ? (
        <Badge label="הגדרות" tone="neutral" />
      ) : (
        <Badge label="הפעל" tone="primary" />
      )}
    </Pressable>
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
});
