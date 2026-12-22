import { jest } from '@jest/globals';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sharp = require('../../../functions/node_modules/sharp');
const {
  buildVariantPath,
  shouldResizeObject,
  resizeImageBuffer,
  handleRecipeImageFinalized,
} = require('../../../functions/resize-images');

describe('functions/resize-images (#390)', () => {
  describe('buildVariantPath', () => {
    it('replaces the file extension with _<size>.webp', () => {
      expect(buildVariantPath('recipes/r1/images/img-1.jpg', '400x400')).toBe(
        'recipes/r1/images/img-1_400x400.webp',
      );
      expect(buildVariantPath('recipes/r1/images/my.photo.PNG', '1080x1080')).toBe(
        'recipes/r1/images/my.photo_1080x1080.webp',
      );
    });

    it('appends suffix cleanly when there is no extension', () => {
      expect(buildVariantPath('recipes/r1/images/photo', '400x400')).toBe(
        'recipes/r1/images/photo_400x400.webp',
      );
    });
  });

  describe('shouldResizeObject', () => {
    it('accepts original recipe images under recipes/{id}/images/{file}', () => {
      expect(
        shouldResizeObject({
          name: 'recipes/r1/images/img-123.jpg',
          contentType: 'image/jpeg',
          metadata: { uploadedBy: 'u1' },
        }),
      ).toEqual({ shouldResize: true });
    });

    it('skips non-watched folders', () => {
      for (const path of [
        'recipes/r1/media/step.jpg',
        'suggestions/s1/images/a.jpg',
        'avatars/u1.png',
        'img/recipes/full/cat/a.jpg',
        'recipes/r1/images/nested/a.jpg',
      ]) {
        expect(shouldResizeObject({ name: path, contentType: 'image/jpeg' })).toEqual({
          shouldResize: false,
          reason: 'path-not-watched',
        });
      }
    });

    it('skips non-image content types', () => {
      expect(
        shouldResizeObject({ name: 'recipes/r1/images/a.mp4', contentType: 'video/mp4' }),
      ).toEqual({ shouldResize: false, reason: 'not-an-image' });
      expect(shouldResizeObject({ name: 'recipes/r1/images/a.jpg' })).toEqual({
        shouldResize: false,
        reason: 'not-an-image',
      });
    });

    it('skips already-resized filenames and resizedImage metadata to prevent loops', () => {
      expect(
        shouldResizeObject({
          name: 'recipes/r1/images/img-1_400x400.webp',
          contentType: 'image/webp',
        }),
      ).toEqual({ shouldResize: false, reason: 'already-variant-suffix' });

      expect(
        shouldResizeObject({
          name: 'recipes/r1/images/img-1_1080x1080.webp',
          contentType: 'image/webp',
        }),
      ).toEqual({ shouldResize: false, reason: 'already-variant-suffix' });

      expect(
        shouldResizeObject({
          name: 'recipes/r1/images/img-1.webp',
          contentType: 'image/webp',
          metadata: { resizedImage: 'true' },
        }),
      ).toEqual({ shouldResize: false, reason: 'already-resized-metadata' });
    });
  });

  describe('resizeImageBuffer (sharp)', () => {
    it('resizes a 1600x900 JPEG to WebP preserving aspect ratio', async () => {
      const input = await sharp({
        create: { width: 1600, height: 900, channels: 3, background: { r: 220, g: 120, b: 60 } },
      })
        .jpeg()
        .toBuffer();

      const thumb = await resizeImageBuffer(input, { width: 400, height: 400 });
      const thumbMeta = await sharp(thumb).metadata();
      expect(thumbMeta.format).toBe('webp');
      expect(thumbMeta.width).toBe(400);
      expect(thumbMeta.height).toBe(225);

      const full = await resizeImageBuffer(input, { width: 1080, height: 1080 });
      const fullMeta = await sharp(full).metadata();
      expect(fullMeta.format).toBe('webp');
      expect(fullMeta.width).toBe(1080);
      expect(fullMeta.height).toBe(608);
    });

    it('does not upscale images smaller than the target bounds', async () => {
      const small = await sharp({
        create: { width: 200, height: 150, channels: 3, background: { r: 40, g: 160, b: 80 } },
      })
        .png()
        .toBuffer();

      const out = await resizeImageBuffer(small, { width: 400, height: 400 });
      const meta = await sharp(out).metadata();
      expect(meta.format).toBe('webp');
      expect(meta.width).toBe(200);
      expect(meta.height).toBe(150);
    });
  });

  describe('handleRecipeImageFinalized', () => {
    it('generates both WebP variants and preserves uploadedBy metadata', async () => {
      const input = await sharp({
        create: { width: 1200, height: 800, channels: 3, background: { r: 180, g: 90, b: 40 } },
      })
        .jpeg()
        .toBuffer();

      const saved = new Map();
      const bucket = {
        file: jest.fn((filePath) => ({
          download: jest.fn(async () => [input]),
          save: jest.fn(async (buf, opts) => {
            saved.set(filePath, { buf, opts });
          }),
        })),
      };

      const result = await handleRecipeImageFinalized(
        {
          name: 'recipes/r-42/images/img-1.jpg',
          contentType: 'image/jpeg',
          metadata: { uploadedBy: 'author-1' },
        },
        bucket,
      );

      expect(result.skipped).toBe(false);
      expect(result.generated).toEqual([
        'recipes/r-42/images/img-1_400x400.webp',
        'recipes/r-42/images/img-1_1080x1080.webp',
      ]);

      for (const variantPath of result.generated) {
        const entry = saved.get(variantPath);
        expect(entry).toBeDefined();
        expect(entry.opts.metadata.contentType).toBe('image/webp');
        expect(entry.opts.metadata.cacheControl).toBe('public, max-age=31536000');
        expect(entry.opts.metadata.metadata).toEqual({
          resizedImage: 'true',
          uploadedBy: 'author-1',
        });
        const meta = await sharp(entry.buf).metadata();
        expect(meta.format).toBe('webp');
      }
    });

    it('skips without touching Storage when loop guards trigger', async () => {
      const bucket = { file: jest.fn() };
      const result = await handleRecipeImageFinalized(
        {
          name: 'recipes/r-42/images/img-1_400x400.webp',
          contentType: 'image/webp',
          metadata: { resizedImage: 'true' },
        },
        bucket,
      );
      expect(result).toEqual({
        skipped: true,
        reason: 'already-variant-suffix',
        generated: [],
      });
      expect(bucket.file).not.toHaveBeenCalled();
    });
  });
});
