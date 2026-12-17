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
        update: (ref, patch) => ref.update(patch),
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

    it('claims oldest pending ticket, sets 2m lease, and returns signed upload URLs', async () => {
      const { db, queueStore } = makeMockStore();
      const bucket = makeMockBucket();

      await enqueueSocialImportJob(
        { uid: 'u1', jobId: 'j1', sourceUrl: 'https://www.instagram.com/reel/XYZ/' },
        { db, now: () => FIXED_NOW },
      );

      const claimed = await claimNextSocialJob({ db, bucket, now: () => FIXED_NOW });
      expect(claimed).toEqual({
        jobId: 'j1',
        uid: 'u1',
        sourceUrl: 'https://www.instagram.com/reel/XYZ/',
        attempt: 1,
        paths: {
          cover: 'users/u1/import-temp/j1/cover.jpg',
          video: 'users/u1/import-temp/j1/video.mp4',
        },
        uploadUrls: {
          cover: 'https://storage.signed.test/users/u1/import-temp/j1/cover.jpg',
          video: 'https://storage.signed.test/users/u1/import-temp/j1/video.mp4',
        },
      });
      expect(queueStore.get('j1').status).toBe('claimed');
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

    it('requests video upload and extends lease when caption lacks a full recipe', async () => {
      const { db, queueStore } = makeMockStore({
        jobs: {
          'u1/j1': { status: 'processing', sourceUrl: 'https://www.instagram.com/reel/XYZ/' },
        },
        queue: {
          j1: { uid: 'u1', jobId: 'j1', status: 'claimed', attempt: 1, leaseExpiresAt: FIXED_NOW },
        },
      });
      const extractRecipeFromCaption = jest.fn(async () => null);

      const res = await submitSocialImportResult(
        {
          jobId: 'j1',
          uid: 'u1',
          phase: 'caption',
          caption: 'Watch the reel!',
          hasVideo: true,
        },
        { db, bucket: makeMockBucket(), now: () => FIXED_NOW, extractRecipeFromCaption },
      );

      expect(res).toEqual({ status: 'need_video' });
      expect(queueStore.get('j1').leaseExpiresAt.toMillis()).toBe(BASE_MS + LEASE_MS);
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
        leaseExpiresAt: null,
      });

      expect(jobStore.get('u1/crash2')).toMatchObject({
        status: 'failed',
        errorCode: 'fetch_failed',
      });
      expect(queueStore.has('crash2')).toBe(false);
      expect(sendNotificationToUsers).toHaveBeenCalledTimes(2);
    });
  });
});
