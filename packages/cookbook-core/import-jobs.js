/**
 * Shared background AI recipe import job model, URL normalization,
 * classification, and Hebrew error copy used by Web, Mobile, and Cloud Functions.
 */
import { parseYouTubeUrl } from './youtube-url.js';

export const IMPORT_JOB_MODE = Object.freeze({
  URL: 'url',
  VIDEO: 'video',
  IMAGE: 'image',
});

export const IMPORT_JOB_STATUS = Object.freeze({
  QUEUED: 'queued',
  PROCESSING: 'processing',
  READY: 'ready',
  FAILED: 'failed',
});

export const IMPORT_JOB_ERROR_CODE = Object.freeze({
  INVALID_URL: 'invalid_url',
  UNSUPPORTED_SITE: 'unsupported_site',
  NO_RECIPE: 'no_recipe',
  FETCH_FAILED: 'fetch_failed',
  WORKER_OFFLINE: 'worker_offline',
  UNKNOWN: 'unknown',
});

export const MAX_CONCURRENT_IMPORT_JOBS = 5;
export const MAX_IMPORT_JOB_IMAGES = 5;

const TRACKING_QUERY_PARAMS = new Set([
  'fbclid',
  'gclid',
  'igsh',
  'igshid',
  'si',
  'ref',
  'ref_src',
  'share_id',
  'share_app_id',
  'sender_device',
  'is_from_webapp',
  '_r',
  '_t',
  'pp',
  'feature',
]);

const SOCIAL_WORKER_HOSTS = new Set([
  'instagram.com',
  'instagr.am',
  'tiktok.com',
  'vm.tiktok.com',
  'vt.tiktok.com',
]);

const WALLED_SOCIAL_HOSTS = new Set([...SOCIAL_WORKER_HOSTS, 'facebook.com', 'fb.watch', 'fb.com']);

export const IMPORT_ERROR_MESSAGES = Object.freeze({
  [IMPORT_JOB_ERROR_CODE.INVALID_URL]: 'לא נמצא קישור תקין לייבוא.',
  [IMPORT_JOB_ERROR_CODE.UNSUPPORTED_SITE]:
    'האתר חוסם חילוץ אוטומטי — צלמו מסך ושתפו את התמונה במקום, או הזינו ידנית.',
  [IMPORT_JOB_ERROR_CODE.NO_RECIPE]:
    'לא נמצא מתכון ברור בקישור או בתמונות — ניתן להזין את המתכון ידנית.',
  [IMPORT_JOB_ERROR_CODE.FETCH_FAILED]:
    'לא הצלחנו לטעון את התוכן מהקישור. אפשר לנסות שוב או להזין ידנית.',
  [IMPORT_JOB_ERROR_CODE.WORKER_OFFLINE]:
    'שרת החילוץ לא זמין כרגע. אפשר לנסות שוב בעוד כמה דקות או לשתף צילום מסך במקום.',
  [IMPORT_JOB_ERROR_CODE.UNKNOWN]: 'הייבוא נכשל. אפשר לנסות שוב או להזין ידנית.',
});

export function getImportErrorMessage(errorCode) {
  return IMPORT_ERROR_MESSAGES[errorCode] || IMPORT_ERROR_MESSAGES[IMPORT_JOB_ERROR_CODE.UNKNOWN];
}

export function importTempFolder(uid, jobId) {
  return `users/${uid}/import-temp/${jobId}`;
}

export function importTempFilePath(uid, jobId, fileName) {
  return `${importTempFolder(uid, jobId)}/${fileName}`;
}

/**
 * Extracts the first http(s) URL from arbitrary shared text (e.g. a WhatsApp
 * message or browser share sheet snippet), trimming trailing punctuation.
 */
export function extractFirstHttpUrl(raw) {
  if (typeof raw !== 'string') return null;
  const match = raw.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/i);
  if (!match) return null;
  return match[0].replace(/[),.;!?]+$/, '');
}

function stripHostPrefix(hostname) {
  return String(hostname || '')
    .toLowerCase()
    .replace(/^www\.|^m\.|^mobile\./, '');
}

export function isSocialWorkerHost(hostname) {
  const clean = stripHostPrefix(hostname);
  if (!clean) return false;
  if (SOCIAL_WORKER_HOSTS.has(clean)) return true;
  for (const host of SOCIAL_WORKER_HOSTS) {
    if (clean.endsWith(`.${host}`)) return true;
  }
  return false;
}

export function isSocialWorkerUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return isSocialWorkerHost(parsed.hostname);
  } catch {
    return false;
  }
}

export function isKnownWalledSocialHost(hostname) {
  const clean = stripHostPrefix(hostname);
  if (!clean) return false;
  if (WALLED_SOCIAL_HOSTS.has(clean)) return true;
  for (const host of WALLED_SOCIAL_HOSTS) {
    if (clean.endsWith(`.${host}`)) return true;
  }
  return false;
}

/**
 * Formats deterministic creator attribution combining a poster/channel handle
 * and canonical URL for the recipe `attribution` field.
 */
export function formatSocialAttribution(poster, url) {
  const cleanPoster = typeof poster === 'string' ? poster.trim() : '';
  const cleanUrl = typeof url === 'string' ? url.trim() : '';
  if (cleanPoster && cleanUrl) return `${cleanPoster} · ${cleanUrl}`;
  return cleanUrl || cleanPoster;
}

/**
 * Normalizes an http(s) URL for deduplication:
 * - Canonicalizes YouTube links (`watch`, `shorts`, `youtu.be`, `embed`)
 * - Strips common social/marketing tracking query parameters (`utm_*`, `igsh`, `fbclid`, `si`, …)
 * - Removes URL fragments (`#...`)
 */
export function normalizeImportUrl(raw) {
  const candidate = extractFirstHttpUrl(typeof raw === 'string' ? raw.trim() : '');
  if (!candidate) return null;

  const yt = parseYouTubeUrl(candidate);
  if (yt) {
    return {
      normalizedUrl: yt.normalizedUrl,
      sourceDomain: 'youtube.com',
      isYouTube: true,
      isWalledSocial: false,
    };
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (!parsed.hostname) return null;

  for (const key of Array.from(parsed.searchParams.keys())) {
    const lower = key.toLowerCase();
    if (lower.startsWith('utm_') || TRACKING_QUERY_PARAMS.has(lower)) {
      parsed.searchParams.delete(key);
    }
  }
  parsed.hash = '';

  const sourceDomain = stripHostPrefix(parsed.hostname);
  return {
    normalizedUrl: parsed.toString(),
    sourceDomain,
    isYouTube: false,
    isWalledSocial: isKnownWalledSocialHost(parsed.hostname),
  };
}

/**
 * Classifies an incoming URL string for background import.
 */
export function classifyImportUrl(raw) {
  const info = normalizeImportUrl(raw);
  if (!info) {
    return {
      ok: false,
      errorCode: IMPORT_JOB_ERROR_CODE.INVALID_URL,
      errorMessage: getImportErrorMessage(IMPORT_JOB_ERROR_CODE.INVALID_URL),
    };
  }

  return {
    ok: true,
    mode: info.isYouTube ? IMPORT_JOB_MODE.VIDEO : IMPORT_JOB_MODE.URL,
    normalizedUrl: info.normalizedUrl,
    sourceDomain: info.sourceDomain,
    isWalledSocial: info.isWalledSocial,
  };
}

export function isActiveImportJob(job) {
  const status = job?.status;
  return status === IMPORT_JOB_STATUS.QUEUED || status === IMPORT_JOB_STATUS.PROCESSING;
}
