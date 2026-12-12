import React from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import { colors, shadows } from '@/theme';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const SCREEN_MY_MEAL = require('../../../assets/onboarding/screen_my_meal.jpg');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const SCREEN_IMPORT = require('../../../assets/onboarding/screen_import.jpg');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const SCREEN_DISCOVER = require('../../../assets/onboarding/screen_discover.jpg');

function AppScreenFrame({
  source,
  aspectRatio,
}: {
  source: ImageSourcePropType;
  aspectRatio: number;
}) {
  return (
    <View style={[styles.frame, { aspectRatio }]}>
      <Image source={source} style={styles.screenImg} resizeMode="cover" />
    </View>
  );
}

/** Slide 2: Real "הארוחה שלי" + Shopping List bottom sheet preview. */
export function MealMiniCard() {
  return <AppScreenFrame source={SCREEN_MY_MEAL} aspectRatio={0.49} />;
}

/** Slide 3 (approved & manager): Real AI Recipe Import sheet preview. */
export function ShareImportMiniCard() {
  return <AppScreenFrame source={SCREEN_IMPORT} aspectRatio={0.66} />;
}

/** Slide 3 (user & guest): Real Recipes browse & search screen preview. */
export function DiscoverMiniCard() {
  return <AppScreenFrame source={SCREEN_DISCOVER} aspectRatio={0.53} />;
}

const styles = StyleSheet.create({
  frame: {
    height: '96%',
    maxHeight: 430,
    maxWidth: '86%',
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: colors.surface1,
    borderWidth: 1.5,
    borderColor: colors.hairlineStrong,
    ...shadows.level2,
  },
  screenImg: {
    width: '100%',
    height: '100%',
  },
});
