import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import {
  calculateTotalTime,
  formatCookingTime,
  getLocalizedCategoryName,
} from '@cookbook/core/recipe-utils/recipe-data-utils';
import { colors, fontStyles, radii, spacing, statusColors, typeScale } from '@/theme';
import { Button, StackHeader, useToast } from '@/components/ui';
import { useSession } from '@/context/SessionContext';
import { RecipeService, type RecipeDoc } from '@/services/recipes/recipe-service';
import { RecipeImageService } from '@/services/recipes/recipe-image-service';
import { WidgetBridge, type WidgetRecipeSnapshot } from '@/services/native/widget-bridge';
import { captureError } from '@/services/logger';

const MAX_PINNED = 6;
type PickerFilter = 'all' | 'favorites' | 'mine';

function toWidgetSnapshot(recipe: RecipeDoc, resolvedUrl: string): WidgetRecipeSnapshot {
  const totalMins = calculateTotalTime(recipe.prepTime, recipe.waitTime);
  return {
    id: recipe.id,
    title: String(recipe.name || '').trim(),
    category: recipe.category ? getLocalizedCategoryName(recipe.category) : '',
    timeLabel: totalMins > 0 ? formatCookingTime(totalMins) : '',
    difficulty: String(recipe.difficulty || '').trim(),
    imageUrl: resolvedUrl,
  };
}

export default function WidgetConfigScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ widgetId?: string | string[] }>();
  const rawWidgetId = Array.isArray(params.widgetId) ? params.widgetId[0] : params.widgetId;
  const widgetId = Number(rawWidgetId) || 0;

  const { user, profile } = useSession();
  const favoriteIds = useMemo(
    () => new Set<string>(profile?.favorites || []),
    [profile?.favorites],
  );
  const { showToast } = useToast();

  const [recipes, setRecipes] = useState<RecipeDoc[]>([]);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [filter, setFilter] = useState<PickerFilter>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const [published, owned, existing] = await Promise.all([
          RecipeService.listPublished(),
          user?.uid
            ? RecipeService.listMine(user.uid).catch(() => [] as RecipeDoc[])
            : Promise.resolve([] as RecipeDoc[]),
          widgetId > 0
            ? WidgetBridge.getPinnedRecipes(widgetId)
            : Promise.resolve([] as WidgetRecipeSnapshot[]),
        ]);
        if (!active) return;

        const mergedMap = new Map<string, RecipeDoc>();
        for (const r of owned) mergedMap.set(r.id, r);
        for (const r of published) {
          if (!mergedMap.has(r.id)) mergedMap.set(r.id, r);
        }
        const merged = Array.from(mergedMap.values());
        setRecipes(merged);
        setSelectedIds(existing.map((e) => e.id).filter((id) => mergedMap.has(id)));

        // Resolve primary image URLs in the background
        const urlEntries = await Promise.all(
          merged.map(async (r) => {
            const url = (await RecipeImageService.getPrimaryUrl(r, 'thumb').catch(() => '')) || '';
            return [r.id, url] as const;
          }),
        );
        if (!active) return;
        const map: Record<string, string> = {};
        for (const [id, url] of urlEntries) {
          if (url) map[id] = url;
        }
        setImageUrls(map);
      } catch (err) {
        captureError(err, { service: 'widget-config', op: 'load' });
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [user?.uid, widgetId]);

  const filteredRecipes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recipes.filter((r) => {
      if (filter === 'favorites' && !favoriteIds.has(r.id)) return false;
      if (filter === 'mine' && (!user?.uid || r.authorId !== user.uid)) return false;
      if (
        q &&
        !String(r.name || '')
          .toLowerCase()
          .includes(q)
      )
        return false;
      return true;
    });
  }, [recipes, filter, favoriteIds, user?.uid, query]);

  const toggleSelect = useCallback(
    (id: string) => {
      setSelectedIds((prev) => {
        if (prev.includes(id)) {
          return prev.filter((item) => item !== id);
        }
        if (prev.length >= MAX_PINNED) {
          showToast(`ניתן לבחור עד ${MAX_PINNED} מתכונים לווידג׳ט`, 'info', 2200);
          return prev;
        }
        return [...prev, id];
      });
    },
    [showToast],
  );

  const handleSave = useCallback(() => {
    if (saving) return;
    setSaving(true);
    try {
      const byId = new Map(recipes.map((r) => [r.id, r]));
      const snapshots: WidgetRecipeSnapshot[] = [];
      for (const id of selectedIds) {
        const r = byId.get(id);
        if (!r) continue;
        snapshots.push(toWidgetSnapshot(r, imageUrls[id] || ''));
      }
      WidgetBridge.savePinnedRecipes(widgetId, snapshots);
      showToast('הווידג׳ט עודכן בהצלחה!', 'success', 2400);
      if (router.canGoBack()) {
        router.back();
      } else {
        BackHandler.exitApp();
      }
    } finally {
      setSaving(false);
    }
  }, [saving, recipes, selectedIds, imageUrls, widgetId, showToast]);

  return (
    <View style={styles.screen}>
      <StackHeader title="בחירת מתכונים לווידג׳ט" />

      <View style={styles.controls}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color={colors.ink3} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="חיפוש מתכון..."
            placeholderTextColor={colors.ink4}
            style={styles.searchInput}
          />
          {query.length > 0 ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.ink3} />
            </Pressable>
          ) : null}
        </View>

        <View style={styles.filterRow}>
          {(
            [
              ['all', 'כל המתכונים'],
              ['favorites', 'מועדפים'],
              ['mine', 'המתכונים שלי'],
            ] as const
          ).map(([key, label]) => {
            const active = filter === key;
            return (
              <Pressable
                key={key}
                onPress={() => setFilter(key)}
                style={[styles.filterChip, active && styles.filterChipActive]}
              >
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.hintText}>
          בחרו עד {MAX_PINNED} מתכונים — הווידג׳ט יתאים את כמות המתכונים לגודל שלו במסך הבית.
        </Text>
      </View>

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.primaryDark} />
        </View>
      ) : (
        <FlatList
          data={filteredRecipes}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const idx = selectedIds.indexOf(item.id);
            const selected = idx !== -1;
            const thumb = imageUrls[item.id];
            const totalMins = calculateTotalTime(item.prepTime, item.waitTime);

            return (
              <Pressable
                onPress={() => toggleSelect(item.id)}
                style={[styles.recipeRow, selected && styles.recipeRowSelected]}
              >
                <View style={styles.thumbWrap}>
                  {thumb ? (
                    <Image
                      source={{ uri: thumb }}
                      style={styles.thumbImg}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <Ionicons name="restaurant-outline" size={20} color={colors.ink3} />
                  )}
                </View>

                <View style={styles.recipeInfo}>
                  <Text style={styles.recipeTitle} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.recipeMeta} numberOfLines={1}>
                    {[
                      item.category ? getLocalizedCategoryName(item.category) : '',
                      totalMins > 0 ? formatCookingTime(totalMins) : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>

                <View style={[styles.orderBadge, selected && styles.orderBadgeSelected]}>
                  {selected ? (
                    <Text style={styles.orderBadgeText}>{idx + 1}</Text>
                  ) : (
                    <Ionicons name="add" size={16} color={colors.ink3} />
                  )}
                </View>
              </Pressable>
            );
          }}
        />
      )}

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
        <Button
          label={
            selectedIds.length > 0
              ? `שמור לווידג׳ט (${selectedIds.length}/${MAX_PINNED})`
              : 'שמור לווידג׳ט'
          }
          variant="primary"
          size="md"
          disabled={selectedIds.length === 0 || saving}
          loading={saving}
          onPress={handleSave}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  controls: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    height: 44,
  },
  searchInput: {
    flex: 1,
    ...fontStyles.body,
    fontSize: typeScale.step0,
    color: colors.ink,
    textAlign: 'right',
  },
  filterRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  filterChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
  },
  filterChipActive: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  filterChipText: {
    ...fontStyles.bodyMedium,
    fontSize: 12.5,
    color: colors.ink2,
  },
  filterChipTextActive: {
    color: colors.buttonColor,
  },
  hintText: {
    ...fontStyles.body,
    fontSize: 12,
    color: colors.ink3,
    textAlign: 'left',
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
    gap: spacing.xs,
  },
  recipeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm + 2,
    borderRadius: radii.md,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  recipeRowSelected: {
    backgroundColor: statusColors.approvedBg,
    borderColor: colors.primary,
  },
  thumbWrap: {
    width: 48,
    height: 48,
    borderRadius: radii.sm,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  thumbImg: {
    width: 48,
    height: 48,
  },
  recipeInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  recipeTitle: {
    ...fontStyles.bodyBold,
    fontSize: typeScale.step0,
    color: colors.ink,
    textAlign: 'left',
  },
  recipeMeta: {
    ...fontStyles.body,
    fontSize: 12,
    color: colors.ink3,
    textAlign: 'left',
  },
  orderBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  orderBadgeSelected: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  orderBadgeText: {
    ...fontStyles.bodyBold,
    fontSize: 13,
    color: colors.buttonColor,
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    backgroundColor: colors.surface1,
    borderTopWidth: 1,
    borderColor: colors.hairline,
  },
});
