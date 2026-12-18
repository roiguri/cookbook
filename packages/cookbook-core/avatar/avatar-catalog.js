/**
 * Shared curated Soft Minimal Clay avatar catalog (Web + Mobile).
 *
 * 24 curated avatars across 3 sections:
 *   - people  (12): clean circles, accessible labels only (no visible title under tile)
 *   - food    (8):  playful food mascots with short natural Hebrew names
 *   - animals (4):  rhyming kitchen animals with short natural Hebrew names
 *
 * Each avatar is bundled locally on Mobile (`apps/mobile/assets/avatars/<id>.jpg`)
 * and served statically on Web (`public/assets/avatars/<id>.jpg`).
 * Stored on `users/{uid}.avatarUrl` as `/assets/avatars/<id>.jpg`.
 */

export const CURATED_AVATAR_URL_PREFIX = '/assets/avatars/';
export const DEFAULT_CURATED_AVATAR_ORIGIN = 'https://cookbook.roiguri.com';

/**
 * @typedef {'people' | 'food' | 'animals'} CuratedAvatarCategory
 * @typedef {{
 *   id: string,
 *   label: string,
 *   showLabel: boolean,
 *   category: CuratedAvatarCategory,
 *   url: string,
 * }} CuratedAvatar
 */

/** @type {ReadonlyArray<CuratedAvatar>} */
export const CURATED_AVATARS = Object.freeze([
  // --- People (12, clean circles without visible labels) ---
  {
    id: 'chef-glasses',
    label: 'שף עם משקפיים',
    showLabel: false,
    category: 'people',
    url: `${CURATED_AVATAR_URL_PREFIX}chef-glasses.jpg`,
  },
  {
    id: 'baker-bun',
    label: 'אופה עם גולגול',
    showLabel: false,
    category: 'people',
    url: `${CURATED_AVATAR_URL_PREFIX}baker-bun.jpg`,
  },
  {
    id: 'savta-baker',
    label: 'סבתא במטבח',
    showLabel: false,
    category: 'people',
    url: `${CURATED_AVATAR_URL_PREFIX}savta-baker.jpg`,
  },
  {
    id: 'saba-chef',
    label: 'סבא במטבח',
    showLabel: false,
    category: 'people',
    url: `${CURATED_AVATAR_URL_PREFIX}saba-chef.jpg`,
  },
  {
    id: 'grill-master',
    label: 'בשלן בסינר טרקוטה',
    showLabel: false,
    category: 'people',
    url: `${CURATED_AVATAR_URL_PREFIX}grill-master.jpg`,
  },
  {
    id: 'home-cook',
    label: 'בשלנית בסינר מרווה',
    showLabel: false,
    category: 'people',
    url: `${CURATED_AVATAR_URL_PREFIX}home-cook.jpg`,
  },
  {
    id: 'pastry-chef',
    label: 'קונדיטורית עם כובע שף',
    showLabel: false,
    category: 'people',
    url: `${CURATED_AVATAR_URL_PREFIX}pastry-chef.jpg`,
  },
  {
    id: 'braided-baker',
    label: 'בשלנית עם צמה',
    showLabel: false,
    category: 'people',
    url: `${CURATED_AVATAR_URL_PREFIX}braided-baker.jpg`,
  },
  {
    id: 'curly-cook',
    label: 'בשלן מתולתל',
    showLabel: false,
    category: 'people',
    url: `${CURATED_AVATAR_URL_PREFIX}curly-cook.jpg`,
  },
  {
    id: 'sous-chef',
    label: 'סו-שף עם בנדנה',
    showLabel: false,
    category: 'people',
    url: `${CURATED_AVATAR_URL_PREFIX}sous-chef.jpg`,
  },
  {
    id: 'pixie-cook',
    label: 'בשלנית בשיער קצר',
    showLabel: false,
    category: 'people',
    url: `${CURATED_AVATAR_URL_PREFIX}pixie-cook.jpg`,
  },
  {
    id: 'exec-chef',
    label: 'שף במעיל לבן',
    showLabel: false,
    category: 'people',
    url: `${CURATED_AVATAR_URL_PREFIX}exec-chef.jpg`,
  },

  // --- Food Mascots (8, natural Hebrew names) ---
  {
    id: 'lemon-grumpy',
    label: 'לימון חמוץ',
    showLabel: true,
    category: 'food',
    url: `${CURATED_AVATAR_URL_PREFIX}lemon-grumpy.jpg`,
  },
  {
    id: 'avocado-ripe',
    label: 'אבוקדו בשל',
    showLabel: true,
    category: 'food',
    url: `${CURATED_AVATAR_URL_PREFIX}avocado-ripe.jpg`,
  },
  {
    id: 'croissant-sleepy',
    label: 'קרואסון עייף',
    showLabel: true,
    category: 'food',
    url: `${CURATED_AVATAR_URL_PREFIX}croissant-sleepy.jpg`,
  },
  {
    id: 'pita-warm',
    label: 'פיתה חמה',
    showLabel: true,
    category: 'food',
    url: `${CURATED_AVATAR_URL_PREFIX}pita-warm.jpg`,
  },
  {
    id: 'challah-shabbat',
    label: 'חלה של שבת',
    showLabel: true,
    category: 'food',
    url: `${CURATED_AVATAR_URL_PREFIX}challah-shabbat.jpg`,
  },
  {
    id: 'chili-spicy',
    label: 'פלפל חריף',
    showLabel: true,
    category: 'food',
    url: `${CURATED_AVATAR_URL_PREFIX}chili-spicy.jpg`,
  },
  {
    id: 'bourekas-crispy',
    label: 'בורקס פריך',
    showLabel: true,
    category: 'food',
    url: `${CURATED_AVATAR_URL_PREFIX}bourekas-crispy.jpg`,
  },
  {
    id: 'coffee-morning',
    label: 'קפה של בוקר',
    showLabel: true,
    category: 'food',
    url: `${CURATED_AVATAR_URL_PREFIX}coffee-morning.jpg`,
  },

  // --- Kitchen Animals (4, rhyming Hebrew names) ---
  {
    id: 'cat-chef',
    label: 'חתול תיבול',
    showLabel: true,
    category: 'animals',
    url: `${CURATED_AVATAR_URL_PREFIX}cat-chef.jpg`,
  },
  {
    id: 'puppy-chef',
    label: 'גור פירור',
    showLabel: true,
    category: 'animals',
    url: `${CURATED_AVATAR_URL_PREFIX}puppy-chef.jpg`,
  },
  {
    id: 'bear-baker',
    label: 'דובון קינמון',
    showLabel: true,
    category: 'animals',
    url: `${CURATED_AVATAR_URL_PREFIX}bear-baker.jpg`,
  },
  {
    id: 'fox-chef',
    label: 'שועל משוכלל',
    showLabel: true,
    category: 'animals',
    url: `${CURATED_AVATAR_URL_PREFIX}fox-chef.jpg`,
  },
]);

/** @type {ReadonlyMap<string, CuratedAvatar>} */
export const CURATED_AVATAR_BY_ID = new Map(CURATED_AVATARS.map((item) => [item.id, item]));

/**
 * Returns the canonical relative avatar path (`/assets/avatars/<id>.jpg`) for a curated
 * avatar ID, or null if unknown.
 * @param {string | null | undefined} id
 * @returns {string | null}
 */
export function getCuratedAvatarUrl(id) {
  if (typeof id !== 'string') return null;
  return CURATED_AVATAR_BY_ID.get(id.trim())?.url ?? null;
}

/**
 * Returns an absolute HTTPS URL (`https://<origin>/assets/avatars/<id>.jpg`) for saving
 * a curated avatar to Firestore so older mobile clients (e.g. v0.9.0) that cannot resolve
 * relative `/assets/...` paths can still load the image over HTTPS.
 * @param {string | null | undefined} id
 * @param {string | null | undefined} [origin]
 * @returns {string | null}
 */
export function getAbsoluteCuratedAvatarUrl(id, origin = DEFAULT_CURATED_AVATAR_ORIGIN) {
  const path = getCuratedAvatarUrl(id);
  if (!path) return null;
  const trimmed = typeof origin === 'string' ? origin.trim().replace(/\/+$/, '') : '';
  const baseOrigin = /^https?:\/\/[^/\s]+$/i.test(trimmed)
    ? trimmed
    : DEFAULT_CURATED_AVATAR_ORIGIN;
  return `${baseOrigin}${path}`;
}

/**
 * Extracts a known curated avatar ID from either a relative (`/assets/avatars/<id>.jpg`)
 * or absolute (`https://.../assets/avatars/<id>.jpg`) URL.
 * @param {unknown} url
 * @returns {string | null}
 */
export function getCuratedAvatarIdFromUrl(url) {
  if (typeof url !== 'string' || !url) return null;
  const clean = url.split(/[?#]/)[0];
  const idx = clean.indexOf(CURATED_AVATAR_URL_PREFIX);
  if (idx === -1) return null;
  const filename = clean.slice(idx + CURATED_AVATAR_URL_PREFIX.length);
  const id = filename.replace(/\.jpg$/i, '');
  return CURATED_AVATAR_BY_ID.has(id) ? id : null;
}

/**
 * Whether a URL points to one of the curated Soft Minimal Clay avatars.
 * @param {unknown} url
 * @returns {boolean}
 */
export function isCuratedAvatarUrl(url) {
  return getCuratedAvatarIdFromUrl(url) !== null;
}

/**
 * Daily generation quota for Phase 2 AI "Create from Photo" (approved & manager users).
 */
export const AVATAR_GEN_DAILY_LIMIT = 10;

/**
 * Shared headwear choices for AI clay avatar generation.
 * @type {ReadonlyArray<{ id: string, label: string }>}
 */
export const AVATAR_HEADWEAR_OPTIONS = Object.freeze([
  { id: 'none', label: 'ללא' },
  { id: 'chef-hat', label: 'כובע שף' },
  { id: 'bandana', label: 'בנדנה' },
]);

/**
 * Shared outfit choices for AI clay avatar generation.
 * @type {ReadonlyArray<{ id: string, label: string }>}
 */
export const AVATAR_OUTFIT_OPTIONS = Object.freeze([
  { id: 'apron', label: 'סינר' },
  { id: 'chef-jacket', label: 'מעיל שף' },
  { id: 'shirt', label: 'חולצה' },
]);

/**
 * Shared color palette choices for AI clay avatar outfit/bandana accents.
 * @type {ReadonlyArray<{ id: string, label: string }>}
 */
export const AVATAR_COLOR_OPTIONS = Object.freeze([
  { id: 'sage', label: 'מרווה' },
  { id: 'terracotta', label: 'טרקוטה' },
  { id: 'cream', label: 'קרם' },
  { id: 'navy', label: 'כחול' },
  { id: 'ochre', label: 'חרדל' },
]);

/**
 * Shared optional held kitchen prop choices for AI clay avatar generation.
 * @type {ReadonlyArray<{ id: string, label: string }>}
 */
export const AVATAR_HELD_ITEM_OPTIONS = Object.freeze([
  { id: 'none', label: 'ללא' },
  { id: 'spoon', label: 'כף עץ' },
  { id: 'whisk', label: 'מטרפה' },
  { id: 'rolling-pin', label: 'מערוך' },
  { id: 'herbs', label: 'רוזמרין' },
  { id: 'coffee', label: 'ספל קפה' },
]);
