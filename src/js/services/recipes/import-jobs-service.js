import {
  IMPORT_JOB_ERROR_CODE,
  IMPORT_JOB_MODE,
  IMPORT_JOB_STATUS,
  classifyImportUrl,
  normalizeImportUrl,
} from '@cookbook/core/import-jobs';
import { FirestoreService } from '../_firebase/firestore-service.js';
import { FunctionsService } from '../_firebase/functions-service.js';
import { StorageService } from '../_firebase/storage-service.js';

export { IMPORT_JOB_ERROR_CODE, IMPORT_JOB_MODE, IMPORT_JOB_STATUS };

const MAX_IMPORT_IMAGES = 5;
const MAX_JOBS_SUBSCRIPTION = 25;

function jobsCollectionPath(uid) {
  return `users/${uid}/import_jobs`;
}

function generateJobId() {
  const rand = Math.random().toString(36).slice(2, 10);
  const rand2 = Math.random().toString(36).slice(2, 6);
  return `imp_${Date.now().toString(36)}_${rand}${rand2}`;
}

function base64ToBlob(base64, mimeType = 'image/jpeg') {
  const cleaned = String(base64 || '').replace(/^data:[^;]+;base64,/, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export const ImportJobsService = {
  /**
   * Real-time subscription to a user's background import jobs, newest first.
   */
  subscribeJobs(uid, onData, onError) {
    if (!uid) {
      onData([]);
      return () => {};
    }
    return FirestoreService.subscribeCollection(
      jobsCollectionPath(uid),
      { orderBy: ['createdAt', 'desc'], limit: MAX_JOBS_SUBSCRIPTION },
      onData,
      onError,
    );
  },

  /**
   * Fetches a single import job by ID.
   */
  async getJob(uid, jobId) {
    if (!uid || !jobId) return null;
    return FirestoreService.getDocument(jobsCollectionPath(uid), jobId);
  },

  /**
   * Queues a URL or YouTube video background import job.
   * Deduplicates against existing queued/processing/ready jobs with the same normalized URL.
   */
  async createUrlOrVideoJob(uid, rawUrl, options = {}) {
    if (!uid) {
      throw new Error('User must be signed in to queue a background import.');
    }

    const normalized = normalizeImportUrl(rawUrl);
    if (!normalized?.normalizedUrl) {
      throw new Error('Invalid import URL.');
    }

    const classification = classifyImportUrl(normalized.normalizedUrl);
    const mode =
      options.explicitMode === IMPORT_JOB_MODE.VIDEO || options.explicitMode === IMPORT_JOB_MODE.URL
        ? options.explicitMode
        : classification.mode === IMPORT_JOB_MODE.VIDEO
          ? IMPORT_JOB_MODE.VIDEO
          : IMPORT_JOB_MODE.URL;

    let existingJobs = options.existingJobs;
    if (!Array.isArray(existingJobs)) {
      existingJobs = await FirestoreService.queryDocuments(jobsCollectionPath(uid), {
        where: [['sourceUrl', '==', normalized.normalizedUrl]],
        limit: 5,
      }).catch(() => []);
    }

    const duplicate = existingJobs.find(
      (job) =>
        job.sourceUrl === normalized.normalizedUrl &&
        (job.status === IMPORT_JOB_STATUS.QUEUED ||
          job.status === IMPORT_JOB_STATUS.PROCESSING ||
          job.status === IMPORT_JOB_STATUS.READY),
    );
    if (duplicate) {
      return { jobId: duplicate.id, duplicate: true };
    }

    const jobId = await FirestoreService.addDocument(jobsCollectionPath(uid), {
      userId: uid,
      mode,
      status: IMPORT_JOB_STATUS.QUEUED,
      sourceUrl: normalized.normalizedUrl,
      sourceDomain: normalized.sourceDomain,
      tempImagePaths: [],
      extractedData: null,
      errorCode: null,
      errorMessage: null,
      createdAt: FirestoreService.serverTimestamp(),
      updatedAt: FirestoreService.serverTimestamp(),
      completedAt: null,
    });

    return { jobId, duplicate: false };
  },

  /**
   * Uploads resized JPEG images to `users/{uid}/import-temp/{jobId}/{i}.jpg`
   * and queues an `image` background import job.
   */
  async createImageJob(uid, images) {
    if (!uid) {
      throw new Error('User must be signed in to queue a background import.');
    }
    const batch = (images || []).slice(0, MAX_IMPORT_IMAGES);
    if (batch.length === 0) {
      throw new Error('At least one image is required to queue an image import.');
    }

    const jobId = generateJobId();
    const uploadedPaths = [];

    try {
      for (let i = 0; i < batch.length; i += 1) {
        const img = batch[i];
        const storagePath = `users/${uid}/import-temp/${jobId}/${i}.jpg`;
        const blob = base64ToBlob(img.base64, img.mimeType || 'image/jpeg');
        await StorageService.uploadFile(blob, storagePath);
        uploadedPaths.push(storagePath);
      }

      await FirestoreService.batchWrite([
        {
          type: 'set',
          collection: jobsCollectionPath(uid),
          id: jobId,
          data: {
            userId: uid,
            mode: IMPORT_JOB_MODE.IMAGE,
            status: IMPORT_JOB_STATUS.QUEUED,
            sourceUrl: null,
            sourceDomain: null,
            tempImagePaths: uploadedPaths,
            extractedData: null,
            errorCode: null,
            errorMessage: null,
            createdAt: FirestoreService.serverTimestamp(),
            updatedAt: FirestoreService.serverTimestamp(),
            completedAt: null,
          },
        },
      ]);

      return { jobId, duplicate: false };
    } catch (err) {
      await Promise.allSettled(uploadedPaths.map((p) => StorageService.deleteFile(p)));
      throw err;
    }
  },

  /**
   * Retries a failed job by resetting `status: 'queued'` (triggers `onImportJobRetried`).
   */
  async retryJob(uid, jobId) {
    if (!uid || !jobId) return;
    await FirestoreService.updateDocument(jobsCollectionPath(uid), jobId, {
      status: IMPORT_JOB_STATUS.QUEUED,
      coverImagePath: null,
      errorCode: null,
      errorMessage: null,
      completedAt: null,
      extractedData: null,
      updatedAt: FirestoreService.serverTimestamp(),
    });
  },

  /**
   * Deletes an import job (on dismiss or auto-consume after saving a recipe).
   */
  async deleteJob(uid, jobId) {
    if (!uid || !jobId) return;
    await FirestoreService.deleteDocument(jobsCollectionPath(uid), jobId);
  },

  /**
   * Deletes all import jobs for a user (used during account deletion cleanup).
   */
  async deleteAllJobs(uid) {
    if (!uid) return;
    const jobs = await FirestoreService.queryDocuments(jobsCollectionPath(uid), { limit: 50 });
    await Promise.allSettled(
      jobs.map((j) => FirestoreService.deleteDocument(jobsCollectionPath(uid), j.id)),
    );
  },

  /**
   * Fetches an extracted cover thumbnail from temp Storage as a File so the
   * recipe form can preview and upload it alongside the saved recipe.
   * Non-fatal: returns `null` if missing or unreadable.
   */
  async fetchCoverFile(coverImagePath) {
    if (typeof coverImagePath !== 'string' || !coverImagePath.trim()) return null;
    try {
      const url = await StorageService.getFileUrl(coverImagePath, { optional: true });
      const res = await fetch(url);
      if (!res.ok) return null;
      const blob = await res.blob();
      const mimeType = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
      const ext = mimeType.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
      return new File([blob], `cover.${ext}`, { type: mimeType });
    } catch {
      return null;
    }
  },

  /**
   * Synchronous recipe extraction callable helpers (used by RecipeImportModal).
   */
  async extractFromImage(images) {
    return FunctionsService.call('extractRecipeFromImage', { images });
  },

  async extractFromUrl(url) {
    return FunctionsService.call('extractRecipeFromUrl', { url });
  },

  async extractFromVideo(url) {
    return FunctionsService.call('extractRecipeFromVideo', { url });
  },
};

export default ImportJobsService;
