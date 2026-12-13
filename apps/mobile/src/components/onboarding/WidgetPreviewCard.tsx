import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, shadows, spacing, typeScale } from '@/theme';
import type { AndroidWidgetKey } from '@/services/native/widget-bridge';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const SPOON_MARK = require('../../../assets/notification-icon.png');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const DAILY_PREVIEW_PHOTO = require('../../../assets/categories/main-course.webp');

export type PreviewableWidgetKey = Extract<AndroidWidgetKey, 'shortcuts' | 'daily' | 'search'>;

export interface WidgetPreviewCardProps {
  selected: PreviewableWidgetKey;
}

/**
 * True-to-life React Native preview mirroring the exact Android widget layouts,
 * colors, radii, and monochrome wooden spoon mark from `withAndroidWidgets.js`.
 */
export function WidgetPreviewCard({ selected }: WidgetPreviewCardProps) {
  return (
    <View style={styles.wallpaperStage}>
      {selected === 'search' ? (
        <View style={styles.searchPillOnly}>
          <Image source={SPOON_MARK} style={styles.spoonIcon} resizeMode="contain" />
          <Text style={styles.searchPlaceholder} numberOfLines={1}>
            חפשו את המנה הבאה...
          </Text>
        </View>
      ) : null}

      {selected === 'shortcuts' ? (
        <View style={styles.shortcutsCard}>
          <View style={styles.searchInnerPill}>
            <Image source={SPOON_MARK} style={styles.spoonIconSm} resizeMode="contain" />
            <Text style={styles.searchPlaceholder} numberOfLines={1}>
              חפשו את המנה הבאה...
            </Text>
          </View>

          <View style={styles.tilesRow}>
            <View style={styles.tile}>
              <Ionicons name="home-outline" size={19} color={colors.primaryDark} />
            </View>
            <View style={styles.tile}>
              <Ionicons name="add" size={21} color={colors.primaryDark} />
            </View>
            <View style={styles.tile}>
              <Ionicons name="heart-outline" size={19} color={colors.primaryDark} />
              <View style={styles.tileBadge}>
                <Text style={styles.tileBadgeText}>2</Text>
              </View>
            </View>
            <View style={styles.tile}>
              <Ionicons name="restaurant-outline" size={19} color={colors.primaryDark} />
            </View>
            <View style={styles.tile}>
              <Ionicons name="dice-outline" size={19} color={colors.primaryDark} />
            </View>
          </View>
        </View>
      ) : null}

      {selected === 'daily' ? (
        <View style={styles.dailyCard}>
          <Image
            source={DAILY_PREVIEW_PHOTO}
            style={StyleSheet.absoluteFillObject}
            resizeMode="cover"
          />
          <View style={styles.dailyScrim} />
          <View style={styles.dailyTopRow}>
            <View style={styles.dailyTag}>
              <Text style={styles.dailyTagText}>מה נבשל היום?</Text>
            </View>
            <View style={styles.dailyRefreshBtn}>
              <Ionicons name="refresh" size={15} color={colors.buttonColor} />
            </View>
          </View>

          <View style={styles.dailyBottom}>
            <Text style={styles.dailyTitle} numberOfLines={2}>
              פסטה לימון ושום קונפי
            </Text>
            <Text style={styles.dailyMeta} numberOfLines={1}>
              מנות עיקריות · 20 דקות · קל
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wallpaperStage: {
    width: '100%',
    minHeight: 164,
    borderRadius: 24,
    backgroundColor: colors.surface2,
    padding: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
  },
  searchPillOnly: {
    width: '100%',
    height: 52,
    borderRadius: radii.pill,
    backgroundColor: colors.surface0,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    gap: spacing.sm + 2,
    ...shadows.level2,
  },
  spoonIcon: {
    width: 24,
    height: 24,
    tintColor: colors.primaryDark,
  },
  spoonIconSm: {
    width: 21,
    height: 21,
    tintColor: colors.primaryDark,
  },
  searchPlaceholder: {
    flex: 1,
    ...fontStyles.body,
    fontSize: 14,
    color: colors.ink3,
    textAlign: 'left',
  },
  shortcutsCard: {
    width: '100%',
    borderRadius: 24,
    backgroundColor: colors.surface0,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    padding: 12,
    gap: 10,
    ...shadows.level2,
  },
  searchInnerPill: {
    width: '100%',
    height: 44,
    borderRadius: radii.pill,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 10,
  },
  tilesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  tile: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  tileBadge: {
    position: 'absolute',
    top: 3,
    end: 3,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  tileBadgeText: {
    color: colors.buttonColor,
    fontSize: 10,
    ...fontStyles.bodyBold,
    includeFontPadding: false,
  },
  dailyCard: {
    width: '100%',
    height: 152,
    borderRadius: 24,
    backgroundColor: colors.primaryDark,
    padding: 13,
    justifyContent: 'space-between',
    overflow: 'hidden',
    ...shadows.level2,
  },
  dailyScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(20, 18, 14, 0.42)',
  },
  dailyTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dailyTag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(20, 18, 14, 0.55)',
  },
  dailyTagText: {
    color: colors.buttonColor,
    fontSize: 11.5,
    ...fontStyles.bodyBold,
  },
  dailyRefreshBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(20, 18, 14, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dailyBottom: {
    gap: 2,
  },
  dailyTitle: {
    color: colors.buttonColor,
    fontSize: typeScale.step1,
    ...fontStyles.heading,
    textAlign: 'left',
  },
  dailyMeta: {
    color: 'rgba(255, 255, 255, 0.88)',
    fontSize: 12,
    ...fontStyles.body,
    textAlign: 'left',
  },
});
