const sharp = require('sharp');

/**
 * Target WebP variants expected by RecipeImageService.getOptimizedUrl() on
 * both Web and Mobile (`_400x400.webp` for cards/previews, `_1080x1080.webp`
 * for detail/carousel). Matches the legacy Firebase Resize Images extension
 * configuration (`fit: "inside"`, preserve aspect ratio, keep original).
 */
const RESIZE_TARGETS = Object.freeze([
  Object.freeze({ width: 400, height: 400, suffix: '400x400' }),
  Object.freeze({ width: 1080, height: 1080, suffix: '1080x1080' }),
]);

const RECIPE_IMAGE_PATH_RE = /^recipes\/[^/]+\/images\/[^/]+$/;
const VARIANT_SUFFIX_RE = /(?:_400x400|_1080x1080)\.webp$/i;
const CACHE_CONTROL = 'public, max-age=31536000';

/**
 * Compute the sibling WebP variant path for a recipe image.
 * Example: `recipes/r1/images/img-1.jpg` -> `recipes/r1/images/img-1_400x400.webp`.
 *
 * @param {string} filePath
 * @param {string} suffix
 * @return {string}
 */
function buildVariantPath(filePath, suffix) {
  const lastSlash = filePath.lastIndexOf('/');
  const lastDot = filePath.lastIndexOf('.');
  if (lastDot > lastSlash) {
    return `${filePath.slice(0, lastDot)}_${suffix}.webp`;
  }
  return `${filePath}_${suffix}.webp`;
}

/**
 * Decide whether a finalized Cloud Storage object should be resized.
 * Three independent loop guards prevent recursive triggers:
 *   1. Path must match `recipes/{recipeId}/images/{fileName}`.
 *   2. Content-Type must start with `image/`.
 *   3. Filename must not end with `_400x400.webp` / `_1080x1080.webp` and
 *      `metadata.resizedImage` must not be `"true"`.
 *
 * @param {Object} objectData - CloudEvent `event.data` from `onObjectFinalized`.
 * @return {{ shouldResize: boolean, reason?: string }}
 */
function shouldResizeObject(objectData) {
  if (!objectData || typeof objectData !== 'object') {
    return { shouldResize: false, reason: 'missing-object' };
  }
  const filePath = objectData.name;
  if (typeof filePath !== 'string' || !RECIPE_IMAGE_PATH_RE.test(filePath)) {
    return { shouldResize: false, reason: 'path-not-watched' };
  }
  const contentType = objectData.contentType || '';
  if (typeof contentType !== 'string' || !contentType.startsWith('image/')) {
    return { shouldResize: false, reason: 'not-an-image' };
  }
  if (VARIANT_SUFFIX_RE.test(filePath)) {
    return { shouldResize: false, reason: 'already-variant-suffix' };
  }
  const customMeta = objectData.metadata || {};
  if (customMeta.resizedImage === 'true') {
    return { shouldResize: false, reason: 'already-resized-metadata' };
  }
  return { shouldResize: true };
}

/**
 * Resize an image buffer to WebP preserving aspect ratio (`fit: "inside"`,
 * auto-orienting EXIF rotation, never upscaling smaller images).
 *
 * @param {Buffer} inputBuffer
 * @param {{ width: number, height: number }} target
 * @return {Promise<Buffer>}
 */
async function resizeImageBuffer(inputBuffer, target) {
  return sharp(inputBuffer)
    .rotate()
    .resize(target.width, target.height, {
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 80 })
    .toBuffer();
}

/**
 * Download an uploaded recipe image, generate `_400x400.webp` and
 * `_1080x1080.webp` siblings in parallel, and preserve `uploadedBy` metadata so
 * storage.rules (`isTaggedAsCaller`) continue to allow author cleanup.
 *
 * @param {Object} objectData - CloudEvent `event.data` from `onObjectFinalized`.
 * @param {Object} bucket - Firebase Admin Storage bucket instance.
 * @return {Promise<{ skipped: boolean, reason?: string, generated: string[] }>}
 */
async function handleRecipeImageFinalized(objectData, bucket) {
  const decision = shouldResizeObject(objectData);
  if (!decision.shouldResize) {
    return { skipped: true, reason: decision.reason, generated: [] };
  }

  const filePath = objectData.name;
  const customMeta = objectData.metadata || {};
  const uploadedBy =
    typeof customMeta.uploadedBy === 'string' && customMeta.uploadedBy
      ? customMeta.uploadedBy
      : null;

  const [inputBuffer] = await bucket.file(filePath).download();

  const generated = await Promise.all(
    RESIZE_TARGETS.map(async (target) => {
      const variantPath = buildVariantPath(filePath, target.suffix);
      const outputBuffer = await resizeImageBuffer(inputBuffer, target);
      const metadata = {
        resizedImage: 'true',
      };
      if (uploadedBy) {
        metadata.uploadedBy = uploadedBy;
      }

      await bucket.file(variantPath).save(outputBuffer, {
        resumable: false,
        metadata: {
          contentType: 'image/webp',
          cacheControl: CACHE_CONTROL,
          metadata,
        },
      });
      return variantPath;
    }),
  );

  return { skipped: false, generated };
}

module.exports = {
  RESIZE_TARGETS,
  RECIPE_IMAGE_PATH_RE,
  buildVariantPath,
  shouldResizeObject,
  resizeImageBuffer,
  handleRecipeImageFinalized,
};
