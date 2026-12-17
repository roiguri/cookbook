/**
 * Background AI recipe import job processor for Cloud Functions.
 *
 * Processes `users/{uid}/import_jobs/{jobId}` documents created or retried by
 * approved/manager users, reusing the existing Gemini extractors
 * (`extractRecipeFromUrl`, `extractRecipeFromVideo`, `extractRecipeFromImage`),
 * cleaning up temporary uploaded images on completion/deletion, logging failed
 * URLs to `failed_url_extractions`, and sending per-platform FCM push alerts.
 */
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { sendNotificationToUsers } = require('./notifications');

let cachedGeminiService = null;
function getGeminiService() {
  if (!cachedGeminiService) {
    cachedGeminiService = require('./utils/gemini-service');
  }
  return cachedGeminiService;
}

const MAX_TEMP_IMAGES = 5;

const SOCIAL_WORKER_HOSTS = new Set([
  'instagram.com',
  'instagr.am',
  'tiktok.com',
  'vm.tiktok.com',
  'vt.tiktok.com',
]);

const WALLED_SOCIAL_HOSTS = new Set([...SOCIAL_WORKER_HOSTS, 'facebook.com', 'fb.watch', 'fb.com']);

const ERROR_MESSAGES = {
  invalid_url: 'לא נמצא קישור תקין לייבוא.',
  unsupported_site: 'האתר חוסם חילוץ אוטומטי — צלמו מסך ושתפו את התמונה במקום, או הזינו ידנית.',
  no_recipe: 'לא נמצא מתכון ברור בקישור או בתמונות — ניתן להזין את המתכון ידנית.',
  fetch_failed: 'לא הצלחנו לטעון את התוכן מהקישור. אפשר לנסות שוב או להזין ידנית.',
  worker_offline: 'שרת החילוץ לא זמין כרגע. אפשר לנסות שוב בעוד כמה דקות או לשתף צילום מסך במקום.',
  unknown: 'הייבוא נכשל. אפשר לנסות שוב או להזין ידנית.',
};

function isSocialWorkerUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^www\.|^m\.|^mobile\./, '');
    if (SOCIAL_WORKER_HOSTS.has(host)) return true;
    for (const social of SOCIAL_WORKER_HOSTS) {
      if (host.endsWith(`.${social}`)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

function isWalledSocialUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const host = new URL(rawUrl.trim()).hostname.toLowerCase().replace(/^www\.|^m\.|^mobile\./, '');
    if (WALLED_SOCIAL_HOSTS.has(host)) return true;
    for (const social of WALLED_SOCIAL_HOSTS) {
      if (host.endsWith(`.${social}`)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

function classifyImportError(error, mode, sourceUrl) {
  const msg = String(error?.message || '').toLowerCase();

  if (msg.includes('invalid url') || msg.includes('not a valid youtube url')) {
    return { errorCode: 'invalid_url', errorMessage: ERROR_MESSAGES.invalid_url };
  }

  if ((mode === 'url' || mode === 'video') && isWalledSocialUrl(sourceUrl)) {
    return { errorCode: 'unsupported_site', errorMessage: ERROR_MESSAGES.unsupported_site };
  }

  if (
    msg.includes('valid recipe data') ||
    msg.includes('recognizable recipe') ||
    msg.includes('no recipe')
  ) {
    return { errorCode: 'no_recipe', errorMessage: ERROR_MESSAGES.no_recipe };
  }

  if (
    msg.includes('fetch') ||
    msg.includes('url') ||
    msg.includes('timeout') ||
    msg.includes('blocked') ||
    msg.includes('403') ||
    msg.includes('404')
  ) {
    return { errorCode: 'fetch_failed', errorMessage: ERROR_MESSAGES.fetch_failed };
  }

  return { errorCode: 'unknown', errorMessage: ERROR_MESSAGES.unknown };
}

function isOwnedTempPath(uid, jobId, filePath) {
  if (typeof filePath !== 'string' || !filePath) return false;
  const expectedPrefix = `users/${uid}/import-temp/${jobId}/`;
  return filePath.startsWith(expectedPrefix) && !filePath.includes('..');
}

async function cleanupTempImages(uid, jobId, tempImagePaths, deps = {}) {
  const paths = Array.isArray(tempImagePaths)
    ? tempImagePaths.filter((p) => isOwnedTempPath(uid, jobId, p))
    : [];
  if (paths.length === 0) return;

  const bucket = deps.bucket || getStorage().bucket();
  await Promise.all(
    paths.map((filePath) =>
      bucket
        .file(filePath)
        .delete({ ignoreNotFound: true })
        .catch((err) => {
          console.warn(`[import-jobs] failed to delete temp file ${filePath}:`, err?.message);
        }),
    ),
  );
}

async function loadTempImagesAsBase64(uid, jobId, tempImagePaths, deps = {}) {
  const validPaths = Array.isArray(tempImagePaths)
    ? tempImagePaths.filter((p) => isOwnedTempPath(uid, jobId, p)).slice(0, MAX_TEMP_IMAGES)
    : [];
  if (validPaths.length === 0) {
    throw new Error('No valid temporary images found for import job.');
  }

  const bucket = deps.bucket || getStorage().bucket();
  const images = [];
  for (const filePath of validPaths) {
    const file = bucket.file(filePath);
    const [buffer] = await file.download();
    let mimeType = 'image/jpeg';
    try {
      const [metadata] = await file.getMetadata();
      if (metadata?.contentType && metadata.contentType.startsWith('image/')) {
        mimeType = metadata.contentType;
      }
    } catch {
      // Fallback to image/jpeg if metadata lookup fails
    }
    images.push({
      base64: buffer.toString('base64'),
      mimeType,
    });
  }
  return images;
}

/**
 * Atomically claims a `queued` import job and transitions it to `processing`.
 * Returns the claimed job data, or `null` if already claimed/missing.
 */
async function claimQueuedJob(jobRef, db, now) {
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(jobRef);
    if (!snap.exists) return null;
    const data = snap.data() || {};
    if (data.status !== 'queued') return null;
    tx.update(jobRef, {
      status: 'processing',
      updatedAt: now,
    });
    return data;
  });
}

/**
 * Processes a queued background AI recipe import job end-to-end.
 *
 * @param {string} uid
 * @param {string} jobId
 * @param {Object} [deps] - Injectable dependencies for unit tests
 */
async function processImportJob(uid, jobId, deps = {}) {
  const db = deps.db || getFirestore();
  const nowFn = deps.now || (() => Timestamp.now());
  const runUrl =
    deps.extractRecipeFromUrl || ((url) => getGeminiService().extractRecipeFromUrl(url));
  const runVideo =
    deps.extractRecipeFromVideo || ((url) => getGeminiService().extractRecipeFromVideo(url));
  const runImage =
    deps.extractRecipeFromImage || ((imgs) => getGeminiService().extractRecipeFromImage(imgs));
  const sendPush = deps.sendNotificationToUsers || sendNotificationToUsers;
  const logFailedUrl = deps.logFailedUrlExtraction || null;

  const jobRef = db.collection('users').doc(uid).collection('import_jobs').doc(jobId);
  const job = await claimQueuedJob(jobRef, db, nowFn());
  if (!job) {
    return { skipped: true };
  }

  const mode = job.mode;
  const sourceUrl = typeof job.sourceUrl === 'string' ? job.sourceUrl.trim() : null;
  const tempImagePaths = Array.isArray(job.tempImagePaths) ? job.tempImagePaths : [];

  try {
    let extractedData;
    if (mode === 'url') {
      if (!sourceUrl) throw new Error('Invalid URL format provided.');
      if (isSocialWorkerUrl(sourceUrl)) {
        const enqueueSocial =
          deps.enqueueSocialImportJob || require('./social-import').enqueueSocialImportJob;
        return await enqueueSocial({ uid, jobId, sourceUrl }, { db, now: nowFn });
      }
      extractedData = await runUrl(sourceUrl);
    } else if (mode === 'video') {
      if (!sourceUrl) throw new Error('Invalid URL format provided.');
      extractedData = await runVideo(sourceUrl);
    } else if (mode === 'image') {
      const images = await loadTempImagesAsBase64(uid, jobId, tempImagePaths, deps);
      extractedData = await runImage(images);
    } else {
      throw new Error(`Unsupported import job mode: ${String(mode)}`);
    }

    const completedAt = nowFn();
    await jobRef.update({
      status: 'ready',
      extractedData,
      errorCode: null,
      errorMessage: null,
      updatedAt: completedAt,
      completedAt,
    });

    if (mode === 'image' && tempImagePaths.length > 0) {
      await cleanupTempImages(uid, jobId, tempImagePaths, deps);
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
      console.error(`[import-jobs] ready push failed for ${uid}/${jobId}:`, pushError);
    }

    return { status: 'ready', recipeName };
  } catch (error) {
    console.error(`[import-jobs] extraction failed for ${uid}/${jobId} (${mode}):`, error);
    const { errorCode, errorMessage } = classifyImportError(error, mode, sourceUrl);

    if ((mode === 'url' || mode === 'video') && sourceUrl && typeof logFailedUrl === 'function') {
      await logFailedUrl(sourceUrl, error, uid, mode);
    }

    const failedAt = nowFn();
    await jobRef.update({
      status: 'failed',
      extractedData: null,
      errorCode,
      errorMessage,
      updatedAt: failedAt,
      completedAt: failedAt,
    });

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
      console.error(`[import-jobs] failure push failed for ${uid}/${jobId}:`, pushError);
    }

    return { status: 'failed', errorCode, errorMessage };
  }
}

module.exports = {
  ERROR_MESSAGES,
  classifyImportError,
  cleanupTempImages,
  isOwnedTempPath,
  isSocialWorkerUrl,
  isWalledSocialUrl,
  processImportJob,
};
