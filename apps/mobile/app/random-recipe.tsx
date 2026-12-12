import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '@/theme';
import { RecipeService } from '@/services/recipes/recipe-service';
import { captureError } from '@/services/logger';

/**
 * Lightweight deep-link target (`/random-recipe`) used by the "הפתיעו אותי"
 * Android home screen widget shortcut. Picks a random published recipe and
 * replaces itself with `/recipe/<id>`.
 */
export default function RandomRecipeRedirectScreen() {
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const recipes = await RecipeService.listPublished();
        if (!active) return;
        if (!recipes.length) {
          router.replace('/(tabs)/categories');
          return;
        }
        const picked = recipes[Math.floor(Math.random() * recipes.length)];
        router.replace(`/recipe/${encodeURIComponent(picked.id)}`);
      } catch (err) {
        captureError(err, { service: 'random-recipe', op: 'pick' });
        if (active) router.replace('/(tabs)/categories');
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <View style={styles.screen}>
      <ActivityIndicator size="large" color={colors.primaryDark} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface0,
  },
});
