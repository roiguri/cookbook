import type { ImageSourcePropType } from 'react-native';
import { getCuratedAvatarIdFromUrl } from '@cookbook/core/avatar/avatar-catalog';

export const CURATED_AVATAR_SOURCES: Readonly<Record<string, ImageSourcePropType>> = {
  // People (12)
  'chef-glasses': require('../../../../assets/avatars/chef-glasses.jpg'),
  'baker-bun': require('../../../../assets/avatars/baker-bun.jpg'),
  'savta-baker': require('../../../../assets/avatars/savta-baker.jpg'),
  'saba-chef': require('../../../../assets/avatars/saba-chef.jpg'),
  'grill-master': require('../../../../assets/avatars/grill-master.jpg'),
  'home-cook': require('../../../../assets/avatars/home-cook.jpg'),
  'pastry-chef': require('../../../../assets/avatars/pastry-chef.jpg'),
  'braided-baker': require('../../../../assets/avatars/braided-baker.jpg'),
  'curly-cook': require('../../../../assets/avatars/curly-cook.jpg'),
  'sous-chef': require('../../../../assets/avatars/sous-chef.jpg'),
  'pixie-cook': require('../../../../assets/avatars/pixie-cook.jpg'),
  'exec-chef': require('../../../../assets/avatars/exec-chef.jpg'),

  // Food Mascots (8)
  'lemon-grumpy': require('../../../../assets/avatars/lemon-grumpy.jpg'),
  'avocado-ripe': require('../../../../assets/avatars/avocado-ripe.jpg'),
  'croissant-sleepy': require('../../../../assets/avatars/croissant-sleepy.jpg'),
  'pita-warm': require('../../../../assets/avatars/pita-warm.jpg'),
  'challah-shabbat': require('../../../../assets/avatars/challah-shabbat.jpg'),
  'chili-spicy': require('../../../../assets/avatars/chili-spicy.jpg'),
  'bourekas-crispy': require('../../../../assets/avatars/bourekas-crispy.jpg'),
  'coffee-morning': require('../../../../assets/avatars/coffee-morning.jpg'),

  // Kitchen Animals (4)
  'cat-chef': require('../../../../assets/avatars/cat-chef.jpg'),
  'puppy-chef': require('../../../../assets/avatars/puppy-chef.jpg'),
  'bear-baker': require('../../../../assets/avatars/bear-baker.jpg'),
  'fox-chef': require('../../../../assets/avatars/fox-chef.jpg'),
};

/**
 * Resolves any user `avatarUrl` into a React Native Image source:
 * - Curated clay avatars (`/assets/avatars/<id>.jpg`) load instantly from the local bundle.
 * - Custom / legacy remote URLs (`https://...`) load as `{ uri }`.
 */
export function resolveAvatarImageSource(avatarUrl?: string | null): ImageSourcePropType | null {
  if (!avatarUrl) return null;
  const curatedId = getCuratedAvatarIdFromUrl(avatarUrl);
  if (curatedId && CURATED_AVATAR_SOURCES[curatedId]) {
    return CURATED_AVATAR_SOURCES[curatedId];
  }
  return { uri: avatarUrl };
}
