import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  COOK_TIMER_SOUNDS,
  useCookTimers,
  type CookTimerSoundId,
} from '@/context/CookTimerContext';
import { ModalSheet } from '@/components/ui';
import { colors, fontStyles, radii, spacing } from '@/theme';

interface CookTimerSoundPickerModalProps {
  visible: boolean;
  onClose: () => void;
}

export function CookTimerSoundPickerModal({ visible, onClose }: CookTimerSoundPickerModalProps) {
  const { soundId, setSoundId, previewSound, stopPreview } = useCookTimers();

  const handleClose = () => {
    stopPreview();
    onClose();
  };

  const handleSelect = (id: CookTimerSoundId) => {
    void setSoundId(id);
    void previewSound(id);
  };

  return (
    <ModalSheet
      testID="cook-timer-sound-picker"
      visible={visible}
      title="צליל טיימר"
      onClose={handleClose}
      scrollable={false}
    >
      <View style={styles.container}>
        <Text style={styles.hint}>
          הצליל יחזור על עצמו ברצף עד שתעצרו את הטיימר. לחצו להאזנה ובחירה:
        </Text>
        <View style={styles.list}>
          {COOK_TIMER_SOUNDS.map((opt) => {
            const active = opt.id === soundId;
            return (
              <Pressable
                key={opt.id}
                testID={`cook-timer-sound-${opt.id}`}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => handleSelect(opt.id)}
                style={({ pressed }) => [
                  styles.row,
                  active && styles.rowActive,
                  pressed && styles.rowPressed,
                ]}
              >
                <View style={[styles.iconCircle, active && styles.iconCircleActive]}>
                  <Ionicons
                    name={opt.id === 'system' ? 'phone-portrait-outline' : 'musical-notes-outline'}
                    size={18}
                    color={active ? colors.surface1 : colors.primaryDark}
                  />
                </View>

                <View style={styles.textCol}>
                  <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>
                    {opt.label}
                  </Text>
                  <Text style={styles.subtitle} numberOfLines={1}>
                    {opt.subtitle}
                  </Text>
                </View>

                <Ionicons
                  name={active ? 'checkmark-circle' : 'volume-medium-outline'}
                  size={20}
                  color={active ? colors.primaryDark : colors.ink3}
                />
              </Pressable>
            );
          })}
        </View>
      </View>
    </ModalSheet>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  hint: {
    fontSize: 13,
    ...fontStyles.body,
    color: colors.ink2,
    textAlign: 'left',
  },
  list: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  rowActive: {
    backgroundColor: colors.surface2,
    borderColor: colors.primary,
  },
  rowPressed: {
    opacity: 0.85,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface2,
  },
  iconCircleActive: {
    backgroundColor: colors.primary,
  },
  textCol: {
    flex: 1,
    gap: 2,
  },
  label: {
    fontSize: 15,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
  },
  labelActive: {
    color: colors.primaryDark,
  },
  subtitle: {
    fontSize: 12,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
});
