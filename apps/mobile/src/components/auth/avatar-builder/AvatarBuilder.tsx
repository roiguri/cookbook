import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  CURATED_AVATARS,
  getCuratedAvatarIdFromUrl,
  type CuratedAvatar,
} from '@cookbook/core/avatar/avatar-catalog';
import { colors, fontStyles, radii, shadows, spacing, statusColors, typeScale } from '@/theme';
import { useToast } from '@/components/ui';
import { useSession } from '@/context/SessionContext';
import { AuthService } from '@/services/auth/auth-service';
import { captureError } from '@/services/logger';
import { CURATED_AVATAR_SOURCES, resolveAvatarImageSource } from './avatarAssets';

export interface AvatarBuilderProps {
  onDirtyChange: (dirty: boolean) => void;
  onSaved: () => void;
}

const PEOPLE_AVATARS = CURATED_AVATARS.filter((item) => item.category === 'people');
const FOOD_AVATARS = CURATED_AVATARS.filter((item) => item.category === 'food');
const ANIMAL_AVATARS = CURATED_AVATARS.filter((item) => item.category === 'animals');

/**
 * Curated Soft Minimal Clay avatar picker (Option B: instant save on tap).
 *
 * - Tapping any curated avatar saves immediately with a checkmark & toast.
 * - Any Phase 2 AI-generated clay avatar saved in `users/{uid}.customAvatarUrl`
 *   stays pinned at the top so switching to a preset never hides it.
 * - Clean circles under "דמויות"; short Hebrew names under "אוכל עם אופי" and "חיות מטבח".
 */
export function AvatarBuilder({ onDirtyChange, onSaved }: AvatarBuilderProps) {
  const { user, profile, refreshProfile } = useSession();
  const { showToast } = useToast();

  const savedAvatarUrl = profile?.avatarUrl || null;
  const savedCustomUrl = profile?.customAvatarUrl || null;

  const [activeUrl, setActiveUrl] = useState<string | null>(savedAvatarUrl);
  const [savingUrl, setSavingUrl] = useState<string | null>(null);

  useEffect(() => {
    setActiveUrl(savedAvatarUrl);
  }, [savedAvatarUrl]);

  // Instant-save presets never leave unsaved dirty state
  useEffect(() => {
    onDirtyChange(false);
  }, [onDirtyChange]);

  const activeCurated = useMemo(() => {
    const id = getCuratedAvatarIdFromUrl(activeUrl);
    return id ? CURATED_AVATARS.find((item) => item.id === id) || null : null;
  }, [activeUrl]);

  const previewSource = useMemo(() => resolveAvatarImageSource(activeUrl), [activeUrl]);
  const customSource = useMemo(() => resolveAvatarImageSource(savedCustomUrl), [savedCustomUrl]);
  const isCustomActive = Boolean(savedCustomUrl && activeUrl === savedCustomUrl);

  const handleSelectUrl = async (nextUrl: string) => {
    if (!nextUrl || savingUrl || nextUrl === activeUrl) return;
    const prevUrl = activeUrl;
    setActiveUrl(nextUrl);
    setSavingUrl(nextUrl);

    try {
      await AuthService.updateProfile({ avatarUrl: nextUrl });
      await refreshProfile();
      showToast('האווטאר עודכן', 'success');
      onSaved();
    } catch (err: any) {
      setActiveUrl(prevUrl);
      captureError(err, { service: 'avatar-builder', op: 'selectAvatar', uid: user?.uid });
      showToast(err?.message || 'שמירת האווטאר נכשלה', 'error');
    } finally {
      setSavingUrl(null);
    }
  };

  const renderSection = (title: string, items: readonly CuratedAvatar[]) => (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.grid}>
        {items.map((item) => {
          const isSelected = activeCurated?.id === item.id;
          const isSavingThis = savingUrl === item.url;
          return (
            <Pressable
              key={item.id}
              testID={`avatar-option-${item.id}`}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: isSelected }}
              disabled={Boolean(savingUrl)}
              onPress={() => {
                void handleSelectUrl(item.url);
              }}
              style={({ pressed }) => [styles.tileWrap, pressed && styles.tilePressed]}
            >
              <View style={styles.circleFrame}>
                <View style={[styles.tileCircle, isSelected && styles.tileCircleSelected]}>
                  <Image
                    source={CURATED_AVATAR_SOURCES[item.id]}
                    style={styles.tileImage}
                    resizeMode="cover"
                  />
                </View>
                {isSavingThis ? (
                  <View style={styles.savingOverlay}>
                    <ActivityIndicator size="small" color={colors.surface0} />
                  </View>
                ) : isSelected ? (
                  <View style={styles.checkBadge}>
                    <Ionicons name="checkmark" size={12} color={colors.surface0} />
                  </View>
                ) : null}
              </View>
              {item.showLabel ? (
                <Text
                  style={[styles.tileLabel, isSelected && styles.tileLabelSelected]}
                  numberOfLines={2}
                >
                  {item.label}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  return (
    <View testID="avatar-builder-root" style={styles.root}>
      {/* Compact Hero Preview */}
      <View style={styles.heroCard}>
        <View style={styles.heroCircle}>
          {previewSource ? (
            <Image source={previewSource} style={styles.heroImage} resizeMode="cover" />
          ) : (
            <Ionicons name="person-outline" size={34} color={colors.ink3} />
          )}
        </View>
        <View style={styles.heroTextCol}>
          <Text style={styles.heroTitle}>
            {isCustomActive
              ? 'האווטאר האישי שלי'
              : activeCurated?.showLabel
                ? activeCurated.label
                : 'האווטאר שלי'}
          </Text>
          <Text style={styles.heroSub}>לחיצה על כל דמות מעדכנת את האווטאר מיד</Text>
        </View>
      </View>

      {/* Pinned personal custom/generated avatar (never disappears when switching presets) */}
      {savedCustomUrl && customSource ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>האווטאר האישי שלי</Text>
          <Pressable
            testID="avatar-option-custom"
            accessibilityRole="button"
            accessibilityLabel="האווטאר האישי שלי"
            accessibilityState={{ selected: isCustomActive }}
            disabled={Boolean(savingUrl)}
            onPress={() => {
              void handleSelectUrl(savedCustomUrl);
            }}
            style={({ pressed }) => [
              styles.customRow,
              isCustomActive && styles.customRowSelected,
              pressed && styles.tilePressed,
            ]}
          >
            <View style={[styles.customThumb, isCustomActive && styles.tileCircleSelected]}>
              <Image source={customSource} style={styles.tileImage} resizeMode="cover" />
            </View>
            <View style={styles.customMeta}>
              <Text style={styles.customTitle}>האווטאר השמור שלך</Text>
              <Text style={styles.customSub}>
                {isCustomActive ? 'פעיל כרגע' : 'לחצו כדי לחזור אליו בכל רגע'}
              </Text>
            </View>
            {isCustomActive ? (
              <Ionicons name="checkmark-circle" size={22} color={colors.primary} />
            ) : null}
          </Pressable>
        </View>
      ) : null}

      {/* Curated Clay Avatar Grid */}
      {renderSection('דמויות', PEOPLE_AVATARS)}
      {renderSection('אוכל עם אופי', FOOD_AVATARS)}
      {renderSection('חיות מטבח', ANIMAL_AVATARS)}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.lg,
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.xl,
    backgroundColor: colors.surface0,
    borderWidth: 1,
    borderColor: colors.hairline,
    ...shadows.level1,
  },
  heroCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
    borderWidth: 3,
    borderColor: statusColors.approvedBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroTextCol: {
    flex: 1,
    gap: 2,
  },
  heroTitle: {
    fontSize: typeScale.step2,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
  },
  heroSub: {
    fontSize: 12.5,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
  section: {
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: 14,
    ...fontStyles.bodyBold,
    color: colors.ink2,
    textAlign: 'left',
  },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radii.lg,
    backgroundColor: colors.surface0,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  customRowSelected: {
    borderColor: colors.primary,
    backgroundColor: statusColors.approvedBg,
  },
  customThumb: {
    width: 52,
    height: 52,
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
    borderWidth: 2,
    borderColor: colors.hairline,
  },
  customMeta: {
    flex: 1,
    gap: 2,
  },
  customTitle: {
    fontSize: 14,
    ...fontStyles.bodyBold,
    color: colors.ink,
    textAlign: 'left',
  },
  customSub: {
    fontSize: 12,
    ...fontStyles.body,
    color: colors.ink3,
    textAlign: 'left',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: spacing.md,
    columnGap: spacing.sm,
  },
  tileWrap: {
    width: '22.5%',
    alignItems: 'center',
    gap: 5,
  },
  tilePressed: {
    opacity: 0.85,
  },
  circleFrame: {
    width: '100%',
    aspectRatio: 1,
    position: 'relative',
  },
  tileCircle: {
    width: '100%',
    height: '100%',
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
    borderWidth: 2,
    borderColor: colors.hairline,
  },
  tileCircleSelected: {
    borderWidth: 3,
    borderColor: colors.primary,
  },
  tileImage: {
    width: '100%',
    height: '100%',
  },
  savingOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 999,
    backgroundColor: colors.ink,
    opacity: 0.35,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBadge: {
    position: 'absolute',
    bottom: 0,
    end: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.surface0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: {
    fontSize: 11,
    ...fontStyles.bodyMedium,
    color: colors.ink2,
    textAlign: 'center',
    lineHeight: 14,
  },
  tileLabelSelected: {
    ...fontStyles.bodyBold,
    color: colors.primaryDark,
  },
});
