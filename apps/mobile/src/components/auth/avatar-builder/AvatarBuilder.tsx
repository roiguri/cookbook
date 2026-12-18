import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import {
  CURATED_AVATARS,
  getAbsoluteCuratedAvatarUrl,
  getCuratedAvatarIdFromUrl,
  type CuratedAvatar,
} from '@cookbook/core/avatar/avatar-catalog';
import { colors, fontStyles, radii, shadows, spacing, statusColors, typeScale } from '@/theme';
import { useToast } from '@/components/ui';
import { useSession } from '@/context/SessionContext';
import { AuthService } from '@/services/auth/auth-service';
import { captureError } from '@/services/logger';
import { CURATED_AVATAR_SOURCES, resolveAvatarImageSource } from './avatarAssets';
import { PhotoAvatarCreator } from './PhotoAvatarCreator';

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
  const { user, profile, role, refreshProfile } = useSession();
  const { showToast } = useToast();

  const canGenerateFromPhoto = role === 'approved' || role === 'manager';
  const savedAvatarUrl = profile?.avatarUrl || null;
  const savedCustomUrl = profile?.customAvatarUrl || null;

  const [activeUrl, setActiveUrl] = useState<string | null>(savedAvatarUrl);
  const [savingUrl, setSavingUrl] = useState<string | null>(null);
  const [removingCustom, setRemovingCustom] = useState(false);

  useEffect(() => {
    setActiveUrl(savedAvatarUrl);
  }, [savedAvatarUrl]);

  const activeCurated = useMemo(() => {
    const id = getCuratedAvatarIdFromUrl(activeUrl);
    return id ? CURATED_AVATARS.find((item) => item.id === id) || null : null;
  }, [activeUrl]);

  const curatedOrigin = useMemo(() => {
    const extra = (Constants.expoConfig?.extra || {}) as Record<string, any>;
    return typeof extra.canonicalUrl === 'string' ? extra.canonicalUrl : undefined;
  }, []);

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

  const handleSaveCustomAvatar = async (downloadUrl: string) => {
    await AuthService.updateProfile({
      avatarUrl: downloadUrl,
      customAvatarUrl: downloadUrl,
    });
    setActiveUrl(downloadUrl);
    await refreshProfile();
    showToast('האווטאר האישי נשמר', 'success');
    onSaved();
  };

  const handleRemoveCustomAvatar = async () => {
    if (!savedCustomUrl || removingCustom) return;
    setRemovingCustom(true);
    try {
      const updates: { customAvatarUrl: null; avatarUrl?: null } = { customAvatarUrl: null };
      if (activeUrl === savedCustomUrl) {
        updates.avatarUrl = null;
      }
      await AuthService.updateProfile(updates);
      if (updates.avatarUrl === null) setActiveUrl(null);
      await refreshProfile();
      showToast('האווטאר האישי הוסר', 'info');
      onSaved();
    } catch (err: any) {
      captureError(err, { service: 'avatar-builder', op: 'removeCustomAvatar', uid: user?.uid });
      showToast(err?.message || 'הסרת האווטאר נכשלה', 'error');
    } finally {
      setRemovingCustom(false);
    }
  };

  const renderSection = (title: string, items: readonly CuratedAvatar[]) => (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.grid}>
        {items.map((item) => {
          const targetUrl = getAbsoluteCuratedAvatarUrl(item.id, curatedOrigin) || item.url;
          const isSelected = activeCurated?.id === item.id;
          const isSavingThis = savingUrl === targetUrl;
          return (
            <Pressable
              key={item.id}
              testID={`avatar-option-${item.id}`}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: isSelected }}
              disabled={Boolean(savingUrl)}
              onPress={() => {
                if (isSelected) return;
                void handleSelectUrl(targetUrl);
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

      {/* Approved & manager users: Create matching clay avatar from photo */}
      {canGenerateFromPhoto && user?.uid ? (
        <PhotoAvatarCreator
          uid={user.uid}
          hasExistingCustomAvatar={Boolean(savedCustomUrl)}
          onDirtyChange={onDirtyChange}
          onSavedCustomAvatar={handleSaveCustomAvatar}
        />
      ) : null}

      {/* Pinned personal AI-generated avatar (never disappears when switching presets) */}
      {savedCustomUrl && customSource ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>האווטאר האישי שלי</Text>
          <View style={[styles.customRow, isCustomActive && styles.customRowSelected]}>
            <Pressable
              testID="avatar-option-custom"
              accessibilityRole="button"
              accessibilityLabel="האווטאר האישי שלי"
              accessibilityState={{ selected: isCustomActive }}
              disabled={Boolean(savingUrl) || removingCustom}
              onPress={() => {
                void handleSelectUrl(savedCustomUrl);
              }}
              style={({ pressed }) => [styles.customSelectHit, pressed && styles.tilePressed]}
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
            <Pressable
              testID="avatar-remove-custom-btn"
              accessibilityRole="button"
              accessibilityLabel="הסר אווטאר אישי"
              disabled={Boolean(savingUrl) || removingCustom}
              onPress={() => {
                void handleRemoveCustomAvatar();
              }}
              style={styles.removeBtn}
            >
              {removingCustom ? (
                <ActivityIndicator size="small" color={colors.ink3} />
              ) : (
                <Ionicons name="trash-outline" size={18} color={colors.ink3} />
              )}
            </Pressable>
          </View>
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
  customSelectHit: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  removeBtn: {
    padding: 8,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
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
