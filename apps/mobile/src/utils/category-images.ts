import type { ImageSource } from 'expo-image';

const CATEGORY_IMAGES: Record<string, ImageSource> = {
  appetizers: require('../../assets/categories/appetizers.webp'),
  'main-courses': require('../../assets/categories/main-course.webp'),
  'side-dishes': require('../../assets/categories/side-dishes.webp'),
  'soups-stews': require('../../assets/categories/soups-stews.webp'),
  salads: require('../../assets/categories/salad.webp'),
  desserts: require('../../assets/categories/dessert.webp'),
  'breakfast-brunch': require('../../assets/categories/breakfast.webp'),
  'breads-pastries': require('../../assets/categories/breads-pastries.webp'),
  snacks: require('../../assets/categories/snacks.webp'),
  beverages: require('../../assets/categories/beverages.webp'),
};

const CATEGORY_PLACEHOLDER_IMAGES: Record<string, ImageSource> = {
  appetizers: require('../../assets/placeholders/appetizers.webp'),
  'main-courses': require('../../assets/placeholders/main-courses.webp'),
  'side-dishes': require('../../assets/placeholders/side-dishes.webp'),
  'soups-stews': require('../../assets/placeholders/soups-stews.webp'),
  salads: require('../../assets/placeholders/salads.webp'),
  desserts: require('../../assets/placeholders/desserts.webp'),
  'breakfast-brunch': require('../../assets/placeholders/breakfast-brunch.webp'),
  'breads-pastries': require('../../assets/placeholders/breads-pastries.webp'),
  snacks: require('../../assets/placeholders/snacks.webp'),
  beverages: require('../../assets/placeholders/beverages.webp'),
};

export function getCategoryImage(categoryId?: string | null): ImageSource | null {
  if (!categoryId) return null;
  return CATEGORY_IMAGES[categoryId] ?? null;
}

/**
 * Hand-drawn editorial watercolor illustration used strictly as the placeholder
 * for recipes without photos (avoiding unrelated stock dish photography).
 */
export function getCategoryPlaceholderImage(categoryId?: string | null): ImageSource | null {
  if (!categoryId) return null;
  return CATEGORY_PLACEHOLDER_IMAGES[categoryId] ?? null;
}
