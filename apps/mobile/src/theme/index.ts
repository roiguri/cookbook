import type { TextStyle } from 'react-native';
import {
  colors,
  fonts,
  layout,
  mobileTheme,
  motion,
  press,
  radii,
  semantic,
  shadows,
  typeScale,
  zIndex,
} from '@cookbook/tokens';

export {
  colors,
  fonts,
  layout,
  mobileTheme,
  motion,
  press,
  radii,
  semantic,
  shadows,
  typeScale,
  zIndex,
};

/**
 * Native system typography tokens (Roboto + Noto Sans Hebrew on Android,
 * SF Pro + SF Hebrew on iOS). Centralizing as style objects keeps Hebrew,
 * Latin, and digits cleanly matched with zero custom-font startup gate
 * while allowing single-file swaps later if needed.
 */
export const fontStyles = {
  body: { fontWeight: '400' } satisfies TextStyle,
  bodyMedium: { fontWeight: '500' } satisfies TextStyle,
  bodyBold: { fontWeight: '600' } satisfies TextStyle,
  heading: { fontWeight: '700' } satisfies TextStyle,
  headingRegular: { fontWeight: '400' } satisfies TextStyle,
  /** Editorial Hebrew+Latin condensed display font reserved for hero titles (Home greeting, Recipe Detail title). */
  display: { fontFamily: 'Karantina_700Bold' } satisfies TextStyle,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  '2xl': 32,
} as const;

export const statusColors = {
  pendingBg: '#fef3c7',
  pendingText: colors.caution,
  rejectedBg: '#fde8e8',
  rejectedText: colors.secondary,
  approvedBg: '#e8f3e3',
  approvedText: colors.primaryDark,
  sharedBg: colors.surface2,
  sharedText: colors.ink2,
  overlayBackdrop: 'rgba(31, 29, 24, 0.45)',
  darkScrim: 'rgba(31, 29, 24, 0.72)',
  whiteAlpha85: 'rgba(255, 255, 255, 0.85)',
} as const;

/** Official Google Identity Services Light-theme Sign-In button brand tokens. */
export const googleBrandColors = {
  surface: '#FFFFFF',
  border: '#747775',
  label: '#1F1F1F',
  blue: '#4285F4',
  green: '#34A853',
  yellow: '#FBBC05',
  red: '#EA4335',
} as const;

export default mobileTheme;
