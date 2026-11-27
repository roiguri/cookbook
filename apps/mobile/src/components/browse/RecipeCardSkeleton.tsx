import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radii, shadows, spacing } from '@/theme';
import { Skeleton } from '@/components/ui';

export interface RecipeCardSkeletonProps {
  dense?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Loading placeholder mirroring `RecipeCard` dimensions (`photoBox`, category line,
 * title lines, hairline divider, and meta row) so 2-column grids avoid layout shifts.
 */
export function RecipeCardSkeleton({ dense = false, style }: RecipeCardSkeletonProps) {
  return (
    <View style={[styles.card, shadows.level1, style]}>
      <Skeleton height={dense ? 112 : 158} radius={0} />
      <View style={[styles.body, dense && styles.bodyDense]}>
        <Skeleton width="42%" height={12} radius={radii.xs} />
        <Skeleton width="88%" height={15} radius={radii.xs} />
        {!dense ? <Skeleton width="62%" height={15} radius={radii.xs} /> : null}
        {!dense ? <View style={styles.divider} /> : null}
        <View style={styles.metaRow}>
          <Skeleton width={56} height={12} radius={radii.xs} />
          <Skeleton width={36} height={12} radius={radii.xs} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairline,
    overflow: 'hidden',
  },
  body: {
    padding: spacing.md,
    gap: 6,
  },
  bodyDense: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 4,
  },
  divider: {
    height: 1,
    backgroundColor: colors.hairline,
    marginVertical: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 18,
  },
});
