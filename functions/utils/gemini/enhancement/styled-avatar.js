const fs = require('node:fs');
const path = require('node:path');
const { createClient, IMAGE_ENHANCEMENT_MODEL } = require('../client');

const STYLE_REF_PATH = path.resolve(__dirname, '../../../assets/clay-avatar-style-ref.jpg');
const MAX_INPUT_BASE64_CHARS = 4 * 1024 * 1024; // ~3 MB binary
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const COLOR_DESCRIPTIONS = Object.freeze({
  sage: 'soft sage-green',
  terracotta: 'warm terracotta',
  cream: 'warm oatmeal-cream',
  navy: 'soft muted navy-blue',
  ochre: 'warm mustard-ochre',
});

const HEADWEAR_PROMPTS = Object.freeze({
  none: () => 'with no hat or headwear, showing their natural hairstyle clearly',
  'chef-hat': () =>
    'wearing a cute small smooth white chef toque hat tilted playfully on top of their head',
  bandana: (colorDesc) =>
    `wearing a cute tied ${colorDesc} kitchen bandana headband across their forehead`,
});

const OUTFIT_PROMPTS = Object.freeze({
  apron: (colorDesc) => `wearing a ${colorDesc} linen kitchen apron over a soft warm cream t-shirt`,
  'chef-jacket': (colorDesc) =>
    `wearing a crisp classic white double-breasted chef jacket with subtle ${colorDesc} trim`,
  shirt: (colorDesc) => `wearing a cozy smooth ${colorDesc} casual kitchen sweater/shirt`,
});

const HELD_ITEM_PROMPTS = Object.freeze({
  none: 'with no held props (clean shoulders-and-bust framing)',
  spoon: 'happily holding a small smooth wooden cooking spoon near their shoulder',
  whisk: 'happily holding a small smooth kitchen whisk near their shoulder',
  'rolling-pin': 'happily holding a small smooth wooden rolling pin near their shoulder',
  herbs: 'happily holding a small fresh sprig of green rosemary near their shoulder',
  coffee: 'happily holding a small cozy cream ceramic coffee mug near their shoulder',
});

let cachedStyleRefBase64 = null;

function getStyleReferenceBase64() {
  if (!cachedStyleRefBase64) {
    cachedStyleRefBase64 = fs.readFileSync(STYLE_REF_PATH).toString('base64');
  }
  return cachedStyleRefBase64;
}

/**
 * Normalizes and sanitizes optional styling parameters against the allowlist.
 * Also supports legacy `chefHat` / `apronColor` fields gracefully.
 * @param {Object} [rawOptions]
 * @returns {{ headwear: string, outfit: string, color: string, heldItem: string }}
 */
function normalizeAvatarStyleOptions(rawOptions = {}) {
  const src = rawOptions && typeof rawOptions === 'object' ? rawOptions : {};

  let rawHeadwear = src.headwear;
  if (rawHeadwear === undefined && typeof src.chefHat === 'boolean') {
    rawHeadwear = src.chefHat ? 'chef-hat' : 'none';
  }
  const headwear = Object.prototype.hasOwnProperty.call(HEADWEAR_PROMPTS, rawHeadwear)
    ? rawHeadwear
    : 'none';

  let rawOutfit = src.outfit;
  let rawColor = src.color;
  if (rawOutfit === undefined && src.apronColor === 'chef-jacket') {
    rawOutfit = 'chef-jacket';
  }
  if (rawColor === undefined && typeof src.apronColor === 'string') {
    rawColor = src.apronColor;
  }

  const outfit = Object.prototype.hasOwnProperty.call(OUTFIT_PROMPTS, rawOutfit)
    ? rawOutfit
    : 'apron';
  const color = Object.prototype.hasOwnProperty.call(COLOR_DESCRIPTIONS, rawColor)
    ? rawColor
    : 'sage';
  const heldItem = Object.prototype.hasOwnProperty.call(HELD_ITEM_PROMPTS, src.heldItem)
    ? src.heldItem
    : 'none';

  return { headwear, outfit, color, heldItem };
}

/**
 * Builds the Style C Soft Minimal Clay prompt anchored to Image 1 (reference)
 * and Image 2 (the user's photo).
 * @param {{ headwear: string, outfit: string, color: string, heldItem: string }} options
 * @returns {string}
 */
function buildStyledAvatarPrompt({ headwear, outfit, color, heldItem }) {
  const colorDesc = COLOR_DESCRIPTIONS[color] || COLOR_DESCRIPTIONS.sage;
  const headwearClause = HEADWEAR_PROMPTS[headwear](colorDesc);
  const outfitClause = OUTFIT_PROMPTS[outfit](colorDesc);
  const heldClause = HELD_ITEM_PROMPTS[heldItem];

  return [
    'You are creating a square 1:1 user profile avatar for a warm family cookbook app.',
    'IMAGE 1 is the EXACT art-style reference. Match IMAGE 1 strictly:',
    '- Ultra-smooth matte 3D clay / vinyl toy-figurine material (completely smooth airbrushed surface, ZERO rough dimples, ZERO fingerprints, ZERO realistic skin pores).',
    '- Simple solid dark-brown oval bead eyes (NO white sclera, NO realistic irises, NO glossy anime highlights), gentle rosy cheeks, soft warm studio lighting.',
    '- Centered head-and-shoulders bust ending in a soft curved bottom edge with generous margins around the head and shoulders for circular cropping.',
    '- Plain solid soft warm cream (#F4EFE6) background. No text, no borders, no frames, no watermarks.',
    'IMAGE 2 is the person to portray. Faithfully preserve their recognizable features in this cute minimalist clay style:',
    '- Keep their hairstyle, hair color, skin tone, glasses (if worn), beard/mustache (if present), approximate age, and warm friendly smile.',
    `Styling details: ${headwearClause}; ${outfitClause}; ${heldClause}.`,
    'Output ONLY the finished 1:1 avatar image.',
  ].join('\n');
}

/**
 * Generates a Style C Soft Minimal Clay avatar from a user photo using Gemini
 * (`IMAGE_ENHANCEMENT_MODEL`, currently `gemini-nano-banana-3`).
 *
 * @param {{ image: { base64: string, mimeType?: string }, options?: Object }} params
 * @returns {Promise<{ base64: string, mimeType: string, options: { headwear: string, outfit: string, color: string, heldItem: string } }>}
 */
async function generateStyledAvatar({ image, options }) {
  if (!image || typeof image !== 'object' || typeof image.base64 !== 'string' || !image.base64) {
    throw new Error('image.base64 is required');
  }
  if (image.base64.length > MAX_INPUT_BASE64_CHARS) {
    throw new Error('Image payload is too large (max ~3 MB)');
  }
  const inputMimeType = image.mimeType || 'image/jpeg';
  if (!ALLOWED_MIME_TYPES.has(inputMimeType)) {
    throw new Error(`Unsupported image MIME type: ${inputMimeType}`);
  }

  const normalized = normalizeAvatarStyleOptions(options);
  const promptText = buildStyledAvatarPrompt(normalized);
  const styleRefBase64 = getStyleReferenceBase64();

  const client = createClient();
  const response = await client.models.generateContent({
    model: IMAGE_ENHANCEMENT_MODEL,
    contents: [
      {
        parts: [
          { text: promptText },
          { inlineData: { data: styleRefBase64, mimeType: 'image/jpeg' } },
          { inlineData: { data: image.base64, mimeType: inputMimeType } },
        ],
      },
    ],
  });

  const responseParts = response?.candidates?.[0]?.content?.parts || [];
  const imagePart = responseParts.find((p) => p.inlineData && p.inlineData.data);

  if (!imagePart) {
    const textPart = responseParts.find((p) => typeof p.text === 'string' && p.text.length > 0);
    const detail = textPart ? `: ${textPart.text.slice(0, 200)}` : '';
    throw new Error(`Gemini did not return an avatar image${detail}`);
  }

  return {
    base64: imagePart.inlineData.data,
    mimeType: imagePart.inlineData.mimeType || 'image/png',
    options: normalized,
  };
}

module.exports = {
  COLOR_DESCRIPTIONS,
  HEADWEAR_PROMPTS,
  OUTFIT_PROMPTS,
  HELD_ITEM_PROMPTS,
  normalizeAvatarStyleOptions,
  buildStyledAvatarPrompt,
  generateStyledAvatar,
};
