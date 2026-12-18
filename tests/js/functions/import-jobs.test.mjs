import { jest } from '@jest/globals';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const importJobs = require('../../../functions/import-jobs.js');

const {
  ERROR_MESSAGES,
  classifyImportError,
  cleanupTempImages,
  isOwnedTempPath,
  processImportJob,
} = importJobs;

function makeMockDb(initialJob) {
  let current = initialJob ? { ...initialJob } : null;
  const updates = [];
  const createdRecipes = new Map();
  let recipeSeq = 0;

  const docRef = {
    update: jest.fn(async (patch) => {
      updates.push(patch);
      current = current ? { ...current, ...patch } : { ...patch };
    }),
    delete: jest.fn(async () => {
      current = null;
    }),
  };

  const db = {
    collection: jest.fn((name) => {
      if (name === 'recipes') {
        return {
          doc: jest.fn((explicitId) => {
            const id = explicitId || `draft-${++recipeSeq}`;
            return {
              id,
              set: jest.fn(async (data) => {
                createdRecipes.set(id, { ...data });
              }),
            };
          }),
        };
      }
      return {
        doc: jest.fn(() => ({
          collection: jest.fn(() => ({
            doc: jest.fn(() => docRef),
          })),
        })),
      };
    }),
    runTransaction: jest.fn(async (fn) => {
      const tx = {
        get: jest.fn(async () => ({
          exists: current !== null,
          data: () => (current ? { ...current } : undefined),
        })),
        update: jest.fn((_ref, patch) => {
          updates.push(patch);
          current = current ? { ...current, ...patch } : { ...patch };
        }),
      };
      return fn(tx);
    }),
  };

  return { db, docRef, updates, createdRecipes, getCurrent: () => current };
}

function makeMockBucket(filesByPath = {}) {
  const deleted = [];
  return {
    deleted,
    file: jest.fn((filePath) => ({
      download: jest.fn(async () => {
        const entry = filesByPath[filePath];
        if (!entry) throw new Error(`Not found: ${filePath}`);
        return [Buffer.from(entry.bytes)];
      }),
      getMetadata: jest.fn(async () => [{ contentType: filesByPath[filePath]?.mimeType }]),
      delete: jest.fn(async () => {
        deleted.push(filePath);
      }),
    })),
  };
}

describe('functions/import-jobs — background AI recipe extraction', () => {
  const FIXED_NOW = { _seconds: 1700000000, _nanoseconds: 0 };

  describe('isOwnedTempPath & classifyImportError', () => {
    it('accepts only paths strictly inside users/{uid}/import-temp/{jobId}/', () => {
      expect(isOwnedTempPath('u1', 'j1', 'users/u1/import-temp/j1/0.jpg')).toBe(true);
      expect(isOwnedTempPath('u1', 'j1', 'users/u2/import-temp/j1/0.jpg')).toBe(false);
      expect(isOwnedTempPath('u1', 'j1', 'users/u1/import-temp/j1/../j2/0.jpg')).toBe(false);
      expect(isOwnedTempPath('u1', 'j1', 'recipes/r1/images/a.jpg')).toBe(false);
    });

    it('classifies walled social sites, invalid URLs, and missing recipe errors', () => {
      expect(
        classifyImportError(
          new Error('Fetch failed'),
          'url',
          'https://www.instagram.com/reel/abc/',
        ),
      ).toEqual({
        errorCode: 'unsupported_site',
        errorMessage: ERROR_MESSAGES.unsupported_site,
      });

      expect(
        classifyImportError(new Error('input is not a valid YouTube URL'), 'video', 'bad'),
      ).toEqual({
        errorCode: 'invalid_url',
        errorMessage: ERROR_MESSAGES.invalid_url,
      });

      expect(
        classifyImportError(
          new Error('Could not extract valid recipe data from this URL.'),
          'url',
          'https://example.com/blog',
        ),
      ).toEqual({
        errorCode: 'no_recipe',
        errorMessage: ERROR_MESSAGES.no_recipe,
      });
    });
  });

  describe('processImportJob', () => {
    it('skips jobs that are already processing or ready (idempotent)', async () => {
      const { db } = makeMockDb({ status: 'processing', mode: 'url', sourceUrl: 'https://a.test' });
      const extractRecipeFromUrl = jest.fn();
      const res = await processImportJob('u1', 'j1', {
        db,
        now: () => FIXED_NOW,
        extractRecipeFromUrl,
      });
      expect(res).toEqual({ skipped: true });
      expect(extractRecipeFromUrl).not.toHaveBeenCalled();
    });

    it('processes a URL job directly into a private to-try draft and sends a push to /recipe/:id', async () => {
      const { db, createdRecipes, getCurrent } = makeMockDb({
        userId: 'u1',
        mode: 'url',
        status: 'queued',
        sourceUrl: 'https://recipes.example.test/shakshuka',
        tempImagePaths: [],
      });
      const extracted = { name: 'שקשוקה ביתית', category: 'breakfast-brunch' };
      const extractRecipeFromUrl = jest.fn(async () => extracted);
      const sendNotificationToUsers = jest.fn(async () => ({ sent: 1 }));

      const res = await processImportJob('u1', 'j1', {
        db,
        now: () => FIXED_NOW,
        extractRecipeFromUrl,
        sendNotificationToUsers,
      });

      expect(res).toEqual({ status: 'ready', recipeId: 'draft-1', recipeName: 'שקשוקה ביתית' });
      expect(extractRecipeFromUrl).toHaveBeenCalledWith('https://recipes.example.test/shakshuka');
      expect(getCurrent()).toBeNull();
      expect(createdRecipes.get('draft-1')).toMatchObject({
        name: 'שקשוקה ביתית',
        category: 'breakfast-brunch',
        attribution: 'https://recipes.example.test/shakshuka',
        authorId: 'u1',
        visibility: 'private',
        stage: 'to-try',
      });
      expect(sendNotificationToUsers).toHaveBeenCalledWith(['u1'], {
        title: 'המתכון נשמר אצלך בטיוטות!',
        body: 'שקשוקה ביתית',
        collapseKey: 'import-job-j1',
        url: '/recipe/draft-1',
        category: 'imports',
        data: {
          type: 'import-job-ready',
          importJobId: 'j1',
          recipeId: 'draft-1',
        },
      });
    });

    it('downloads temp images for image mode, saves private draft, and cleans up temp storage', async () => {
      const imgPath = 'users/u1/import-temp/j2/0.jpg';
      const { db, createdRecipes, getCurrent } = makeMockDb({
        userId: 'u1',
        mode: 'image',
        status: 'queued',
        sourceUrl: null,
        tempImagePaths: [imgPath, 'users/other/import-temp/j2/sneaky.jpg'],
      });
      const bucket = makeMockBucket({
        [imgPath]: { bytes: 'fake-jpg-bytes', mimeType: 'image/jpeg' },
      });
      const extractRecipeFromImage = jest.fn(async () => ({ name: 'עוגת שוקולד' }));
      const sendNotificationToUsers = jest.fn(async () => ({ sent: 1 }));

      const res = await processImportJob('u1', 'j2', {
        db,
        bucket,
        now: () => FIXED_NOW,
        extractRecipeFromImage,
        sendNotificationToUsers,
      });

      expect(res).toEqual({ status: 'ready', recipeId: 'draft-1', recipeName: 'עוגת שוקולד' });
      expect(extractRecipeFromImage).toHaveBeenCalledWith([
        { base64: Buffer.from('fake-jpg-bytes').toString('base64'), mimeType: 'image/jpeg' },
      ]);
      expect(bucket.deleted).toEqual([imgPath]);
      expect(getCurrent()).toBeNull();
      expect(createdRecipes.get('draft-1')).toMatchObject({
        name: 'עוגת שוקולד',
        authorId: 'u1',
        visibility: 'private',
        stage: 'to-try',
      });
    });

    it('marks failed, logs to failed_url_extractions, and notifies user on extraction error', async () => {
      const { db, getCurrent } = makeMockDb({
        userId: 'u1',
        mode: 'video',
        status: 'queued',
        sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        tempImagePaths: [],
      });
      const err = new Error('Could not extract valid recipe data from this video.');
      const extractRecipeFromVideo = jest.fn(async () => {
        throw err;
      });
      const logFailedUrlExtraction = jest.fn(async () => {});
      const sendNotificationToUsers = jest.fn(async () => ({ sent: 1 }));

      const res = await processImportJob('u1', 'j3', {
        db,
        now: () => FIXED_NOW,
        extractRecipeFromVideo,
        logFailedUrlExtraction,
        sendNotificationToUsers,
      });

      expect(res).toEqual({
        status: 'failed',
        errorCode: 'no_recipe',
        errorMessage: ERROR_MESSAGES.no_recipe,
      });
      expect(logFailedUrlExtraction).toHaveBeenCalledWith(
        'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        err,
        'u1',
        'video',
      );
      expect(getCurrent()).toMatchObject({
        status: 'failed',
        extractedData: null,
        errorCode: 'no_recipe',
        errorMessage: ERROR_MESSAGES.no_recipe,
      });
      expect(sendNotificationToUsers).toHaveBeenCalledWith(
        ['u1'],
        expect.objectContaining({
          url: '/(tabs)/my-recipes',
          data: { type: 'import-job-failed', importJobId: 'j3' },
        }),
      );
    });

    it('cleanupTempImages ignores paths outside users/{uid}/import-temp/{jobId}/', async () => {
      const bucket = makeMockBucket({});
      await cleanupTempImages(
        'u1',
        'j9',
        ['users/u1/import-temp/j9/a.jpg', 'users/u2/import-temp/j9/b.jpg'],
        { bucket },
      );
      expect(bucket.deleted).toEqual(['users/u1/import-temp/j9/a.jpg']);
    });
  });
});
