import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, shadows, spacing, statusColors, typeScale } from '@/theme';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const SPOON_MARK = require('../../../assets/notification-icon.png');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const BREAD_THUMB = require('../../../assets/categories/breads-pastries.webp');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const MAIN_THUMB = require('../../../assets/categories/main-course.webp');

/**
 * Slide 2 live mini-UI card: Active Meal (planned recipe + auto-generated grocery checklist),
 * matching the approved onboarding_ui_mockup.html design.
 */
export function MealMiniCard() {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>הארוחה שלי</Text>
        <Text style={styles.cardCount}>2 מתכונים</Text>
      </View>

      <View style={styles.plannedRecipeRow}>
        <Image source={BREAD_THUMB} style={styles.recipeThumb} resizeMode="cover" />
        <View style={styles.recipeTextCol}>
          <Text style={styles.recipeTitle} numberOfLines={1}>
            פוקאצ׳ה רוזמרין של שבת
          </Text>
          <Text style={styles.recipeMeta} numberOfLines={1}>
            6 מנות · 45 דק׳
          </Text>
        </View>
        <Ionicons name="checkmark" size={18} color={colors.primaryDark} />
      </View>

      <View style={styles.checkSection}>
        <Text style={styles.checkHeading}>רשימת קניות אוטומטית</Text>
        <View style={styles.checkRow}>
          <View style={styles.checkBoxChecked}>
            <Ionicons name="checkmark" size={12} color={colors.buttonColor} />
          </View>
          <Text style={[styles.checkText, styles.checkTextDone]}>500 גרם קמח לחם</Text>
        </View>
        <View style={styles.checkRow}>
          <View style={styles.checkBoxEmpty} />
          <Text style={styles.checkText}>2 כפות שמן זית · רוזמרין טרי</Text>
        </View>
      </View>
    </View>
  );
}

/**
 * Slide 3 live mini-UI card for approved & manager users:
 * Android Share Sheet (Cookbook highlighted) -> Ready in Library card.
 */
export function ShareImportMiniCard() {
  return (
    <View style={styles.flowWrap}>
      <View style={styles.shareSheetCard}>
        <View style={styles.shareSheetHeader}>
          <Text style={styles.shareSheetTitle}>שיתוף מתוך אתר / YouTube</Text>
          <Text style={styles.shareSheetTag}>Share</Text>
        </View>

        <View style={styles.shareTargetsRow}>
          <View style={[styles.shareTargetCol, styles.shareTargetMuted]}>
            <View style={styles.shareOtherIcon}>
              <Ionicons name="chatbubble-outline" size={18} color={colors.ink3} />
            </View>
            <Text style={styles.shareOtherLabel}>הודעות</Text>
          </View>

          <View style={styles.shareTargetCol}>
            <View style={styles.shareCookbookRing}>
              <View style={styles.shareCookbookIcon}>
                <Image source={SPOON_MARK} style={styles.spoonWhite} resizeMode="contain" />
              </View>
            </View>
            <Text style={styles.shareCookbookLabel}>Cookbook</Text>
          </View>

          <View style={[styles.shareTargetCol, styles.shareTargetMuted]}>
            <View style={styles.shareOtherIcon}>
              <Ionicons name="mail-outline" size={18} color={colors.ink3} />
            </View>
            <Text style={styles.shareOtherLabel}>מייל</Text>
          </View>
        </View>
      </View>

      <Ionicons name="arrow-down" size={20} color={colors.primary} />

      <View style={styles.readyCard}>
        <View style={styles.readyIconWrap}>
          <Ionicons name="checkmark" size={18} color={colors.primaryDark} />
        </View>
        <View style={styles.readyTextCol}>
          <Text style={styles.readyTitle}>עוגת גבינה באסקית</Text>
          <Text style={styles.readySubtitle}>מוכן לסקירה ושמירה בספרייה</Text>
        </View>
      </View>
    </View>
  );
}

/**
 * Slide 3 live mini-UI card for regular users & guests:
 * Search bar, category chips, and recipe preview card.
 */
export function DiscoverMiniCard() {
  return (
    <View style={styles.card}>
      <View style={styles.fakeSearch}>
        <Image source={SPOON_MARK} style={styles.spoonPrimary} resizeMode="contain" />
        <Text style={styles.fakeSearchText}>חפשו מתכון או מרכיב...</Text>
      </View>

      <View style={styles.catChips}>
        <View style={[styles.catChip, styles.catChipActive]}>
          <Text style={[styles.catChipText, styles.catChipTextActive]}>הכל</Text>
        </View>
        <View style={styles.catChip}>
          <Text style={styles.catChipText}>מנות עיקריות</Text>
        </View>
        <View style={styles.catChip}>
          <Text style={styles.catChipText}>קינוחים</Text>
        </View>
      </View>

      <View style={styles.plannedRecipeRow}>
        <Image source={MAIN_THUMB} style={styles.recipeThumb} resizeMode="cover" />
        <View style={styles.recipeTextCol}>
          <Text style={styles.recipeTitle} numberOfLines={1}>
            פסטה לימון ושום קונפי
          </Text>
          <Text style={styles.recipeMeta} numberOfLines={1}>
            20 דקות · קל
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    maxWidth: 310,
    backgroundColor: colors.surface1,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    padding: spacing.md + 2,
    gap: spacing.sm + 4,
    ...shadows.level2,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: spacing.xs + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  cardTitle: {
    ...fontStyles.bodyBold,
    fontSize: typeScale.stepMinus1,
    color: colors.ink,
  },
  cardCount: {
    ...fontStyles.bodyBold,
    fontSize: 12,
    color: colors.primaryDark,
  },
  plannedRecipeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    backgroundColor: colors.surface0,
    borderRadius: radii.md,
    padding: spacing.sm,
  },
  recipeThumb: {
    width: 44,
    height: 44,
    borderRadius: radii.sm,
    backgroundColor: colors.surface2,
  },
  recipeTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  recipeTitle: {
    ...fontStyles.bodyBold,
    fontSize: 13,
    color: colors.ink,
    textAlign: 'left',
  },
  recipeMeta: {
    ...fontStyles.body,
    fontSize: 11.5,
    color: colors.ink3,
    textAlign: 'left',
  },
  checkSection: {
    gap: spacing.xs + 3,
  },
  checkHeading: {
    ...fontStyles.bodyMedium,
    fontSize: 11.5,
    color: colors.ink3,
    textAlign: 'left',
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  checkBoxChecked: {
    width: 18,
    height: 18,
    borderRadius: 5,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxEmpty: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.hairlineStrong,
    backgroundColor: colors.surface1,
  },
  checkText: {
    ...fontStyles.body,
    fontSize: 12.5,
    color: colors.ink,
    textAlign: 'left',
  },
  checkTextDone: {
    color: colors.ink3,
    textDecorationLine: 'line-through',
  },
  flowWrap: {
    width: '100%',
    maxWidth: 310,
    alignItems: 'center',
    gap: spacing.sm,
  },
  shareSheetCard: {
    width: '100%',
    backgroundColor: colors.surface1,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    padding: spacing.md,
    gap: spacing.sm + 2,
    ...shadows.level2,
  },
  shareSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  shareSheetTitle: {
    ...fontStyles.bodyMedium,
    fontSize: 12,
    color: colors.ink3,
  },
  shareSheetTag: {
    ...fontStyles.body,
    fontSize: 11,
    color: colors.ink4,
  },
  shareTargetsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 4,
  },
  shareTargetCol: {
    alignItems: 'center',
    gap: 6,
  },
  shareTargetMuted: {
    opacity: 0.45,
  },
  shareOtherIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareOtherLabel: {
    ...fontStyles.body,
    fontSize: 11,
    color: colors.ink3,
  },
  shareCookbookRing: {
    padding: 4,
    borderRadius: 18,
    backgroundColor: statusColors.approvedBg,
  },
  shareCookbookIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.level1,
  },
  spoonWhite: {
    width: 22,
    height: 22,
    tintColor: colors.buttonColor,
  },
  spoonPrimary: {
    width: 18,
    height: 18,
    tintColor: colors.primaryDark,
  },
  shareCookbookLabel: {
    ...fontStyles.bodyBold,
    fontSize: 12,
    color: colors.primaryDark,
  },
  readyCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: statusColors.approvedBg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.primary,
    padding: spacing.md,
  },
  readyIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surface1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readyTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  readyTitle: {
    ...fontStyles.bodyBold,
    fontSize: 13.5,
    color: colors.ink,
    textAlign: 'left',
  },
  readySubtitle: {
    ...fontStyles.body,
    fontSize: 12,
    color: colors.primaryDark,
    textAlign: 'left',
  },
  fakeSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface0,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    paddingHorizontal: spacing.md,
    height: 40,
  },
  fakeSearchText: {
    ...fontStyles.body,
    fontSize: 13,
    color: colors.ink3,
    textAlign: 'left',
  },
  catChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  catChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
  },
  catChipActive: {
    backgroundColor: colors.primaryDark,
  },
  catChipText: {
    ...fontStyles.bodyMedium,
    fontSize: 11.5,
    color: colors.ink2,
  },
  catChipTextActive: {
    color: colors.buttonColor,
  },
});
