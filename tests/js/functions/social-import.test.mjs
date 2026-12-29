/** @jest-environment node */
import { jest } from '@jest/globals';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  LEASE_MS,
  OFFLINE_TIMEOUT_MS,
  SOCIAL_QUEUE_COLLECTION,
  claimNextSocialJob,
  enqueueSocialImportJob,
  submitSocialImportResult,
  sweepSocialImportQueue,
  verifyWorkerToken,
} = require('../../../functions/social-import.js');
const { ERROR_MESSAGES, processImportJob } = require('../../../functions/import-jobs.js');

const BASE_MS = 1_700_000_000_000;
const makeTs = (ms) => ({ toMillis: () => ms });
const FIXED_NOW = makeTs(BASE_MS);

function makeMockStore({ jobs = {}, queue = {} } = {}) {
  const jobStore = new Map(Object.entries(jobs).map(([k, v]) => [k, { ...v }]));
  const queueStore = new Map(Object.entries(queue).map(([k, v]) => [k, { ...v }]));
  const recipeStore = new Map();
  let recipeSeq = 0;

  function makeDocRef(storeMap, key) {
    return {
      id: key,
      async get() {
        const val = storeMap.get(key);
        return {
          id: key,
          exists: Boolean(val),
          data: () => (val ? { ...val } : undefined),
          ref: this,
        };
      },
      async set(data) {
        storeMap.set(key, { ...data });
      },
      async update(patch) {
        const cur = storeMap.get(key);
        if (!cur) throw new Error(`Missing doc ${key}`);
        storeMap.set(key, { ...cur, ...patch });
      },
      async delete() {
        storeMap.delete(key);
      },
    };
  }

  function makeQueueQuery(filters = []) {
    return {
      where(field, op, value) {
        return makeQueueQuery([...filters, { field, op, value }]);
      },
      orderBy() {
        return makeQueueQuery(filters);
      },
      limit(n) {
        return {
          async get() {
            const matched = [];
            for (const [id, data] of queueStore.entries()) {
              const ok = filters.every(({ field, op, value }) => {
                const v = data[field];
                if (op === '==') return v === value;
                if (op === '<=') {
                  const vMs = typeof v?.toMillis === 'function' ? v.toMillis() : v;
                  const targetMs = typeof value?.toMillis === 'function' ? value.toMillis() : value;
                  return vMs != null && vMs <= targetMs;
                }
                return false;
              });
              if (ok) {
                const ref = makeDocRef(queueStore, id);
                matched.push({ id, exists: true, data: () => ({ ...data }), ref });
              }
            }
            const docs = matched.slice(0, n);
            return { empty: docs.length === 0, docs };
          },
        };
      },
    };
  }

  const db = {
    collection(name) {
      if (name === SOCIAL_QUEUE_COLLECTION) {
        return {
          doc: (id) => makeDocRef(queueStore, id),
          where: (field, op, value) => makeQueueQuery([{ field, op, value }]),
        };
      }
      if (name === 'users') {
        return {
          doc: (uid) => ({
            collection: (sub) => {
              if (sub !== 'import_jobs') throw new Error(`Unexpected subcollection ${sub}`);
              return {
                doc: (jobId) => makeDocRef(jobStore, `${uid}/${jobId}`),
              };
            },
          }),
        };
      }
      if (name === 'recipes') {
        return {
          doc: (explicitId) => {
            const id = explicitId || `draft-${++recipeSeq}`;
            return makeDocRef(recipeStore, id);
          },
        };
      }
      throw new Error(`Unexpected collection ${name}`);
    },
    async runTransaction(fn) {
      const tx = {
        get: (ref) => ref.get(),
        set: (ref, data) => ref.set(data),
        update: (ref, patch) => ref.update(patch),
        delete: (ref) => ref.delete(),
      };
      return fn(tx);
    },
  };

  return { db, jobStore, queueStore, recipeStore };
}

function makeMockBucket(files = {}) {
  const deleted = [];
  const saved = new Map();
  return {
    deleted,
    saved,
    file(filePath) {
      return {
        async download() {
          const entry = files[filePath];
          if (!entry) throw new Error(`404 ${filePath}`);
          return [Buffer.from(entry)];
        },
        async getMetadata() {
          return [{ contentType: filePath.endsWith('.jpg') ? 'image/jpeg' : 'video/mp4' }];
        },
        async save(buffer, opts) {
          saved.set(filePath, { buffer, opts });
        },
        async delete() {
          deleted.push(filePath);
        },
        async getSignedUrl() {
          return [`https://storage.signed.test/${filePath}`];
        },
      };
    },
  };
}

describe('functions/social-import', () => {
  describe('verifyWorkerToken', () => {
    it('accepts matching Bearer token and rejects missing/wrong tokens', () => {
      expect(
        verifyWorkerToken({ headers: { authorization: 'Bearer secret-123' } }, 'secret-123'),
      ).toBe(true);
      expect(
        verifyWorkerToken({ headers: { Authorization: 'bearer secret-123' } }, 'secret-123'),
      ).toBe(true);
      expect(
        verifyWorkerToken({ headers: { authorization: 'Bearer wrong-token' } }, 'secret-123'),
      ).toBe(false);
      expect(verifyWorkerToken({ headers: { authorization: 'Bearer short' } }, 'secret-123')).toBe(
        false,
      );
      expect(verifyWorkerToken({ headers: {} }, 'secret-123')).toBe(false);
      expect(verifyWorkerToken({ headers: { authorization: 'Bearer secret-123' } }, '')).toBe(
        false,
      );
    });
  });

  describe('processImportJob social routing', () => {
    it('routes Instagram URLs to social_import_queue instead of Gemini urlContext', async () => {
      const { db, jobStore, queueStore } = makeMockStore({
        jobs: {
          'u1/ig1': {
            userId: 'u1',
            mode: 'url',
            status: 'queued',
            sourceUrl: 'https://www.instagram.com/reel/ABC123/',
            tempImagePaths: [],
          },
        },
      });
      const extractRecipeFromUrl = jest.fn();

      const res = await processImportJob('u1', 'ig1', {
        db,
        now: () => FIXED_NOW,
        extractRecipeFromUrl,
      });

      expect(res).toEqual({ status: 'queued_social', jobId: 'ig1' });
      expect(extractRecipeFromUrl).not.toHaveBeenCalled();
      expect(jobStore.get('u1/ig1').status).toBe('processing');
      expect(queueStore.get('ig1')).toMatchObject({
        uid: 'u1',
        jobId: 'ig1',
        sourceUrl: 'https://www.instagram.com/reel/ABC123/',
        status: 'pending',
        attempt: 1,
      });
    });
  });

  describe('claimNextSocialJob', () => {
    it('returns null when queue is empty', async () => {
      const { db } = makeMockStore();
      const bucket = makeMockBucket();
      await expect(claimNextSocialJob({ db, bucket, now: () => FIXED_NOW })).resolves.toBeNull();
    });

    it('claims oldest pending ticket, sets 4m lease and leaseToken, and returns signed upload URLs', async () => {
      const { db, queueStore } = makeMockStore();
      const bucket = makeMockBucket();

      expect(LEASE_MS).toBe(240 * 1000);

      await enqueueSocialImportJob(
        { uid: 'u1', jobId: 'j1', sourceUrl: 'https://www.instagram.com/reel/XYZ/' },
        { db, now: () => FIXED_NOW },
      );
      expect(queueStore.get('j1').leaseToken).toBeNull();

      const claimed = await claimNextSocialJob({ db, bucket, now: () => FIXED_NOW });
      expect(claimed.leaseToken).toEqual(expect.any(String));
      expect(claimed.leaseToken.length).toBeGreaterThan(10);
      expect(claimed).toEqual({
        jobId: 'j1',
        uid: 'u1',
        sourceUrl: 'https://www.instagram.com/reel/XYZ/',
        attempt: 1,
        leaseToken: claimed.leaseToken,
        paths: {
          cover: `users/u1/import-temp/j1/${claimed.leaseToken}/cover.jpg`,
          video: `users/u1/import-temp/j1/${claimed.leaseToken}/video.mp4`,
        },
        uploadUrls: {
          cover: `https://storage.signed.test/users/u1/import-temp/j1/${claimed.leaseToken}/cover.jpg`,
          video: `https://storage.signed.test/users/u1/import-temp/j1/${claimed.leaseToken}/video.mp4`,
        },
      });
      expect(queueStore.get('j1').status).toBe('claimed');
      expect(queueStore.get('j1').leaseToken).toBe(claimed.leaseToken);
      expect(queueStore.get('j1').leaseExpiresAt.toMillis()).toBe(BASE_MS + LEASE_MS);
    });
  });

  describe('submitSocialImportResult', () => {
    it('creates private to-try draft with promoted cover on caption-complete post without video upload', async () => {
      const coverPath = 'users/u1/import-temp/j1/cover.jpg';
      const { db, jobStore, queueStore, recipeStore } = makeMockStore({
        jobs: {
          'u1/j1': { status: 'processing', sourceUrl: 'https://www.instagram.com/reel/XYZ/' },
        },
        queue: {
          j1: { uid: 'u1', jobId: 'j1', status: 'claimed', attempt: 1 },
        },
      });
      const bucket = makeMockBucket({ [coverPath]: 'fake-jpg-bytes' });
      const sendNotificationToUsers = jest.fn(async () => ({ sent: 1 }));
      const extractRecipeFromCaption = jest.fn(async () => ({
        name: 'פסטה רוזה',
        attribution: '@chef · https://www.instagram.com/reel/XYZ/',
      }));

      const res = await submitSocialImportResult(
        {
          jobId: 'j1',
          uid: 'u1',
          phase: 'caption',
          canonicalUrl: 'https://www.instagram.com/reel/XYZ/',
          poster: '@chef',
          caption: 'Full recipe here...',
          coverPath,
          hasVideo: true,
        },
        { db, bucket, now: () => FIXED_NOW, extractRecipeFromCaption, sendNotificationToUsers },
      );

      expect(res).toEqual({ status: 'done', recipeId: 'draft-1', recipeName: 'פסטה רוזה' });
      expect(jobStore.has('u1/j1')).toBe(false);
      expect(queueStore.has('j1')).toBe(false);
      const savedDraft = recipeStore.get('draft-1');
      expect(savedDraft).toMatchObject({
        name: 'פסטה רוזה',
        attribution: '@chef · https://www.instagram.com/reel/XYZ/',
        authorId: 'u1',
        visibility: 'private',
        stage: 'to-try',
      });
      expect(savedDraft.images).toHaveLength(1);
      expect(savedDraft.images[0].full).toMatch(/^recipes\/draft-1\/images\/img-.*\.jpg$/);
      expect(bucket.saved.has(savedDraft.images[0].full)).toBe(true);
      expect(bucket.deleted).toContain(coverPath);
      expect(sendNotificationToUsers).toHaveBeenCalledWith(
        ['u1'],
        expect.objectContaining({
          url: '/recipe/draft-1',
          data: { type: 'import-job-ready', importJobId: 'j1', recipeId: 'draft-1' },
        }),
      );
    });

    it('requests video upload, extends lease, and returns fresh videoUploadUrl when caption lacks a full recipe', async () => {
      const { db, queueStore } = makeMockStore({
        jobs: {
          'u1/j1': { status: 'processing', sourceUrl: 'https://www.instagram.com/reel/XYZ/' },
        },
        queue: {
          j1: {
            uid: 'u1',
            jobId: 'j1',
            status: 'claimed',
            attempt: 1,
            leaseToken: 'tok-1',
            leaseExpiresAt: FIXED_NOW,
          },
        },
      });
      const extractRecipeFromCaption = jest.fn(async () => null);
      const signUploadUrl = jest.fn(async (p) => `https://fresh.signed.test/${p}`);

      const res = await submitSocialImportResult(
        {
          jobId: 'j1',
          uid: 'u1',
          phase: 'caption',
          leaseToken: 'tok-1',
          caption: 'Watch the reel!',
          hasVideo: true,
        },
        {
          db,
          bucket: makeMockBucket(),
          now: () => makeTs(BASE_MS + 5000),
          extractRecipeFromCaption,
          signUploadUrl,
        },
      );

      expect(res).toEqual({
        status: 'need_video',
        videoUploadUrl: 'https://fresh.signed.test/users/u1/import-temp/j1/tok-1/video.mp4',
      });
      expect(queueStore.get('j1').status).toBe('claimed');
      expect(queueStore.get('j1').leaseExpiresAt.toMillis()).toBe(BASE_MS + 5000 + LEASE_MS);
    });

    it('restores claimed lease and returns fresh videoUploadUrl when caption extraction throws and hasVideo is true', async () => {
      const { db, queueStore } = makeMockStore({
        jobs: {
          'u1/j1': { status: 'processing', sourceUrl: 'https://www.instagram.com/reel/XYZ/' },
        },
        queue: {
          j1: {
            uid: 'u1',
            jobId: 'j1',
            status: 'claimed',
            attempt: 1,
            leaseToken: 'tok-1',
            leaseExpiresAt: FIXED_NOW,
          },
        },
      });
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      const extractRecipeFromCaption = jest.fn(async () => {
        throw new Error('Could not extract recipe - Gemini stopped early (MAX_TOKENS)');
      });
      const signUploadUrl = jest.fn(async (p) => `https://fresh-err.signed.test/${p}`);

      try {
        const res = await submitSocialImportResult(
          {
            jobId: 'j1',
            uid: 'u1',
            phase: 'caption',
            leaseToken: 'tok-1',
            caption: 'Long caption...',
            hasVideo: true,
          },
          {
            db,
            bucket: makeMockBucket(),
            now: () => makeTs(BASE_MS + 10_000),
            extractRecipeFromCaption,
            signUploadUrl,
          },
        );

        expect(res).toEqual({
          status: 'need_video',
          videoUploadUrl: 'https://fresh-err.signed.test/users/u1/import-temp/j1/tok-1/video.mp4',
        });
        expect(queueStore.get('j1').status).toBe('claimed');
        expect(queueStore.get('j1').leaseExpiresAt.toMillis()).toBe(BASE_MS + 10_000 + LEASE_MS);
      } finally {
        errSpy.mockRestore();
      }
    });

    it('processes uploaded MP4, promotes cover into private draft, and deletes temporary MP4 and cover', async () => {
      const videoPath = 'users/u1/import-temp/j1/video.mp4';
      const coverPath = 'users/u1/import-temp/j1/cover.jpg';
      const { db, jobStore, queueStore, recipeStore } = makeMockStore({
        jobs: {
          'u1/j1': { status: 'processing', sourceUrl: 'https://www.tiktok.com/@c/video/1' },
        },
        queue: {
          j1: { uid: 'u1', jobId: 'j1', status: 'claimed', attempt: 1 },
        },
      });
      const bucket = makeMockBucket({
        [videoPath]: 'fake-mp4-bytes',
        [coverPath]: 'fake-jpg-bytes',
      });
      const extractRecipeFromUploadedVideo = jest.fn(async () => ({
        name: 'עוגיות שוקולד ציפס',
        attribution: '@c · https://www.tiktok.com/@c/video/1',
      }));
      const sendNotificationToUsers = jest.fn(async () => ({ sent: 1 }));

      const res = await submitSocialImportResult(
        {
          jobId: 'j1',
          uid: 'u1',
          phase: 'video',
          canonicalUrl: 'https://www.tiktok.com/@c/video/1',
          poster: '@c',
          coverPath,
          videoPath,
          videoMimeType: 'video/mp4',
        },
        {
          db,
          bucket,
          now: () => FIXED_NOW,
          extractRecipeFromUploadedVideo,
          sendNotificationToUsers,
        },
      );

      expect(res).toEqual({
        status: 'done',
        recipeId: 'draft-1',
        recipeName: 'עוגיות שוקולד ציפס',
      });
      expect(jobStore.has('u1/j1')).toBe(false);
      expect(queueStore.has('j1')).toBe(false);
      const savedDraft = recipeStore.get('draft-1');
      expect(savedDraft).toMatchObject({
        name: 'עוגיות שוקולד ציפס',
        authorId: 'u1',
        visibility: 'private',
        stage: 'to-try',
      });
      expect(savedDraft.images).toHaveLength(1);
      expect(bucket.deleted).toEqual(expect.arrayContaining([coverPath, videoPath]));
    });

    it('maps login_required worker error to unsupported_site and cleans up temp files', async () => {
      const coverPath = 'users/u1/import-temp/j1/cover.jpg';
      const { db, jobStore, queueStore } = makeMockStore({
        jobs: {
          'u1/j1': { status: 'processing', sourceUrl: 'https://www.instagram.com/reel/PRIV/' },
        },
        queue: {
          j1: { uid: 'u1', jobId: 'j1', status: 'claimed', attempt: 1 },
        },
      });
      const bucket = makeMockBucket();
      const sendNotificationToUsers = jest.fn(async () => ({ sent: 1 }));
      const logFailedUrlExtraction = jest.fn(async () => {});

      const res = await submitSocialImportResult(
        {
          jobId: 'j1',
          uid: 'u1',
          phase: 'error',
          errorReason: 'login_required',
          errorDetail: 'empty media response',
          coverPath,
        },
        { db, bucket, now: () => FIXED_NOW, sendNotificationToUsers, logFailedUrlExtraction },
      );

      expect(res).toEqual({
        status: 'failed',
        errorCode: 'unsupported_site',
        errorMessage: ERROR_MESSAGES.unsupported_site,
      });
      expect(jobStore.get('u1/j1').status).toBe('failed');
      expect(bucket.deleted).toEqual([coverPath]);
      expect(queueStore.has('j1')).toBe(false);
      expect(logFailedUrlExtraction).toHaveBeenCalledTimes(1);
    });

    it('cancels and cleans up temp files if user deleted the job mid-flight', async () => {
      const coverPath = 'users/u1/import-temp/j1/cover.jpg';
      const videoPath = 'users/u1/import-temp/j1/video.mp4';
      const { db, queueStore } = makeMockStore({
        jobs: {},
        queue: { j1: { uid: 'u1', jobId: 'j1', status: 'claimed', attempt: 1 } },
      });
      const bucket = makeMockBucket();

      const res = await submitSocialImportResult(
        { jobId: 'j1', uid: 'u1', phase: 'video', coverPath, videoPath },
        { db, bucket, now: () => FIXED_NOW },
      );

      expect(res).toEqual({ status: 'cancelled' });
      expect(bucket.deleted).toEqual([coverPath, videoPath]);
      expect(queueStore.has('j1')).toBe(false);
    });

    it('rejects mismatched leaseToken on submit start without deleting queue doc or active attempt temp files', async () => {
      const attempt1Cover = 'users/u1/import-temp/j1/tok-attempt-1/cover.jpg';
      const attempt2Cover = 'users/u1/import-temp/j1/tok-attempt-2/cover.jpg';
      const attempt2Video = 'users/u1/import-temp/j1/tok-attempt-2/video.mp4';
      const { db, jobStore, queueStore, recipeStore } = makeMockStore({
        jobs: {
          'u1/j1': { status: 'processing', sourceUrl: 'https://www.instagram.com/reel/XYZ/' },
        },
        queue: {
          j1: {
            uid: 'u1',
            jobId: 'j1',
            status: 'claimed',
            attempt: 2,
            leaseToken: 'tok-attempt-2',
            leaseExpiresAt: makeTs(BASE_MS + LEASE_MS),
          },
        },
      });
      const bucket = makeMockBucket({
        [attempt1Cover]: 'stale-jpg',
        [attempt2Cover]: 'active-jpg',
        [attempt2Video]: 'active-mp4',
      });
      const extractRecipeFromCaption = jest.fn();
      const sendNotificationToUsers = jest.fn();

      const res = await submitSocialImportResult(
        {
          jobId: 'j1',
          uid: 'u1',
          phase: 'caption',
          leaseToken: 'tok-attempt-1',
          caption: 'Full recipe...',
          coverPath: attempt1Cover,
        },
        { db, bucket, now: () => FIXED_NOW, extractRecipeFromCaption, sendNotificationToUsers },
      );

      expect(res).toEqual({ status: 'stale' });
      expect(extractRecipeFromCaption).not.toHaveBeenCalled();
      expect(sendNotificationToUsers).not.toHaveBeenCalled();
      expect(recipeStore.size).toBe(0);
      expect(jobStore.get('u1/j1').status).toBe('processing');
      expect(queueStore.get('j1').leaseToken).toBe('tok-attempt-2');
      expect(bucket.deleted).toEqual([attempt1Cover]);
      expect(bucket.deleted).not.toContain(attempt2Cover);
      expect(bucket.deleted).not.toContain(attempt2Video);
    });

    it('supports backward-compatible omitted leaseToken only when queue doc is claimed, and rejects when pending', async () => {
      const { db, queueStore } = makeMockStore({
        jobs: {
          'u1/j1': { status: 'processing', sourceUrl: 'https://www.instagram.com/reel/XYZ/' },
        },
        queue: {
          j1: { uid: 'u1', jobId: 'j1', status: 'pending', attempt: 2, leaseToken: null },
        },
      });
      const extractRecipeFromCaption = jest.fn();

      const res = await submitSocialImportResult(
        {
          jobId: 'j1',
          uid: 'u1',
          phase: 'caption',
          caption: 'Full recipe...',
        },
        { db, bucket: makeMockBucket(), now: () => FIXED_NOW, extractRecipeFromCaption },
      );

      expect(res).toEqual({ status: 'stale' });
      expect(extractRecipeFromCaption).not.toHaveBeenCalled();
      expect(queueStore.get('j1').status).toBe('pending');
    });

    it('refreshes lease on submit start and aborts without ghost draft or wiping attempt 2 files if lease is lost during Gemini execution', async () => {
      const attempt1Cover = 'users/u1/import-temp/j1/tok-1/cover.jpg';
      const attempt1Video = 'users/u1/import-temp/j1/tok-1/video.mp4';
      const attempt2Cover = 'users/u1/import-temp/j1/tok-2/cover.jpg';
      const attempt2Video = 'users/u1/import-temp/j1/tok-2/video.mp4';
      const { db, jobStore, queueStore, recipeStore } = makeMockStore({
        jobs: {
          'u1/j1': { status: 'processing', sourceUrl: 'https://www.instagram.com/reel/XYZ/' },
        },
        queue: {
          j1: {
            uid: 'u1',
            jobId: 'j1',
            status: 'claimed',
            attempt: 1,
            leaseToken: 'tok-1',
            leaseExpiresAt: makeTs(BASE_MS + 1000),
          },
        },
      });
      const bucket = makeMockBucket({
        [attempt1Cover]: 'stale-jpg',
        [attempt1Video]: 'stale-mp4',
        [attempt2Cover]: 'active-jpg',
        [attempt2Video]: 'active-mp4',
      });
      const sendNotificationToUsers = jest.fn();

      let leaseDuringGemini = null;
      const extractRecipeFromUploadedVideo = jest.fn(async () => {
        // Verify lease was refreshed on submit start before Gemini ran
        leaseDuringGemini = queueStore.get('j1').leaseExpiresAt.toMillis();
        // Simulate retry attempt 2 taking over while Gemini was running
        queueStore.set('j1', {
          uid: 'u1',
          jobId: 'j1',
          status: 'claimed',
          attempt: 2,
          leaseToken: 'tok-2',
          leaseExpiresAt: makeTs(BASE_MS + 2 * LEASE_MS),
        });
        return { name: 'טיוטת רפאים' };
      });

      const res = await submitSocialImportResult(
        {
          jobId: 'j1',
          uid: 'u1',
          phase: 'video',
          leaseToken: 'tok-1',
          coverPath: attempt1Cover,
          videoPath: attempt1Video,
        },
        {
          db,
          bucket,
          now: () => FIXED_NOW,
          extractRecipeFromUploadedVideo,
          sendNotificationToUsers,
        },
      );

      expect(leaseDuringGemini).toBe(BASE_MS + LEASE_MS);
      expect(res).toEqual({ status: 'stale' });
      expect(recipeStore.size).toBe(0);
      expect(jobStore.get('u1/j1').status).toBe('processing');
      expect(queueStore.get('j1').leaseToken).toBe('tok-2');
      expect(sendNotificationToUsers).not.toHaveBeenCalled();
      expect(bucket.deleted).toEqual(expect.arrayContaining([attempt1Cover, attempt1Video]));
      expect(bucket.deleted).not.toContain(attempt2Cover);
      expect(bucket.deleted).not.toContain(attempt2Video);
    });

    it('does not fail job, delete queue doc, or touch attempt 2 files when lease is lost during video error path', async () => {
      const attempt1Cover = 'users/u1/import-temp/j1/tok-1/cover.jpg';
      const attempt1Video = 'users/u1/import-temp/j1/tok-1/video.mp4';
      const attempt2Cover = 'users/u1/import-temp/j1/tok-2/cover.jpg';
      const attempt2Video = 'users/u1/import-temp/j1/tok-2/video.mp4';
      const { db, jobStore, queueStore } = makeMockStore({
        jobs: {
          'u1/j1': { status: 'processing', sourceUrl: 'https://www.instagram.com/reel/XYZ/' },
        },
        queue: {
          j1: {
            uid: 'u1',
            jobId: 'j1',
            status: 'claimed',
            attempt: 1,
            leaseToken: 'tok-1',
            leaseExpiresAt: makeTs(BASE_MS + 1000),
          },
        },
      });
      const bucket = makeMockBucket({
        [attempt1Video]: 'stale-mp4',
        [attempt1Cover]: 'stale-jpg',
        [attempt2Video]: 'active-mp4',
        [attempt2Cover]: 'active-jpg',
      });
      const sendNotificationToUsers = jest.fn();
      const logFailedUrlExtraction = jest.fn();
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      const extractRecipeFromUploadedVideo = jest.fn(async () => {
        queueStore.set('j1', {
          uid: 'u1',
          jobId: 'j1',
          status: 'claimed',
          attempt: 2,
          leaseToken: 'tok-2',
          leaseExpiresAt: makeTs(BASE_MS + 2 * LEASE_MS),
        });
        throw new Error('Could not extract recipe - Gemini stopped early (MAX_TOKENS)');
      });

      try {
        const res = await submitSocialImportResult(
          {
            jobId: 'j1',
            uid: 'u1',
            phase: 'video',
            leaseToken: 'tok-1',
            coverPath: attempt1Cover,
            videoPath: attempt1Video,
          },
          {
            db,
            bucket,
            now: () => FIXED_NOW,
            extractRecipeFromUploadedVideo,
            sendNotificationToUsers,
            logFailedUrlExtraction,
          },
        );

        expect(res).toEqual({ status: 'stale' });
        expect(jobStore.get('u1/j1').status).toBe('processing');
        expect(queueStore.get('j1').leaseToken).toBe('tok-2');
        expect(sendNotificationToUsers).not.toHaveBeenCalled();
        expect(logFailedUrlExtraction).not.toHaveBeenCalled();
        expect(bucket.deleted).toEqual(expect.arrayContaining([attempt1Cover, attempt1Video]));
        expect(bucket.deleted).not.toContain(attempt2Cover);
        expect(bucket.deleted).not.toContain(attempt2Video);
      } finally {
        errSpy.mockRestore();
      }
    });

    it('returns stale instead of need_video if ownership was lost while caption ran', async () => {
      const coverPath = 'users/u1/import-temp/j1/cover.jpg';
      const { db, queueStore } = makeMockStore({
        jobs: {
          'u1/j1': { status: 'processing', sourceUrl: 'https://www.instagram.com/reel/XYZ/' },
        },
        queue: {
          j1: {
            uid: 'u1',
            jobId: 'j1',
            status: 'claimed',
            attempt: 1,
            leaseToken: 'tok-1',
            leaseExpiresAt: FIXED_NOW,
          },
        },
      });
      const bucket = makeMockBucket({ [coverPath]: 'fake-jpg' });
      const extractRecipeFromCaption = jest.fn(async () => {
        queueStore.set('j1', {
          uid: 'u1',
          jobId: 'j1',
          status: 'pending',
          attempt: 2,
          leaseToken: null,
        });
        return null;
      });

      const res = await submitSocialImportResult(
        {
          jobId: 'j1',
          uid: 'u1',
          phase: 'caption',
          leaseToken: 'tok-1',
          coverPath,
          hasVideo: true,
        },
        { db, bucket, now: () => FIXED_NOW, extractRecipeFromCaption },
      );

      expect(res).toEqual({ status: 'stale' });
      expect(queueStore.get('j1').status).toBe('pending');
      expect(bucket.deleted).toEqual([coverPath]);
    });

    it('does not delete queue doc owned by a different leaseToken even when job is not processing', async () => {
      const { db, queueStore } = makeMockStore({
        jobs: { 'u1/j1': { status: 'failed' } },
        queue: {
          j1: { uid: 'u1', jobId: 'j1', status: 'claimed', attempt: 2, leaseToken: 'tok-other' },
        },
      });

      const res = await submitSocialImportResult(
        { jobId: 'j1', uid: 'u1', phase: 'caption', leaseToken: 'tok-old' },
        { db, bucket: makeMockBucket(), now: () => FIXED_NOW },
      );

      expect(res).toEqual({ status: 'cancelled' });
      expect(queueStore.has('j1')).toBe(true);
      expect(queueStore.get('j1').leaseToken).toBe('tok-other');
    });
  });

  describe('sweepSocialImportQueue', () => {
    it('fails unclaimed jobs older than 3m with worker_offline, requeues 1st expired lease, and fails 2nd', async () => {
      const oldCreated = makeTs(BASE_MS - OFFLINE_TIMEOUT_MS - 1000);
      const expiredLease = makeTs(BASE_MS - 5000);

      const { db, jobStore, queueStore } = makeMockStore({
        jobs: {
          'u1/offline1': { status: 'processing' },
          'u1/crash1': { status: 'processing' },
          'u1/crash2': { status: 'processing' },
        },
        queue: {
          offline1: {
            uid: 'u1',
            jobId: 'offline1',
            status: 'pending',
            attempt: 1,
            createdAt: oldCreated,
          },
          crash1: {
            uid: 'u1',
            jobId: 'crash1',
            status: 'claimed',
            attempt: 1,
            leaseExpiresAt: expiredLease,
          },
          crash2: {
            uid: 'u1',
            jobId: 'crash2',
            status: 'claimed',
            attempt: 2,
            leaseToken: 'tok-crash2',
            leaseExpiresAt: expiredLease,
          },
        },
      });
      const bucket = makeMockBucket();
      const sendNotificationToUsers = jest.fn(async () => ({ sent: 1 }));

      const summary = await sweepSocialImportQueue({
        db,
        bucket,
        now: () => FIXED_NOW,
        sendNotificationToUsers,
      });

      expect(summary).toEqual({ timedOutOffline: 1, requeued: 1, failedLease: 1 });
      expect(jobStore.get('u1/offline1')).toMatchObject({
        status: 'failed',
        errorCode: 'worker_offline',
      });
      expect(queueStore.has('offline1')).toBe(false);

      expect(queueStore.get('crash1')).toMatchObject({
        status: 'pending',
        attempt: 2,
        createdAt: FIXED_NOW,
        leaseExpiresAt: null,
        leaseToken: null,
      });

      expect(jobStore.get('u1/crash2')).toMatchObject({
        status: 'failed',
        errorCode: 'fetch_failed',
      });
      expect(queueStore.has('crash2')).toBe(false);
      expect(bucket.deleted).toEqual(
        expect.arrayContaining([
          'users/u1/import-temp/crash2/tok-crash2/cover.jpg',
          'users/u1/import-temp/crash2/tok-crash2/video.mp4',
        ]),
      );
      expect(sendNotificationToUsers).toHaveBeenCalledTimes(2);
    });

    it('gives requeued jobs a fresh 180s unclaimed window so next sweep does not kill them as worker_offline', async () => {
      const veryOldCreated = makeTs(BASE_MS - OFFLINE_TIMEOUT_MS - 60_000);
      const expiredLease = makeTs(BASE_MS - 5000);
      const { db, jobStore, queueStore } = makeMockStore({
        jobs: { 'u1/retry1': { status: 'processing' } },
        queue: {
          retry1: {
            uid: 'u1',
            jobId: 'retry1',
            status: 'claimed',
            attempt: 1,
            createdAt: veryOldCreated,
            leaseExpiresAt: expiredLease,
            leaseToken: 'tok-1',
          },
        },
      });
      const bucket = makeMockBucket();
      const sendNotificationToUsers = jest.fn(async () => ({ sent: 1 }));

      const firstSweep = await sweepSocialImportQueue({
        db,
        bucket,
        now: () => FIXED_NOW,
        sendNotificationToUsers,
      });
      expect(firstSweep).toEqual({ timedOutOffline: 0, requeued: 1, failedLease: 0 });
      expect(queueStore.get('retry1').createdAt.toMillis()).toBe(BASE_MS);
      expect(queueStore.get('retry1').leaseToken).toBeNull();

      // 60s later (< OFFLINE_TIMEOUT_MS of 180s): must NOT be killed as worker_offline
      const secondSweep = await sweepSocialImportQueue({
        db,
        bucket,
        now: () => makeTs(BASE_MS + 60_000),
        sendNotificationToUsers,
      });
      expect(secondSweep).toEqual({ timedOutOffline: 0, requeued: 0, failedLease: 0 });
      expect(jobStore.get('u1/retry1').status).toBe('processing');
      expect(queueStore.get('retry1').status).toBe('pending');
      expect(sendNotificationToUsers).not.toHaveBeenCalled();
    });

    it('transactionally skips expired-lease requeue if worker concurrently refreshed its lease', async () => {
      const expiredLease = makeTs(BASE_MS - 5000);
      const { db, queueStore } = makeMockStore({
        jobs: { 'u1/raced': { status: 'processing' } },
        queue: {
          raced: {
            uid: 'u1',
            jobId: 'raced',
            status: 'claimed',
            attempt: 1,
            leaseExpiresAt: expiredLease,
            leaseToken: 'tok-1',
          },
        },
      });
      const origRunTx = db.runTransaction.bind(db);
      db.runTransaction = async (fn) => {
        // Simulate worker refreshing its lease between query snapshot and transaction read
        const cur = queueStore.get('raced');
        queueStore.set('raced', { ...cur, leaseExpiresAt: makeTs(BASE_MS + LEASE_MS) });
        return origRunTx(fn);
      };

      const summary = await sweepSocialImportQueue({
        db,
        bucket: makeMockBucket(),
        now: () => FIXED_NOW,
        sendNotificationToUsers: jest.fn(),
      });

      expect(summary).toEqual({ timedOutOffline: 0, requeued: 0, failedLease: 0 });
      expect(queueStore.get('raced')).toMatchObject({
        status: 'claimed',
        attempt: 1,
        leaseToken: 'tok-1',
      });
    });
  });
});
