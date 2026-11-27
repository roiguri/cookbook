import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing } from '@/theme';
import { PressableScale } from './PressableScale';

export interface FloatingActionButtonProps {
  onPress: () => void;
  accessibilityLabel: string;
  icon?: keyof typeof Ionicons.glyphMap;
  iconSize?: number;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Thumb-reachable bottom-end circular Floating Action Button shared across
 * recipe-creating screens (Home, My Recipes).
 */
export function FloatingActionButton({
  onPress,
  accessibilityLabel,
  icon = 'add',
  iconSize = 28,
  testID,
  style,
}: FloatingActionButtonProps) {
  return (
    <PressableScale
      variant="button"
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={[styles.fab, style]}
    >
      <Ionicons name={icon} size={iconSize} color={colors.buttonColor} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    bottom: spacing.lg,
    end: spacing.lg,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow:
      '0px 10px 24px -4px rgba(31, 29, 24, 0.34), 0px 4px 10px -2px rgba(45, 79, 28, 0.30), 0px 1px 3px 0px rgba(31, 29, 24, 0.22)',
  },
});
