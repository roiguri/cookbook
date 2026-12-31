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
const { saveImportedDraftAndNotify } = require('./import-draft');

const SOCIAL_QUEUE_COLLECTION = 'social_import_queue';
const LEASE_MS = 240 * 1000;
const OFFLINE_TIMEOUT_MS = 180 * 1000;
const MAX_ATTEMPTS = 2;
const SIGNED_URL_TTL_MS = 5 * 60 * 1000;

function toMillis(ts) {
  if (ts == null) return null;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts === 'number') return ts;
  return null;
}

function buildSocialTempPaths(uid, jobId, leaseToken = null) {
  const prefix = leaseToken
    ? `users/${uid}/import-temp/${jobId}/${leaseToken}`
    : `users/${uid}/import-temp/${jobId}`;
  return {
    coverPath: `${prefix}/cover.jpg`,
    videoPath: `${prefix}/video.mp4`,
  };
}

function createUploadSigner({ bucket, nowFn, signUploadUrl }) {
  if (signUploadUrl) return signUploadUrl;
  return async (filePath) => {
    if (process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
      const encoded = encodeURIComponent(filePath);
      return `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}/v0/b/${bucket.name}/o?uploadType=media&name=${encoded}`;
    }
    const now = nowFn();
    const nowMs = toMillis(now) ?? Date.now();
    const [url] = await bucket.file(filePath).getSignedUrl({
      version: 'v4',
      action: 'write',
      expires: nowMs + SIGNED_URL_TTL_MS,
    });
    return url;
  };
}

function hasQueueOwnership(queueSnap, providedLeaseToken) {
  if (!queueSnap.exists) return false;
  const queueData = queueSnap.data() || {};
  if (queueData.status !== 'claimed') return false;
  if (providedLeaseToken !== null) {
    return Boolean(providedLeaseToken) && queueData.leaseToken === providedLeaseToken;
  }
  // Backward-compatible rolling deploy: older workers omit leaseToken,
  // so still require the queue doc to exist and be actively claimed.
  return true;
}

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
    leaseToken: null,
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
      const nowMs = toMillis(now) ?? Date.now();
      const leaseExpiresAt = Timestamp.fromMillis(nowMs + LEASE_MS);
      const leaseToken = crypto.randomUUID();

      tx.update(docSnap.ref, {
        status: 'claimed',
        claimedAt: now,
        updatedAt: now,
        leaseExpiresAt,
        leaseToken,
      });

      return { ...data, leaseExpiresAt, leaseToken };
    });

    if (result) {
      claimed = result;
      break;
    }
  }

  if (!claimed) return null;

  const { uid, jobId, sourceUrl, attempt = 1, leaseToken } = claimed;
  const { coverPath, videoPath } = buildSocialTempPaths(uid, jobId, leaseToken);
  const signUpload = createUploadSigner({
    bucket,
    nowFn,
    signUploadUrl: deps.signUploadUrl,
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
    leaseToken,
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

async function notifyImportFailure({ uid, jobId, errorMessage, sendPush }) {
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
}

function isOwnedByDifferentLease(queueSnap, providedLeaseToken) {
  if (!queueSnap.exists || providedLeaseToken === null) return false;
  const queueData = queueSnap.data() || {};
  return (
    queueData.status === 'claimed' &&
    Boolean(queueData.leaseToken) &&
    queueData.leaseToken !== providedLeaseToken
  );
}

function markJobFailedInTx(tx, jobRef, queueRef, errorCode, errorMessage, failedAt) {
  tx.update(jobRef, {
    status: 'failed',
    extractedData: null,
    coverImagePath: null,
    errorCode,
    errorMessage,
    updatedAt: failedAt,
    completedAt: failedAt,
  });
  if (queueRef) {
    tx.delete(queueRef);
  }
}

async function failImportJob({
  db,
  jobRef,
  queueRef,
  uid,
  jobId,
  errorCode,
  errorMessage,
  providedLeaseToken = null,
  allowCancel = false,
  onJobData = null,
  nowFn,
  sendPush,
  tempPaths,
  bucket,
}) {
  const status = await db.runTransaction(async (tx) => {
    const [freshJob, freshQueue] = await Promise.all([tx.get(jobRef), tx.get(queueRef)]);
    const jobData = freshJob.exists ? freshJob.data() || {} : null;
    if (!jobData || jobData.status !== 'processing') {
      if (
        allowCancel &&
        freshQueue.exists &&
        !isOwnedByDifferentLease(freshQueue, providedLeaseToken)
      ) {
        tx.delete(queueRef);
      }
      return allowCancel ? 'cancelled' : 'stale';
    }
    if (!hasQueueOwnership(freshQueue, providedLeaseToken)) {
      return 'stale';
    }
    if (typeof onJobData === 'function') {
      onJobData(jobData);
    }
    markJobFailedInTx(tx, jobRef, queueRef, errorCode, errorMessage, nowFn());
    return 'failed';
  });

  await cleanupTempImages(uid, jobId, tempPaths, { bucket });

  if (status !== 'failed') {
    return { status };
  }

  await notifyImportFailure({ uid, jobId, errorMessage, sendPush });

  return { status: 'failed', errorCode, errorMessage };
}

async function completeImportJob({
  db,
  bucket,
  jobRef,
  queueRef,
  uid,
  jobId,
  extractedData,
  sourceUrl,
  coverImagePath,
  tempPaths = [],
  providedLeaseToken = null,
  nowFn,
  sendPush,
}) {
  const verifyOwnership = async (tx) => {
    const [txJobSnap, txQueueSnap] = await Promise.all([tx.get(jobRef), tx.get(queueRef)]);
    return (
      txJobSnap.exists &&
      txJobSnap.data()?.status === 'processing' &&
      hasQueueOwnership(txQueueSnap, providedLeaseToken)
    );
  };

  const result = await saveImportedDraftAndNotify({
    db,
    bucket,
    uid,
    jobId,
    jobRef,
    queueRef,
    extractedData,
    sourceUrl,
    coverImagePath,
    nowFn,
    sendPush,
    verifyOwnership,
  });

  if (result.status === 'stale') {
    await cleanupTempImages(
      uid,
      jobId,
      [...new Set([coverImagePath, ...tempPaths].filter(Boolean))],
      { bucket },
    );
    return { status: 'stale' };
  }

  await cleanupTempImages(uid, jobId, tempPaths, { bucket });

  return { status: 'done', recipeId: result.recipeId, recipeName: result.recipeName };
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
  const signUpload = createUploadSigner({
    bucket,
    nowFn,
    signUploadUrl: deps.signUploadUrl,
  });
  const runCaption =
    deps.extractRecipeFromCaption || ((args) => getGeminiService().extractRecipeFromCaption(args));
  const runUploadedVideo =
    deps.extractRecipeFromUploadedVideo ||
    ((args) => getGeminiService().extractRecipeFromUploadedVideo(args));

  const {
    jobId,
    uid,
    phase,
    leaseToken,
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

  const providedLeaseToken =
    leaseToken !== undefined && leaseToken !== null ? String(leaseToken) : null;
  const validCoverPath = isOwnedTempPath(uid, jobId, coverPath) ? coverPath : null;
  const validVideoPath = isOwnedTempPath(uid, jobId, videoPath) ? videoPath : null;

  const jobRef = db.collection('users').doc(uid).collection('import_jobs').doc(jobId);
  const queueRef = db.collection(SOCIAL_QUEUE_COLLECTION).doc(jobId);

  if (phase === 'error') {
    const { errorCode, errorMessage } = mapWorkerErrorReason(errorReason);
    let effectiveUrl = typeof canonicalUrl === 'string' ? canonicalUrl.trim() : '';
    const failRes = await failImportJob({
      db,
      jobRef,
      queueRef,
      uid,
      jobId,
      errorCode,
      errorMessage,
      providedLeaseToken,
      allowCancel: true,
      onJobData: (data) => {
        if (!effectiveUrl && data?.sourceUrl) effectiveUrl = data.sourceUrl;
      },
      nowFn,
      sendPush,
      tempPaths: [validCoverPath, validVideoPath].filter(Boolean),
      bucket,
    });
    if (failRes.status === 'failed' && effectiveUrl && typeof logFailedUrl === 'function') {
      await logFailedUrl(
        effectiveUrl,
        new Error(errorDetail || errorReason || 'social worker error'),
        uid,
        'social',
      );
    }
    return failRes;
  }

  const startCheck = await db.runTransaction(async (tx) => {
    const [jobSnap, queueSnap] = await Promise.all([tx.get(jobRef), tx.get(queueRef)]);
    const jobData = jobSnap.exists ? jobSnap.data() || {} : null;

    if (!jobData || jobData.status !== 'processing') {
      if (queueSnap.exists && !isOwnedByDifferentLease(queueSnap, providedLeaseToken)) {
        tx.delete(queueRef);
      }
      return { state: 'cancelled' };
    }

    if (!hasQueueOwnership(queueSnap, providedLeaseToken)) {
      return { state: 'stale' };
    }

    const now = nowFn();
    const nowMs = toMillis(now) ?? Date.now();
    tx.update(queueRef, {
      updatedAt: now,
      leaseExpiresAt: Timestamp.fromMillis(nowMs + LEASE_MS),
    });
    return { state: 'owned', jobData };
  });

  if (startCheck.state !== 'owned') {
    await cleanupTempImages(uid, jobId, [validCoverPath, validVideoPath].filter(Boolean), {
      bucket,
    });
    return { status: startCheck.state };
  }

  const jobData = startCheck.jobData || {};
  const effectiveUrl =
    (typeof canonicalUrl === 'string' && canonicalUrl.trim()) || jobData.sourceUrl || '';

  async function transitionToNeedVideo() {
    const refreshed = await db.runTransaction(async (tx) => {
      const [freshJob, freshQueue] = await Promise.all([tx.get(jobRef), tx.get(queueRef)]);
      if (
        !freshJob.exists ||
        freshJob.data()?.status !== 'processing' ||
        !hasQueueOwnership(freshQueue, providedLeaseToken)
      ) {
        return { status: 'stale' };
      }
      const now = nowFn();
      const nowMs = toMillis(now) ?? Date.now();
      tx.update(queueRef, {
        status: 'claimed',
        updatedAt: now,
        leaseExpiresAt: Timestamp.fromMillis(nowMs + LEASE_MS),
      });
      return { status: 'need_video', leaseToken: freshQueue.data()?.leaseToken || null };
    });

    if (refreshed.status !== 'need_video') {
      await cleanupTempImages(uid, jobId, [validCoverPath, validVideoPath].filter(Boolean), {
        bucket,
      });
      return refreshed;
    }

    const { videoPath: videoPathForUpload } = buildSocialTempPaths(
      uid,
      jobId,
      refreshed.leaseToken,
    );
    const videoUploadUrl = await signUpload(videoPathForUpload);
    return { status: 'need_video', videoUploadUrl };
  }

  if (phase === 'caption') {
    try {
      const extracted = await runCaption({
        caption,
        poster,
        url: effectiveUrl,
      });

      if (extracted) {
        return completeImportJob({
          db,
          bucket,
          jobRef,
          queueRef,
          uid,
          jobId,
          extractedData: extracted,
          sourceUrl: effectiveUrl,
          coverImagePath: validCoverPath,
          tempPaths: validVideoPath ? [validVideoPath] : [],
          providedLeaseToken,
          nowFn,
          sendPush,
        });
      }

      if (hasVideo) {
        return transitionToNeedVideo();
      }

      return failImportJob({
        db,
        jobRef,
        queueRef,
        uid,
        jobId,
        errorCode: 'no_recipe',
        errorMessage: ERROR_MESSAGES.no_recipe,
        providedLeaseToken,
        nowFn,
        sendPush,
        tempPaths: [validCoverPath].filter(Boolean),
        bucket,
      });
    } catch (error) {
      console.error(`[social-import] caption extraction failed for ${uid}/${jobId}:`, error);
      if (hasVideo) {
        return transitionToNeedVideo();
      }
      const failRes = await failImportJob({
        db,
        jobRef,
        queueRef,
        uid,
        jobId,
        errorCode: 'fetch_failed',
        errorMessage: ERROR_MESSAGES.fetch_failed,
        providedLeaseToken,
        nowFn,
        sendPush,
        tempPaths: [validCoverPath].filter(Boolean),
        bucket,
      });
      if (failRes.status === 'failed' && effectiveUrl && typeof logFailedUrl === 'function') {
        await logFailedUrl(effectiveUrl, error, uid, 'social');
      }
      return failRes;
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
      providedLeaseToken,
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
      db,
      bucket,
      jobRef,
      queueRef,
      uid,
      jobId,
      extractedData: extracted,
      sourceUrl: effectiveUrl,
      coverImagePath: validCoverPath,
      providedLeaseToken,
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

    const failRes = await failImportJob({
      db,
      jobRef,
      queueRef,
      uid,
      jobId,
      errorCode,
      errorMessage,
      providedLeaseToken,
      nowFn,
      sendPush,
      tempPaths: [validCoverPath].filter(Boolean),
      bucket,
    });
    if (failRes.status === 'failed' && effectiveUrl && typeof logFailedUrl === 'function') {
      await logFailedUrl(effectiveUrl, error, uid, 'social');
    }
    return failRes;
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
  const nowMs = toMillis(now) ?? Date.now();
  const offlineCutoffMs = nowMs - OFFLINE_TIMEOUT_MS;
  const offlineCutoff = Timestamp.fromMillis(offlineCutoffMs);

  const summary = { timedOutOffline: 0, requeued: 0, failedLease: 0 };

  // 1. Unclaimed jobs older than OFFLINE_TIMEOUT_MS -> worker_offline
  const stalePending = await db
    .collection(SOCIAL_QUEUE_COLLECTION)
    .where('status', '==', 'pending')
    .where('createdAt', '<=', offlineCutoff)
    .limit(20)
    .get();

  for (const docSnap of stalePending.docs) {
    const outcome = await db.runTransaction(async (tx) => {
      const fresh = await tx.get(docSnap.ref);
      if (!fresh.exists) return { action: 'skipped' };
      const data = fresh.data() || {};
      const createdAtMs = toMillis(data.createdAt);
      if (data.status !== 'pending' || createdAtMs == null || createdAtMs > offlineCutoffMs) {
        return { action: 'skipped' };
      }

      const { uid, jobId } = data;
      if (!uid || !jobId) {
        tx.delete(docSnap.ref);
        return { action: 'deleted_invalid' };
      }

      const jobRef = db.collection('users').doc(uid).collection('import_jobs').doc(jobId);
      const jobSnap = await tx.get(jobRef);
      if (jobSnap.exists && jobSnap.data()?.status === 'processing') {
        markJobFailedInTx(
          tx,
          jobRef,
          docSnap.ref,
          'worker_offline',
          ERROR_MESSAGES.worker_offline,
          nowFn(),
        );
        return { action: 'timed_out_offline', uid, jobId };
      }

      tx.delete(docSnap.ref);
      return { action: 'deleted_orphan' };
    });

    if (outcome.action === 'timed_out_offline') {
      await notifyImportFailure({
        uid: outcome.uid,
        jobId: outcome.jobId,
        errorMessage: ERROR_MESSAGES.worker_offline,
        sendPush,
      });
      summary.timedOutOffline += 1;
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
    const outcome = await db.runTransaction(async (tx) => {
      const fresh = await tx.get(docSnap.ref);
      if (!fresh.exists) return { action: 'skipped' };
      const data = fresh.data() || {};
      const leaseExpiresAtMs = toMillis(data.leaseExpiresAt);
      if (data.status !== 'claimed' || leaseExpiresAtMs == null || leaseExpiresAtMs > nowMs) {
        return { action: 'skipped' };
      }

      const { uid, jobId, attempt = 1 } = data;
      if (!uid || !jobId) {
        tx.delete(docSnap.ref);
        return { action: 'deleted_invalid' };
      }

      const leaseToken = data.leaseToken || null;
      const jobRef = db.collection('users').doc(uid).collection('import_jobs').doc(jobId);
      const jobSnap = await tx.get(jobRef);
      if (!jobSnap.exists || jobSnap.data()?.status !== 'processing') {
        tx.delete(docSnap.ref);
        return { action: 'deleted_orphan', uid, jobId, leaseToken };
      }

      if (attempt < MAX_ATTEMPTS) {
        const requeueNow = nowFn();
        tx.update(docSnap.ref, {
          status: 'pending',
          attempt: attempt + 1,
          createdAt: requeueNow,
          updatedAt: requeueNow,
          claimedAt: null,
          leaseExpiresAt: null,
          leaseToken: null,
        });
        return { action: 'requeued', uid, jobId, leaseToken };
      }

      markJobFailedInTx(
        tx,
        jobRef,
        docSnap.ref,
        'fetch_failed',
        ERROR_MESSAGES.fetch_failed,
        nowFn(),
      );
      return { action: 'failed_lease', uid, jobId, leaseToken };
    });

    if (
      outcome.action === 'requeued' ||
      outcome.action === 'deleted_orphan' ||
      outcome.action === 'failed_lease'
    ) {
      const scoped = buildSocialTempPaths(outcome.uid, outcome.jobId, outcome.leaseToken);
      const pathsToClean = [scoped.coverPath, scoped.videoPath];
      if (outcome.action === 'failed_lease' && outcome.leaseToken) {
        const legacy = buildSocialTempPaths(outcome.uid, outcome.jobId, null);
        pathsToClean.push(legacy.coverPath, legacy.videoPath);
      }
      await cleanupTempImages(outcome.uid, outcome.jobId, pathsToClean, { bucket });
    }

    if (outcome.action === 'requeued') {
      summary.requeued += 1;
    } else if (outcome.action === 'failed_lease') {
      await notifyImportFailure({
        uid: outcome.uid,
        jobId: outcome.jobId,
        errorMessage: ERROR_MESSAGES.fetch_failed,
        sendPush,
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
