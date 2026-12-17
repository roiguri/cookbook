import {
  IMPORT_JOB_ERROR_CODE,
  IMPORT_JOB_MODE,
  IMPORT_JOB_STATUS,
  classifyImportUrl,
  extractFirstHttpUrl,
  formatSocialAttribution,
  getImportErrorMessage,
  importTempFilePath,
  importTempFolder,
  isActiveImportJob,
  isKnownWalledSocialHost,
  isSocialWorkerHost,
  isSocialWorkerUrl,
  normalizeImportUrl,
} from '../../../packages/cookbook-core/import-jobs.js';

describe('@cookbook/core/import-jobs', () => {
  describe('extractFirstHttpUrl', () => {
    it('extracts http(s) URL from surrounding share text and trims trailing punctuation', () => {
      expect(
        extractFirstHttpUrl('תראו את המתכון הזה! https://www.mako.co.il/food/recipe-123, מומלץ!'),
      ).toBe('https://www.mako.co.il/food/recipe-123');
    });

    it('returns null when no http(s) URL is present', () => {
      expect(extractFirstHttpUrl('רק טקסט בלי קישור')).toBeNull();
      expect(extractFirstHttpUrl('mailto:chef@example.com')).toBeNull();
      expect(extractFirstHttpUrl('')).toBeNull();
    });
  });

  describe('normalizeImportUrl & classifyImportUrl', () => {
    it('canonicalizes YouTube Shorts/youtu.be/watch URLs into video mode', () => {
      const res = classifyImportUrl('https://youtu.be/dQw4w9WgXcQ?si=abc123&t=42');
      expect(res).toEqual({
        ok: true,
        mode: IMPORT_JOB_MODE.VIDEO,
        normalizedUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        sourceDomain: 'youtube.com',
        isWalledSocial: false,
      });

      const shorts = normalizeImportUrl('https://m.youtube.com/shorts/dQw4w9WgXcQ?feature=share');
      expect(shorts?.normalizedUrl).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    });

    it('strips tracking parameters and fragments while keeping meaningful query params', () => {
      const res = classifyImportUrl(
        'https://www.foody.co.il/recipes/shakshuka?id=42&utm_source=ig&fbclid=xyz&si=1#comments',
      );
      expect(res).toEqual({
        ok: true,
        mode: IMPORT_JOB_MODE.URL,
        normalizedUrl: 'https://www.foody.co.il/recipes/shakshuka?id=42',
        sourceDomain: 'foody.co.il',
        isWalledSocial: false,
      });
    });

    it('flags known walled-garden social hosts while stripping igsh/share params', () => {
      const res = classifyImportUrl('https://www.instagram.com/reel/ABC123/?igsh=xyz987');
      expect(res.ok).toBe(true);
      expect(res.mode).toBe(IMPORT_JOB_MODE.URL);
      expect(res.sourceDomain).toBe('instagram.com');
      expect(res.isWalledSocial).toBe(true);
      expect(res.normalizedUrl).toBe('https://www.instagram.com/reel/ABC123/');
    });

    it('rejects non-URL text with invalid_url error code and Hebrew message', () => {
      const res = classifyImportUrl('hello world');
      expect(res).toEqual({
        ok: false,
        errorCode: IMPORT_JOB_ERROR_CODE.INVALID_URL,
        errorMessage: getImportErrorMessage(IMPORT_JOB_ERROR_CODE.INVALID_URL),
      });
    });
  });

  describe('helpers', () => {
    it('detects walled social hosts including subdomains', () => {
      expect(isKnownWalledSocialHost('www.instagram.com')).toBe(true);
      expect(isKnownWalledSocialHost('vm.tiktok.com')).toBe(true);
      expect(isKnownWalledSocialHost('m.facebook.com')).toBe(true);
      expect(isKnownWalledSocialHost('mako.co.il')).toBe(false);
    });

    it('builds scoped import-temp storage paths', () => {
      expect(importTempFolder('u1', 'j1')).toBe('users/u1/import-temp/j1');
      expect(importTempFilePath('u1', 'j1', '0.jpg')).toBe('users/u1/import-temp/j1/0.jpg');
    });

    it('detects social worker hosts (Instagram & TikTok only, not Facebook)', () => {
      expect(isSocialWorkerHost('www.instagram.com')).toBe(true);
      expect(isSocialWorkerHost('instagr.am')).toBe(true);
      expect(isSocialWorkerHost('tiktok.com')).toBe(true);
      expect(isSocialWorkerHost('vm.tiktok.com')).toBe(true);
      expect(isSocialWorkerHost('m.facebook.com')).toBe(false);
      expect(isSocialWorkerHost('youtube.com')).toBe(false);
      expect(isSocialWorkerHost('mako.co.il')).toBe(false);

      expect(isSocialWorkerUrl('https://www.instagram.com/reel/ABC123/')).toBe(true);
      expect(isSocialWorkerUrl('https://vm.tiktok.com/ZM12345/')).toBe(true);
      expect(isSocialWorkerUrl('https://www.facebook.com/reel/123')).toBe(false);
      expect(isSocialWorkerUrl('ftp://instagram.com/reel/123')).toBe(false);
      expect(isSocialWorkerUrl('not a url')).toBe(false);
    });

    it('formats deterministic social attribution with handle and URL', () => {
      expect(formatSocialAttribution('@chef_dan', 'https://www.instagram.com/reel/ABC123/')).toBe(
        '@chef_dan · https://www.instagram.com/reel/ABC123/',
      );
      expect(formatSocialAttribution('', 'https://www.instagram.com/reel/ABC123/')).toBe(
        'https://www.instagram.com/reel/ABC123/',
      );
      expect(formatSocialAttribution('@chef_dan', '')).toBe('@chef_dan');
      expect(formatSocialAttribution(null, null)).toBe('');
    });

    it('returns Hebrew copy without em dashes for worker_offline', () => {
      const msg = getImportErrorMessage(IMPORT_JOB_ERROR_CODE.WORKER_OFFLINE);
      expect(msg).toContain('שרת החילוץ');
      expect(msg).not.toContain('—');
    });

    it('identifies active jobs accurately', () => {
      expect(isActiveImportJob({ status: IMPORT_JOB_STATUS.QUEUED })).toBe(true);
      expect(isActiveImportJob({ status: IMPORT_JOB_STATUS.PROCESSING })).toBe(true);
      expect(isActiveImportJob({ status: IMPORT_JOB_STATUS.READY })).toBe(false);
      expect(isActiveImportJob({ status: IMPORT_JOB_STATUS.FAILED })).toBe(false);
    });
  });
});
