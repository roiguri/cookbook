/**
 * Outbound pull-worker queue and HTTP bridge for Instagram/TikTok AI recipe imports.
 *
 * Cloud Functions (GCP datacenter IPs) cannot directly fetch Instagram/TikTok.
 * Instead, `processImportJob` enqueues a ticket in `social_import_queue/{jobId}`,
 * and the homelab worker (`workers/social-import/`) polls `socialImportPoll` and
 * submits extracted metadata/media to `socialImportSubmit` using `SOCIAL_WORKER_TOKEN`.
 */
const crypto = require('node:crypto');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { sendNotificationToUsers } = require('./notifications');
const { ERROR_MESSAGES, cleanupTempImages, isOwnedTempPath } = require('./import-jobs');

const SOCIAL_QUEUE_COLLECTION = 'social_import_queue';
const LEASE_MS = 120 * 1000;
const OFFLINE_TIMEOUT_MS = 180 * 1000;
const MAX_ATTEMPTS = 2;
const SIGNED_URL_TTL_MS = 5 * 60 * 1000;

let cachedGeminiService = null;
function getGeminiService() {
  if (!cachedGeminiService) {
    cachedGeminiService = require('./utils/gemini-service');
  }
  return cachedGeminiService;
}

/**
 * Constant-time Bearer token check for worker HTTP endpoints.
 *
 * @param {import('express').Request} req
 * @param {string} expectedToken
 * @returns {boolean}
 */
function verifyWorkerToken(req, expectedToken) {
  if (typeof expectedToken !== 'string' || !expectedToken.trim()) return false;
  const header = req?.headers?.authorization || req?.headers?.Authorization || '';
  if (typeof header !== 'string') return false;
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;

  const providedBuf = Buffer.from(match[1].trim(), 'utf8');
  const expectedBuf = Buffer.from(expectedToken.trim(), 'utf8');
  if (providedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

/**
 * Enqueues an Instagram/TikTok import job for the outbound pull worker.
 */
async function enqueueSocialImportJob({ uid, jobId, sourceUrl }, deps = {}) {
  const db = deps.db || getFirestore();
  const nowFn = deps.now || (() => Timestamp.now());
  const now = nowFn();

  await db.collection(SOCIAL_QUEUE_COLLECTION).doc(jobId).set({
    uid,
    jobId,
    sourceUrl,
    status: 'pending',
    attempt: 1,
    createdAt: now,
    updatedAt: now,
    claimedAt: null,
    leaseExpiresAt: null,
  });

  return { status: 'queued_social', jobId };
}

/**
 * Atomically claims the oldest pending social import ticket and generates
 * short-lived signed upload URLs for the cover thumbnail and optional MP4.
 */
async function claimNextSocialJob(deps = {}) {
  const db = deps.db || getFirestore();
  const bucket = deps.bucket || getStorage().bucket();
  const nowFn = deps.now || (() => Timestamp.now());

  const snapshot = await db
    .collection(SOCIAL_QUEUE_COLLECTION)
    .where('status', '==', 'pending')
    .orderBy('createdAt', 'asc')
    .limit(5)
    .get();

  if (snapshot.empty) return null;

  let claimed = null;
  for (const docSnap of snapshot.docs) {
    const result = await db.runTransaction(async (tx) => {
      const fresh = await tx.get(docSnap.ref);
      if (!fresh.exists) return null;
      const data = fresh.data() || {};
      if (data.status !== 'pending') return null;

      const now = nowFn();
      const nowMs = typeof now.toMillis === 'function' ? now.toMillis() : Date.now();
      const leaseExpiresAt = Timestamp.fromMillis(nowMs + LEASE_MS);

      tx.update(docSnap.ref, {
        status: 'claimed',
        claimedAt: now,
        updatedAt: now,
        leaseExpiresAt,
      });

      return { ...data, leaseExpiresAt };
    });

    if (result) {
      claimed = result;
      break;
    }
  }

  if (!claimed) return null;

  const { uid, jobId, sourceUrl, attempt = 1 } = claimed;
  const coverPath = `users/${uid}/import-temp/${jobId}/cover.jpg`;
  const videoPath = `users/${uid}/import-temp/${jobId}/video.mp4`;
  const now = nowFn();
  const nowMs = typeof now.toMillis === 'function' ? now.toMillis() : Date.now();
  const expires = nowMs + SIGNED_URL_TTL_MS;

  const signUpload =
    deps.signUploadUrl ||
    (async (filePath) => {
      if (process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
        const encoded = encodeURIComponent(filePath);
        return `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}/v0/b/${bucket.name}/o?uploadType=media&name=${encoded}`;
      }
      const [url] = await bucket.file(filePath).getSignedUrl({
        version: 'v4',
        action: 'write',
        expires,
      });
      return url;
    });

  const [coverUploadUrl, videoUploadUrl] = await Promise.all([
    signUpload(coverPath),
    signUpload(videoPath),
  ]);

  return {
    jobId,
    uid,
    sourceUrl,
    attempt,
    paths: {
      cover: coverPath,
      video: videoPath,
    },
    uploadUrls: {
      cover: coverUploadUrl,
      video: videoUploadUrl,
    },
  };
}

function mapWorkerErrorReason(errorReason) {
  const reason = String(errorReason || '').toLowerCase();
  if (reason === 'login_required' || reason === 'unsupported_site') {
    return {
      errorCode: 'unsupported_site',
      errorMessage: ERROR_MESSAGES.unsupported_site,
    };
  }
  if (reason === 'no_recipe') {
    return {
      errorCode: 'no_recipe',
      errorMessage: ERROR_MESSAGES.no_recipe,
    };
  }
  return {
    errorCode: 'fetch_failed',
    errorMessage: ERROR_MESSAGES.fetch_failed,
  };
}

async function failImportJob({
  db,
  jobRef,
  queueRef,
  uid,
  jobId,
  errorCode,
  errorMessage,
  nowFn,
  sendPush,
  tempPaths,
  bucket,
}) {
  const failedAt = nowFn();
  await jobRef.update({
    status: 'failed',
    extractedData: null,
    coverImagePath: null,
    errorCode,
    errorMessage,
    updatedAt: failedAt,
    completedAt: failedAt,
  });

  if (queueRef) {
    await queueRef.delete().catch(() => {});
  }

  if (Array.isArray(tempPaths) && tempPaths.length > 0) {
    await cleanupTempImages(uid, jobId, tempPaths, { bucket });
  }

  try {
    await sendPush([uid], {
      title: 'לא הצלחנו לייבא את המתכון',
      body: errorMessage,
      collapseKey: `import-job-${jobId}`,
      url: '/(tabs)/my-recipes',
      category: 'imports',
      data: {
        type: 'import-job-failed',
        importJobId: jobId,
      },
    });
  } catch (pushError) {
    console.error(`[social-import] failure push failed for ${uid}/${jobId}:`, pushError);
  }

  return { status: 'failed', errorCode, errorMessage };
}

async function completeImportJob({
  jobRef,
  queueRef,
  uid,
  jobId,
  extractedData,
  coverImagePath,
  nowFn,
  sendPush,
}) {
  const completedAt = nowFn();
  await jobRef.update({
    status: 'ready',
    extractedData,
    coverImagePath: coverImagePath || null,
    errorCode: null,
    errorMessage: null,
    updatedAt: completedAt,
    completedAt,
  });

  if (queueRef) {
    await queueRef.delete().catch(() => {});
  }

  const recipeName =
    (typeof extractedData?.name === 'string' && extractedData.name.trim()) || 'מתכון מיובא';

  try {
    await sendPush([uid], {
      title: 'המתכון מוכן בספרייה שלך!',
      body: recipeName,
      collapseKey: `import-job-${jobId}`,
      url: `/propose-recipe?importJobId=${encodeURIComponent(jobId)}`,
      category: 'imports',
      data: {
        type: 'import-job-ready',
        importJobId: jobId,
      },
    });
  } catch (pushError) {
    console.error(`[social-import] ready push failed for ${uid}/${jobId}:`, pushError);
  }

  return { status: 'done', recipeName };
}

/**
 * Handles caption, video, or error submissions from the homelab worker.
 */
async function submitSocialImportResult(payload, deps = {}) {
  const db = deps.db || getFirestore();
  const bucket = deps.bucket || getStorage().bucket();
  const nowFn = deps.now || (() => Timestamp.now());
  const sendPush = deps.sendNotificationToUsers || sendNotificationToUsers;
  const logFailedUrl = deps.logFailedUrlExtraction || null;
  const runCaption =
    deps.extractRecipeFromCaption || ((args) => getGeminiService().extractRecipeFromCaption(args));
  const runUploadedVideo =
    deps.extractRecipeFromUploadedVideo ||
    ((args) => getGeminiService().extractRecipeFromUploadedVideo(args));

  const {
    jobId,
    uid,
    phase,
    canonicalUrl = '',
    poster = '',
    caption = '',
    coverPath = null,
    videoPath = null,
    videoMimeType = 'video/mp4',
    hasVideo = false,
    errorReason = '',
    errorDetail = '',
  } = payload || {};

  if (!jobId || !uid || !['caption', 'video', 'error'].includes(phase)) {
    throw new Error('Invalid social import submission payload');
  }

  const validCoverPath = isOwnedTempPath(uid, jobId, coverPath) ? coverPath : null;
  const validVideoPath = isOwnedTempPath(uid, jobId, videoPath) ? videoPath : null;

  const jobRef = db.collection('users').doc(uid).collection('import_jobs').doc(jobId);
  const queueRef = db.collection(SOCIAL_QUEUE_COLLECTION).doc(jobId);

  const jobSnap = await jobRef.get();
  if (!jobSnap.exists || jobSnap.data()?.status !== 'processing') {
    const toDelete = [validCoverPath, validVideoPath].filter(Boolean);
    if (toDelete.length > 0) {
      await cleanupTempImages(uid, jobId, toDelete, { bucket });
    }
    await queueRef.delete().catch(() => {});
    return { status: 'cancelled' };
  }

  const jobData = jobSnap.data() || {};
  const effectiveUrl =
    (typeof canonicalUrl === 'string' && canonicalUrl.trim()) || jobData.sourceUrl || '';

  if (phase === 'error') {
    const { errorCode, errorMessage } = mapWorkerErrorReason(errorReason);
    if (effectiveUrl && typeof logFailedUrl === 'function') {
      await logFailedUrl(
        effectiveUrl,
        new Error(errorDetail || errorReason || 'social worker error'),
        uid,
        'social',
      );
    }
    return failImportJob({
      db,
      jobRef,
      queueRef,
      uid,
      jobId,
      errorCode,
      errorMessage,
      nowFn,
      sendPush,
      tempPaths: [validCoverPath, validVideoPath].filter(Boolean),
      bucket,
    });
  }

  if (phase === 'caption') {
    try {
      const extracted = await runCaption({
        caption,
        poster,
        url: effectiveUrl,
      });

      if (extracted) {
        if (validVideoPath) {
          await cleanupTempImages(uid, jobId, [validVideoPath], { bucket });
        }
        return completeImportJob({
          jobRef,
          queueRef,
          uid,
          jobId,
          extractedData: extracted,
          coverImagePath: validCoverPath,
          nowFn,
          sendPush,
        });
      }

      if (hasVideo) {
        const now = nowFn();
        const nowMs = typeof now.toMillis === 'function' ? now.toMillis() : Date.now();
        await queueRef
          .update({
            updatedAt: now,
            leaseExpiresAt: Timestamp.fromMillis(nowMs + LEASE_MS),
          })
          .catch(() => {});
        return { status: 'need_video' };
      }

      return failImportJob({
        db,
        jobRef,
        queueRef,
        uid,
        jobId,
        errorCode: 'no_recipe',
        errorMessage: ERROR_MESSAGES.no_recipe,
        nowFn,
        sendPush,
        tempPaths: [validCoverPath].filter(Boolean),
        bucket,
      });
    } catch (error) {
      console.error(`[social-import] caption extraction failed for ${uid}/${jobId}:`, error);
      if (hasVideo) {
        const now = nowFn();
        const nowMs = typeof now.toMillis === 'function' ? now.toMillis() : Date.now();
        await queueRef
          .update({
            updatedAt: now,
            leaseExpiresAt: Timestamp.fromMillis(nowMs + LEASE_MS),
          })
          .catch(() => {});
        return { status: 'need_video' };
      }
      if (effectiveUrl && typeof logFailedUrl === 'function') {
        await logFailedUrl(effectiveUrl, error, uid, 'social');
      }
      return failImportJob({
        db,
        jobRef,
        queueRef,
        uid,
        jobId,
        errorCode: 'fetch_failed',
        errorMessage: ERROR_MESSAGES.fetch_failed,
        nowFn,
        sendPush,
        tempPaths: [validCoverPath].filter(Boolean),
        bucket,
      });
    }
  }

  // phase === 'video'
  if (!validVideoPath) {
    return failImportJob({
      db,
      jobRef,
      queueRef,
      uid,
      jobId,
      errorCode: 'fetch_failed',
      errorMessage: ERROR_MESSAGES.fetch_failed,
      nowFn,
      sendPush,
      tempPaths: [validCoverPath].filter(Boolean),
      bucket,
    });
  }

  try {
    const [buffer] = await bucket.file(validVideoPath).download();
    const extracted = await runUploadedVideo({
      buffer,
      mimeType: videoMimeType || 'video/mp4',
      caption,
      poster,
      url: effectiveUrl,
    });

    return await completeImportJob({
      jobRef,
      queueRef,
      uid,
      jobId,
      extractedData: extracted,
      coverImagePath: validCoverPath,
      nowFn,
      sendPush,
    });
  } catch (error) {
    console.error(`[social-import] video extraction failed for ${uid}/${jobId}:`, error);
    const msg = String(error?.message || '').toLowerCase();
    const isNoRecipe =
      msg.includes('valid recipe data') ||
      msg.includes('recognizable recipe') ||
      msg.includes('no recipe');
    const errorCode = isNoRecipe ? 'no_recipe' : 'fetch_failed';
    const errorMessage = ERROR_MESSAGES[errorCode];

    if (effectiveUrl && typeof logFailedUrl === 'function') {
      await logFailedUrl(effectiveUrl, error, uid, 'social');
    }

    return failImportJob({
      db,
      jobRef,
      queueRef,
      uid,
      jobId,
      errorCode,
      errorMessage,
      nowFn,
      sendPush,
      tempPaths: [validCoverPath].filter(Boolean),
      bucket,
    });
  } finally {
    await cleanupTempImages(uid, jobId, [validVideoPath], { bucket });
  }
}

/**
 * Scheduled sweep that handles offline homelab timeouts (unclaimed > 3m) and
 * crashed worker leases (expired lease -> requeue once, then fail).
 */
async function sweepSocialImportQueue(deps = {}) {
  const db = deps.db || getFirestore();
  const bucket = deps.bucket || getStorage().bucket();
  const nowFn = deps.now || (() => Timestamp.now());
  const sendPush = deps.sendNotificationToUsers || sendNotificationToUsers;

  const now = nowFn();
  const nowMs = typeof now.toMillis === 'function' ? now.toMillis() : Date.now();
  const offlineCutoff = Timestamp.fromMillis(nowMs - OFFLINE_TIMEOUT_MS);

  const summary = { timedOutOffline: 0, requeued: 0, failedLease: 0 };

  // 1. Unclaimed jobs older than OFFLINE_TIMEOUT_MS -> worker_offline
  const stalePending = await db
    .collection(SOCIAL_QUEUE_COLLECTION)
    .where('status', '==', 'pending')
    .where('createdAt', '<=', offlineCutoff)
    .limit(20)
    .get();

  for (const docSnap of stalePending.docs) {
    const data = docSnap.data() || {};
    const { uid, jobId } = data;
    if (!uid || !jobId) {
      await docSnap.ref.delete().catch(() => {});
      continue;
    }
    const jobRef = db.collection('users').doc(uid).collection('import_jobs').doc(jobId);
    const jobSnap = await jobRef.get();
    if (jobSnap.exists && jobSnap.data()?.status === 'processing') {
      await failImportJob({
        db,
        jobRef,
        queueRef: docSnap.ref,
        uid,
        jobId,
        errorCode: 'worker_offline',
        errorMessage: ERROR_MESSAGES.worker_offline,
        nowFn,
        sendPush,
        tempPaths: [],
        bucket,
      });
      summary.timedOutOffline += 1;
    } else {
      await docSnap.ref.delete().catch(() => {});
    }
  }

  // 2. Claimed jobs with expired lease -> requeue once, otherwise fail
  const expiredClaimed = await db
    .collection(SOCIAL_QUEUE_COLLECTION)
    .where('status', '==', 'claimed')
    .where('leaseExpiresAt', '<=', now)
    .limit(20)
    .get();

  for (const docSnap of expiredClaimed.docs) {
    const data = docSnap.data() || {};
    const { uid, jobId, attempt = 1 } = data;
    if (!uid || !jobId) {
      await docSnap.ref.delete().catch(() => {});
      continue;
    }

    const jobRef = db.collection('users').doc(uid).collection('import_jobs').doc(jobId);
    const jobSnap = await jobRef.get();
    if (!jobSnap.exists || jobSnap.data()?.status !== 'processing') {
      await docSnap.ref.delete().catch(() => {});
      continue;
    }

    if (attempt < MAX_ATTEMPTS) {
      await docSnap.ref.update({
        status: 'pending',
        attempt: attempt + 1,
        claimedAt: null,
        leaseExpiresAt: null,
        updatedAt: nowFn(),
      });
      summary.requeued += 1;
    } else {
      await failImportJob({
        db,
        jobRef,
        queueRef: docSnap.ref,
        uid,
        jobId,
        errorCode: 'fetch_failed',
        errorMessage: ERROR_MESSAGES.fetch_failed,
        nowFn,
        sendPush,
        tempPaths: [
          `users/${uid}/import-temp/${jobId}/cover.jpg`,
          `users/${uid}/import-temp/${jobId}/video.mp4`,
        ],
        bucket,
      });
      summary.failedLease += 1;
    }
  }

  return summary;
}

module.exports = {
  LEASE_MS,
  MAX_ATTEMPTS,
  OFFLINE_TIMEOUT_MS,
  SOCIAL_QUEUE_COLLECTION,
  claimNextSocialJob,
  enqueueSocialImportJob,
  mapWorkerErrorReason,
  submitSocialImportResult,
  sweepSocialImportQueue,
  verifyWorkerToken,
};
