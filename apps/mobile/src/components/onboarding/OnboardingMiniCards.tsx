import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, shadows, spacing, statusColors, typeScale } from '@/theme';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const SPOON_MARK = require('../../../assets/notification-icon.png');

/**
 * Slide 2 live mini-UI card: Active Meal + auto-generated grocery checklist.
 */
export function MealMiniCard() {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <View style={styles.headerIconWrap}>
          <Ionicons name="restaurant-outline" size={18} color={colors.primaryDark} />
        </View>
        <View style={styles.headerTextCol}>
          <Text style={styles.cardTitle}>הארוחה שלי</Text>
          <Text style={styles.cardSubtitle}>2 מתכונים מתוכננים</Text>
        </View>
        <View style={styles.pillGreen}>
          <Text style={styles.pillGreenText}>4 מצרכים</Text>
        </View>
      </View>

      <View style={styles.divider} />

      <View style={styles.checkList}>
        <View style={styles.checkRow}>
          <Ionicons name="checkmark-circle" size={18} color={colors.primary} />
          <Text style={[styles.checkText, styles.checkTextDone]}>קמח לחם (500 גרם)</Text>
        </View>
        <View style={styles.checkRow}>
          <Ionicons name="ellipse-outline" size={18} color={colors.ink3} />
          <Text style={styles.checkText}>רוזמרין טרי ושמן זית</Text>
        </View>
        <View style={styles.checkRow}>
          <Ionicons name="ellipse-outline" size={18} color={colors.ink3} />
          <Text style={styles.checkText}>עגבניות שרי צלויות</Text>
        </View>
      </View>
    </View>
  );
}

/**
 * Slide 3 live mini-UI card for approved & manager users:
 * Share Sheet -> Cookbook -> Ready in Library flow.
 */
export function ShareImportMiniCard() {
  return (
    <View style={styles.flowWrap}>
      <View style={styles.miniStepCard}>
        <View style={styles.shareSheetRow}>
          <View style={styles.shareAppTile}>
            <Ionicons name="share-social-outline" size={18} color={colors.ink3} />
          </View>
          <Ionicons name="arrow-back" size={16} color={colors.ink3} />
          <View style={styles.cookbookShareTile}>
            <Image source={SPOON_MARK} style={styles.spoonSmall} resizeMode="contain" />
            <Text style={styles.cookbookShareText}>Cookbook</Text>
          </View>
        </View>
        <Text style={styles.stepCaption}>שיתוף קישור, יוטיוב או צילום מסך</Text>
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
 * Search, filter, and propose recipes to the family cookbook.
 */
export function DiscoverMiniCard() {
  return (
    <View style={styles.card}>
      <View style={styles.fakeSearch}>
        <Ionicons name="search-outline" size={17} color={colors.ink3} />
        <Text style={styles.fakeSearchText}>פסטה, קינוחים, 20 דקות...</Text>
      </View>

      <View style={styles.catChips}>
        <View style={[styles.catChip, styles.catChipActive]}>
          <Text style={[styles.catChipText, styles.catChipTextActive]}>מנות עיקריות</Text>
        </View>
        <View style={styles.catChip}>
          <Text style={styles.catChipText}>קינוחים</Text>
        </View>
        <View style={styles.catChip}>
          <Text style={styles.catChipText}>ארוחות בוקר</Text>
        </View>
      </View>

      <View style={styles.proposeHintRow}>
        <Ionicons name="add-circle-outline" size={18} color={colors.primaryDark} />
        <Text style={styles.proposeHintText}>יש לכם מתכון מנצח? הציעו אותו לספר המשפחתי</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    backgroundColor: colors.surface1,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    padding: spacing.lg,
    gap: spacing.md,
    ...shadows.level2,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  headerIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: statusColors.approvedBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextCol: {
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    ...fontStyles.bodyBold,
    fontSize: typeScale.step0,
    color: colors.ink,
    textAlign: 'left',
  },
  cardSubtitle: {
    ...fontStyles.body,
    fontSize: 12,
    color: colors.ink3,
    textAlign: 'left',
  },
  pillGreen: {
    backgroundColor: colors.primaryDark,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  pillGreenText: {
    color: colors.buttonColor,
    fontSize: 11.5,
    ...fontStyles.bodyBold,
  },
  divider: {
    height: 1,
    backgroundColor: colors.hairline,
  },
  checkList: {
    gap: spacing.sm,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  checkText: {
    ...fontStyles.body,
    fontSize: typeScale.stepMinus1,
    color: colors.ink,
    textAlign: 'left',
  },
  checkTextDone: {
    color: colors.ink3,
    textDecorationLine: 'line-through',
  },
  flowWrap: {
    width: '100%',
    alignItems: 'center',
    gap: spacing.sm,
  },
  miniStepCard: {
    width: '100%',
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    padding: spacing.md,
    alignItems: 'center',
    gap: spacing.sm,
    ...shadows.level1,
  },
  shareSheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  shareAppTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cookbookShareTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  spoonSmall: {
    width: 18,
    height: 18,
    tintColor: colors.primaryDark,
  },
  cookbookShareText: {
    ...fontStyles.bodyBold,
    fontSize: 13.5,
    color: colors.primaryDark,
  },
  stepCaption: {
    ...fontStyles.body,
    fontSize: 12.5,
    color: colors.ink3,
    textAlign: 'center',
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
    fontSize: typeScale.step0,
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
    height: 42,
  },
  fakeSearchText: {
    ...fontStyles.body,
    fontSize: 13.5,
    color: colors.ink3,
    textAlign: 'left',
  },
  catChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
  },
  catChipActive: {
    backgroundColor: colors.primaryDark,
  },
  catChipText: {
    ...fontStyles.bodyMedium,
    fontSize: 12,
    color: colors.ink2,
  },
  catChipTextActive: {
    color: colors.buttonColor,
  },
  proposeHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface0,
    borderRadius: radii.md,
    padding: spacing.sm + 2,
  },
  proposeHintText: {
    flex: 1,
    ...fontStyles.bodyMedium,
    fontSize: 12.5,
    color: colors.ink2,
    textAlign: 'left',
  },
});
