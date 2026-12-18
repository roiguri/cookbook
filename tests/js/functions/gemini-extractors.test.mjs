/** @jest-environment node */
import { jest } from '@jest/globals';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const client = require('../../../functions/utils/gemini/client.js');
const { requireRecipeText } = client;

let generateContentMock = jest.fn();

// Stub createClient on the cached exports object before loading extractors so
// their destructured `createClient` uses the mock while `requireRecipeText` stays real.
client.createClient = () => ({
  models: {
    generateContent: (...args) => generateContentMock(...args),
  },
});

const { extractRecipeFromUrl } = require('../../../functions/utils/gemini/extractors/url.js');
const { extractRecipeFromImage } = require('../../../functions/utils/gemini/extractors/image.js');
const { extractRecipeFromVideo } = require('../../../functions/utils/gemini/extractors/youtube.js');
const {
  extractRecipeFromCaption,
  extractRecipeFromUploadedVideo,
} = require('../../../functions/utils/gemini/extractors/social.js');

const VALID_RECIPE = {
  name: 'שקשוקה',
  category: 'breakfast-brunch',
  ingredients: [{ item: 'ביצים', amount: 4, unit: null }],
  instructions: ['לבשל עגבניות ולהוסיף ביצים'],
};

describe('Gemini recipe extraction — empty response handling', () => {
  let warnSpy;
  let errorSpy;
  let logSpy;

  beforeEach(() => {
    generateContentMock = jest.fn();
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    warnSpy.mockRestore();
    errorSpy.mockRestore();
    logSpy.mockRestore();
  });

  describe('requireRecipeText', () => {
    it('returns response.text when present', () => {
      expect(requireRecipeText({ text: '{"name":"פנקייק"}' }, 'url')).toBe('{"name":"פנקייק"}');
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('throws with finishReason and logs details when text is undefined', () => {
      const response = {
        candidates: [{ finishReason: 'RECITATION', finishMessage: 'Recited source text' }],
      };

      expect(() => requireRecipeText(response, 'url')).toThrow(
        'Could not extract valid recipe data - Gemini returned no text (RECITATION)',
      );
      expect(warnSpy).toHaveBeenCalledWith(
        '[gemini] url: empty response',
        JSON.stringify({
          finishReason: 'RECITATION',
          finishMessage: 'Recited source text',
        }),
      );
    });

    it('prefers blockReason over finishReason when prompt is blocked', () => {
      const response = {
        candidates: [{ finishReason: 'OTHER' }],
        promptFeedback: { blockReason: 'SAFETY', blockReasonMessage: 'Blocked by safety filter' },
      };

      expect(() => requireRecipeText(response, 'url')).toThrow(
        'Could not extract valid recipe data - Gemini returned no text (SAFETY)',
      );
      expect(warnSpy).toHaveBeenCalledWith(
        '[gemini] url: empty response',
        JSON.stringify({
          finishReason: 'OTHER',
          blockReason: 'SAFETY',
          blockReasonMessage: 'Blocked by safety filter',
        }),
      );
    });

    it('falls back to unknown when no reason metadata is present', () => {
      expect(() => requireRecipeText({}, 'image')).toThrow(
        'Could not extract valid recipe data - Gemini returned no text (unknown)',
      );
      expect(() => requireRecipeText(null, 'video')).toThrow(
        'Could not extract valid recipe data - Gemini returned no text (unknown)',
      );
    });
  });

  describe('extractRecipeFromUrl', () => {
    it('parses a valid fenced JSON response', async () => {
      generateContentMock.mockResolvedValue({
        text: `\`\`\`json\n${JSON.stringify(VALID_RECIPE)}\n\`\`\``,
      });

      await expect(extractRecipeFromUrl('https://example.com/shakshuka')).resolves.toEqual(
        VALID_RECIPE,
      );
    });

    it('throws a descriptive error instead of TypeError when Gemini returns no text', async () => {
      generateContentMock.mockResolvedValue({
        text: undefined,
        candidates: [{ finishReason: 'RECITATION' }],
      });

      await expect(extractRecipeFromUrl('https://example.com/shakshuka')).rejects.toThrow(
        'Could not extract valid recipe data - Gemini returned no text (RECITATION)',
      );
      expect(warnSpy).toHaveBeenCalledWith(
        '[gemini] url: empty response',
        JSON.stringify({ finishReason: 'RECITATION' }),
      );
    });

    it('throws a descriptive error when prompt is blocked by safety', async () => {
      generateContentMock.mockResolvedValue({
        promptFeedback: { blockReason: 'SAFETY' },
      });

      await expect(extractRecipeFromUrl('https://example.com/blocked')).rejects.toThrow(
        'Could not extract valid recipe data - Gemini returned no text (SAFETY)',
      );
    });

    it('logs the reason and throws cleanly when the cleanup call returns no text', async () => {
      generateContentMock
        .mockResolvedValueOnce({ text: 'not json at all' })
        .mockResolvedValueOnce({ text: undefined, candidates: [{ finishReason: 'MAX_TOKENS' }] });

      await expect(extractRecipeFromUrl('https://example.com/messy')).rejects.toThrow(
        'Could not extract valid recipe data - response was not valid JSON',
      );
      expect(warnSpy).toHaveBeenCalledWith(
        '[gemini] url cleanup: empty response',
        JSON.stringify({ finishReason: 'MAX_TOKENS' }),
      );
    });
  });

  describe('extractRecipeFromImage', () => {
    it('parses a valid JSON response', async () => {
      generateContentMock.mockResolvedValue({ text: JSON.stringify(VALID_RECIPE) });

      await expect(
        extractRecipeFromImage([{ base64: 'AAAA', mimeType: 'image/png' }]),
      ).resolves.toEqual(VALID_RECIPE);
    });

    it('throws with the stop reason when Gemini returns no text', async () => {
      generateContentMock.mockResolvedValue({
        text: undefined,
        candidates: [{ finishReason: 'MAX_TOKENS' }],
      });

      await expect(
        extractRecipeFromImage([{ base64: 'AAAA', mimeType: 'image/png' }]),
      ).rejects.toThrow(
        'Could not extract valid recipe data - Gemini returned no text (MAX_TOKENS)',
      );
      expect(warnSpy).toHaveBeenCalledWith(
        '[gemini] image: empty response',
        JSON.stringify({ finishReason: 'MAX_TOKENS' }),
      );
    });
  });

  describe('extractRecipeFromVideo', () => {
    it('parses a valid JSON response for a YouTube URL with 600s/0.5fps videoMetadata cap', async () => {
      generateContentMock.mockResolvedValue({ text: JSON.stringify(VALID_RECIPE) });
      const fetchImpl = jest.fn().mockRejectedValue(new Error('offline'));

      await expect(
        extractRecipeFromVideo('https://www.youtube.com/watch?v=dQw4w9WgXcQ', { fetchImpl }),
      ).resolves.toEqual(VALID_RECIPE);

      const callArg = generateContentMock.mock.calls[0][0];
      expect(callArg.contents[0].parts[0]).toEqual({
        fileData: {
          fileUri: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          mimeType: 'video/mp4',
        },
        videoMetadata: { endOffset: '600s', fps: 0.5 },
      });
    });

    it('enriches prompt and sets deterministic attribution from YouTube oEmbed', async () => {
      generateContentMock.mockResolvedValue({ text: JSON.stringify(VALID_RECIPE) });
      const fetchImpl = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          title: 'השקשוקה הכי טובה בעולם',
          author_name: 'המטבח של דני',
        }),
      });

      const result = await extractRecipeFromVideo('https://youtu.be/dQw4w9WgXcQ', { fetchImpl });

      expect(result.attribution).toBe('המטבח של דני · https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      const promptPart = generateContentMock.mock.calls[0][0].contents[0].parts[1].text;
      expect(promptPart).toContain('Video title: השקשוקה הכי טובה בעולם');
      expect(promptPart).toContain('Channel: המטבח של דני');
    });

    it('throws with the stop reason when Gemini returns no text', async () => {
      generateContentMock.mockResolvedValue({
        text: '',
        promptFeedback: { blockReason: 'SAFETY' },
      });
      const fetchImpl = jest.fn().mockResolvedValue({ ok: false });

      await expect(
        extractRecipeFromVideo('https://www.youtube.com/watch?v=dQw4w9WgXcQ', { fetchImpl }),
      ).rejects.toThrow('Could not extract valid recipe data - Gemini returned no text (SAFETY)');
      expect(warnSpy).toHaveBeenCalledWith(
        '[gemini] video: empty response',
        JSON.stringify({ blockReason: 'SAFETY' }),
      );
    });
  });

  describe('social extractors (caption & uploaded video)', () => {
    it('returns null for short teaser captions without calling Gemini', async () => {
      await expect(
        extractRecipeFromCaption({
          caption: 'Recipe in video!',
          poster: '@chef',
          url: 'https://www.instagram.com/reel/ABC/',
        }),
      ).resolves.toBeNull();
      expect(generateContentMock).not.toHaveBeenCalled();
    });

    it('extracts recipe from a complete caption and attaches deterministic attribution', async () => {
      generateContentMock.mockResolvedValue({ text: JSON.stringify(VALID_RECIPE) });

      const result = await extractRecipeFromCaption({
        caption: 'מצרכים: 4 ביצים, עגבניות, תבלינים. אופן הכנה: מבשלים את העגבניות ומוסיפים ביצים.',
        poster: '@chef_dan (Dan)',
        url: 'https://www.instagram.com/reel/ABC/',
      });

      expect(result).toEqual({
        ...VALID_RECIPE,
        attribution: '@chef_dan (Dan) · https://www.instagram.com/reel/ABC/',
      });
    });

    it('extracts recipe from an uploaded MP4 buffer via inlineData and sets attribution', async () => {
      generateContentMock.mockResolvedValue({ text: JSON.stringify(VALID_RECIPE) });

      const result = await extractRecipeFromUploadedVideo({
        buffer: Buffer.from('fake-mp4-video'),
        mimeType: 'video/mp4',
        caption: 'שקשוקה מהירה',
        poster: '@chef_dan',
        url: 'https://www.tiktok.com/@chef_dan/video/123',
      });

      expect(result.attribution).toBe('@chef_dan · https://www.tiktok.com/@chef_dan/video/123');
      const mediaPart = generateContentMock.mock.calls[0][0].contents[0].parts[0];
      expect(mediaPart).toEqual({
        inlineData: {
          mimeType: 'video/mp4',
          data: Buffer.from('fake-mp4-video').toString('base64'),
        },
      });
    });
  });
});
