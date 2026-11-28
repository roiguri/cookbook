import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { PressableScale } from '@/components/ui';
import { fontStyles, googleBrandColors, radii, spacing } from '@/theme';

export function GoogleLogoIcon({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18" accessibilityElementsHidden>
      <Path
        fill={googleBrandColors.blue}
        d="M17.64 9.2c0-.64-.06-1.25-.17-1.84H9v3.48h4.84a4.14 4.14 0 01-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"
      />
      <Path
        fill={googleBrandColors.green}
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.83.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.92v2.32A9 9 0 009 18z"
      />
      <Path
        fill={googleBrandColors.yellow}
        d="M3.97 10.72A5.41 5.41 0 013.68 9c0-.6.1-1.18.29-1.72V4.96H.92A9 9 0 000 9c0 1.45.35 2.83.92 4.04l3.05-2.32z"
      />
      <Path
        fill={googleBrandColors.red}
        d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 00.92 4.96l3.05 2.32C4.68 5.16 6.66 3.58 9 3.58z"
      />
    </Svg>
  );
}

export interface GoogleSignInButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Official Light-theme "Sign in with Google" button following Google Identity
 * Branding Guidelines (via `googleBrandColors` tokens in `@/theme`), with the
 * official 4-color G mark positioned after the Hebrew text (beside "Google" in RTL).
 */
export function GoogleSignInButton({
  label,
  onPress,
  disabled = false,
  loading = false,
  testID,
  style,
}: GoogleSignInButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <PressableScale
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      style={[styles.button, isDisabled && styles.disabled, style]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={googleBrandColors.label} />
      ) : (
        <View style={styles.content}>
          <Text maxFontSizeMultiplier={1.25} style={styles.label}>
            {label}
          </Text>
          <GoogleLogoIcon size={18} />
        </View>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: {
    width: '100%',
    minHeight: 46,
    paddingVertical: 11,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: googleBrandColors.surface,
    borderWidth: 1,
    borderColor: googleBrandColors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  label: {
    ...fontStyles.bodyMedium,
    fontSize: 15,
    lineHeight: 20,
    color: googleBrandColors.label,
    textAlign: 'center',
    includeFontPadding: false,
  },
  disabled: {
    opacity: 0.5,
  },
});
