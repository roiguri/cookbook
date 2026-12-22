# Firebase Image Optimization Setup

This document describes how recipe images are resized into WebP variants (`_400x400.webp` and `_1080x1080.webp`) and loaded at runtime.

## 1. Cloud Function (`resizeRecipeImage`)

Replaces the legacy Firebase "Resize Images" extension (ahead of the Firebase Extensions shutdown on 2027-03-31, tracked in #390). Implemented in `functions/resize-images.js` and exported from `functions/index.js` as an `onObjectFinalized` v2 Storage trigger:

- **Watched path:** `recipes/{recipeId}/images/{fileName}`
- **Generated sizes:** `400x400` and `1080x1080` (`fit: "inside"`, `withoutEnlargement: true`, EXIF auto-orient via `.rotate()`)
- **Output format:** WebP (`image/webp`, quality 80, `Cache-Control: public, max-age=31536000`)
- **Original file:** Kept intact for the app's fallback waterfall
- **Loop protection:** Skips non-`image/*` files, filenames ending in `_400x400.webp` / `_1080x1080.webp`, and files with `customMetadata.resizedImage === "true"`
- **Rule compatibility:** Copies `customMetadata.uploadedBy` from the original file so `storage.rules` continue to allow authors to delete their own thumbnails

## 2. Cutover from the Legacy Extension

1. Deploy `resizeRecipeImage` to staging, upload a test recipe photo, and confirm `_400x400.webp` and `_1080x1080.webp` are created.
2. Uninstall the Firebase Resize Images extension on staging.
3. Repeat on production before 2027-03-31.

## 3. Runtime architecture

Runtime URL resolution and deletion are owned by `RecipeImageService`:

- `getOptimizedUrl(image, size)` does the **WebP → full → null** waterfall, so the user sees the original immediately after upload while the resize extension is still catching up, and falls back to a CSS placeholder if all Storage paths fail.
- `deleteFiles(image)` cleans up the original plus all generated variants (`_400x400.webp`, `_1080x1080.webp`, the `_original.<ext>` AI-enhance backup, and the backup's variants).

See [`docs/architecture/services.md`](architecture/services.md) for the full service surface.
