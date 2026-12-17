import * as FileSystem from 'expo-file-system';
import {
  IMPORT_JOB_ERROR_CODE,
  IMPORT_JOB_MODE,
  IMPORT_JOB_STATUS,
  classifyImportUrl,
  normalizeImportUrl,
} from '@cookbook/core/import-jobs';

export type ImportJobMode = (typeof IMPORT_JOB_MODE)[keyof typeof IMPORT_JOB_MODE];
export type ImportJobStatus = (typeof IMPORT_JOB_STATUS)[keyof typeof IMPORT_JOB_STATUS];
export type ImportJobErrorCode = (typeof IMPORT_JOB_ERROR_CODE)[keyof typeof IMPORT_JOB_ERROR_CODE];
import {
  addDocument,
  deleteDocument,
  getDocument,
  limit,
  listDocuments,
  orderBy,
  serverTimestamp,
  setDocument,
  subscribeCollection,
  updateDocument,
} from '../_firebase/firestore-adapter';
import {
  deleteStorageFile,
  getStorageDownloadUrl,
  uploadBlobWithOwner,
} from '../_firebase/storage-adapter';
import { captureError } from '../logger';
import type { ExtractedRecipeData } from './recipe-import-service';

export { IMPORT_JOB_ERROR_CODE, IMPORT_JOB_MODE, IMPORT_JOB_STATUS };

const MAX_IMPORT_IMAGES = 5;
const MAX_JOBS_SUBSCRIPTION = 25;

export interface ImportJob {
  id: string;
  userId: string;
  mode: ImportJobMode;
  status: ImportJobStatus;
  sourceUrl: string | null;
  sourceDomain: string | null;
  tempImagePaths: string[];
  coverImagePath?: string | null;
  extractedData: ExtractedRecipeData | null;
  errorCode: ImportJobErrorCode | null;
  errorMessage: string | null;
  createdAt?: any;
  updatedAt?: any;
  completedAt?: any;
}

export interface PreparedImportImage {
  base64: string;
  mimeType: string;
}

export interface QueueJobResult {
  jobId: string;
  duplicate: boolean;
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeBase64ToBytes(input: string): Uint8Array {
  const cleaned = input.replace(/^data:[^;]+;base64,/, '').replace(/[^A-Za-z0-9+/=]/g, '');
  const len = cleaned.length;
  let padding = 0;
  if (len >= 2 && cleaned[len - 1] === '=') padding += 1;
  if (len >= 2 && cleaned[len - 2] === '=') padding += 1;
  const byteLen = Math.max(0, Math.floor((len * 3) / 4) - padding);
  const out = new Uint8Array(byteLen);

  let outIdx = 0;
  for (let i = 0; i < len; i += 4) {
    const c1 = BASE64_CHARS.indexOf(cleaned[i] || 'A');
    const c2 = BASE64_CHARS.indexOf(cleaned[i + 1] || 'A');
    const c3 = cleaned[i + 2] === '=' ? 0 : BASE64_CHARS.indexOf(cleaned[i + 2] || 'A');
    const c4 = cleaned[i + 3] === '=' ? 0 : BASE64_CHARS.indexOf(cleaned[i + 3] || 'A');
    if (c1 < 0 || c2 < 0 || c3 < 0 || c4 < 0) continue;
    const triple = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
    if (outIdx < byteLen) out[outIdx++] = (triple >> 16) & 0xff;
    if (outIdx < byteLen) out[outIdx++] = (triple >> 8) & 0xff;
    if (outIdx < byteLen) out[outIdx++] = triple & 0xff;
  }
  return out;
}

function jobsCollectionPath(uid: string): string {
  return `users/${uid}/import_jobs`;
}

function generateJobId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const rand2 = Math.random().toString(36).slice(2, 6);
  return `imp_${Date.now().toString(36)}_${rand}${rand2}`;
}

export const ImportJobsService = {
  /**
   * Real-time subscription to a user's background import jobs, newest first.
   */
  subscribeJobs(
    uid: string,
    onData: (jobs: ImportJob[]) => void,
    onError?: (err: Error) => void,
  ): () => void {
    if (!uid) {
      onData([]);
      return () => {};
    }
    return subscribeCollection<Omit<ImportJob, 'id'>>(
      jobsCollectionPath(uid),
      [orderBy('createdAt', 'desc'), limit(MAX_JOBS_SUBSCRIPTION)],
      (items) => onData(items as ImportJob[]),
      (err) => {
        captureError(err, { service: 'import-jobs', op: 'subscribeJobs', uid });
        onError?.(err);
      },
    );
  },

  /**
   * Fetches a single import job by ID.
   */
  async getJob(uid: string, jobId: string): Promise<ImportJob | null> {
    if (!uid || !jobId) return null;
    const doc = await getDocument<Omit<ImportJob, 'id'>>('users', uid, 'import_jobs', jobId);
    return doc as ImportJob | null;
  },

  /**
   * Queues a URL or YouTube video background import job.
   * Deduplicates against existing queued/processing/ready jobs with the same normalized URL.
   */
  async createUrlOrVideoJob(
    uid: string,
    rawUrl: string,
    options: { explicitMode?: 'url' | 'video'; existingJobs?: ImportJob[] } = {},
  ): Promise<QueueJobResult> {
    if (!uid) {
      throw new Error('User must be signed in to queue a background import.');
    }

    const normalized = normalizeImportUrl(rawUrl);
    if (!normalized?.normalizedUrl) {
      throw new Error('Invalid import URL.');
    }

    const classification = classifyImportUrl(normalized.normalizedUrl);
    const mode: ImportJobMode =
      options.explicitMode === IMPORT_JOB_MODE.VIDEO || options.explicitMode === IMPORT_JOB_MODE.URL
        ? options.explicitMode
        : classification.mode === IMPORT_JOB_MODE.VIDEO
          ? IMPORT_JOB_MODE.VIDEO
          : IMPORT_JOB_MODE.URL;

    // Duplicate-URL guard against active or already-ready jobs
    const duplicate = (options.existingJobs || []).find(
      (job) =>
        job.sourceUrl === normalized.normalizedUrl &&
        (job.status === IMPORT_JOB_STATUS.QUEUED ||
          job.status === IMPORT_JOB_STATUS.PROCESSING ||
          job.status === IMPORT_JOB_STATUS.READY),
    );
    if (duplicate) {
      return { jobId: duplicate.id, duplicate: true };
    }

    const createdRef = await addDocument(jobsCollectionPath(uid), {
      userId: uid,
      mode,
      status: IMPORT_JOB_STATUS.QUEUED,
      sourceUrl: normalized.normalizedUrl,
      sourceDomain: normalized.sourceDomain,
      tempImagePaths: [],
      extractedData: null,
      errorCode: null,
      errorMessage: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      completedAt: null,
    });

    return { jobId: createdRef.id, duplicate: false };
  },

  /**
   * Uploads resized JPEG images to `users/{uid}/import-temp/{jobId}/{i}.jpg`
   * and queues an `image` background import job.
   */
  async createImageJob(uid: string, images: PreparedImportImage[]): Promise<QueueJobResult> {
    if (!uid) {
      throw new Error('User must be signed in to queue a background import.');
    }
    const batch = (images || []).slice(0, MAX_IMPORT_IMAGES);
    if (batch.length === 0) {
      throw new Error('At least one image is required to queue an image import.');
    }

    const jobId = generateJobId();
    const uploadedPaths: string[] = [];

    try {
      for (let i = 0; i < batch.length; i += 1) {
        const img = batch[i];
        const storagePath = `users/${uid}/import-temp/${jobId}/${i}.jpg`;
        const bytes = decodeBase64ToBytes(img.base64);
        await uploadBlobWithOwner(storagePath, bytes, {
          uploadedBy: uid,
          contentType: img.mimeType || 'image/jpeg',
        });
        uploadedPaths.push(storagePath);
      }

      await setDocument(
        'users',
        {
          userId: uid,
          mode: IMPORT_JOB_MODE.IMAGE,
          status: IMPORT_JOB_STATUS.QUEUED,
          sourceUrl: null,
          sourceDomain: null,
          tempImagePaths: uploadedPaths,
          extractedData: null,
          errorCode: null,
          errorMessage: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          completedAt: null,
        },
        undefined,
        uid,
        'import_jobs',
        jobId,
      );

      return { jobId, duplicate: false };
    } catch (err) {
      // Best-effort cleanup of uploaded temp files if Firestore write failed
      await Promise.allSettled(uploadedPaths.map((p) => deleteStorageFile(p)));
      throw err;
    }
  },

  /**
   * Retries a failed job by resetting `status: 'queued'` (triggers `onImportJobRetried`).
   */
  async retryJob(uid: string, jobId: string): Promise<void> {
    if (!uid || !jobId) return;
    await updateDocument(
      'users',
      {
        status: IMPORT_JOB_STATUS.QUEUED,
        coverImagePath: null,
        errorCode: null,
        errorMessage: null,
        completedAt: null,
        extractedData: null,
        updatedAt: serverTimestamp(),
      },
      uid,
      'import_jobs',
      jobId,
    );
  },

  /**
   * Downloads an extracted cover thumbnail from temp Storage into local cache
   * so RecipeForm can preview and upload it alongside the saved recipe.
   * Non-fatal: returns `null` if missing or download fails.
   */
  async downloadCoverImage(
    coverImagePath: string | null | undefined,
  ): Promise<{ localUri: string; fileName: string; contentType: string } | null> {
    if (typeof coverImagePath !== 'string' || !coverImagePath.trim()) return null;
    try {
      const downloadUrl = await getStorageDownloadUrl(coverImagePath);
      const cacheDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
      if (!cacheDir) return null;
      const extMatch = coverImagePath.match(/\.([a-zA-Z0-9]+)$/);
      const ext = (extMatch?.[1] || 'jpg').toLowerCase();
      const contentType =
        ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
      const fileName = `import-cover-${Date.now()}.${ext}`;
      const targetUri = `${cacheDir}${fileName}`;
      const result = await FileSystem.downloadAsync(downloadUrl, targetUri);
      if (result.status !== 200) return null;
      return { localUri: result.uri, fileName, contentType };
    } catch {
      return null;
    }
  },

  /**
   * Deletes an import job (on dismiss or auto-consume after saving a recipe).
   */
  async deleteJob(uid: string, jobId: string): Promise<void> {
    if (!uid || !jobId) return;
    await deleteDocument('users', uid, 'import_jobs', jobId);
  },

  /**
   * Deletes all import jobs for a user (used during account deletion cleanup).
   */
  async deleteAllJobs(uid: string): Promise<void> {
    if (!uid) return;
    const jobs = await listDocuments(jobsCollectionPath(uid), [limit(50)]);
    await Promise.allSettled(jobs.map((j) => deleteDocument('users', uid, 'import_jobs', j.id)));
  },
};

export default ImportJobsService;
