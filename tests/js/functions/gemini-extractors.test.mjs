/** @jest-environment node */
import { jest } from '@jest/globals';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const client = require('../../../functions/utils/gemini/client.js');
const { RECIPE_MAX_OUTPUT_TOKENS, requireRecipeText } = client;
const { RECIPE_SCHEMA } = require('../../../functions/utils/gemini/recipe-schema.js');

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

    it('returns response.text when finishReason is STOP', () => {
      const response = {
        text: '{"name":"פנקייק"}',
        candidates: [{ finishReason: 'STOP' }],
      };
      expect(requireRecipeText(response, 'social caption')).toBe('{"name":"פנקייק"}');
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('rejects non-empty text truncated by MAX_TOKENS and logs structured metadata', () => {
      const response = {
        text: '{"name":"שקשוקה","prepTime":10.0000000',
        candidates: [{ finishReason: 'MAX_TOKENS', finishMessage: 'Output truncated' }],
        usageMetadata: { promptTokenCount: 512, candidatesTokenCount: 12288 },
      };

      expect(() => requireRecipeText(response, 'social caption')).toThrow(
        'Could not extract recipe - Gemini stopped early (MAX_TOKENS)',
      );
      expect(warnSpy).toHaveBeenCalledWith(
        '[gemini] social caption: incomplete response',
        JSON.stringify({
          finishReason: 'MAX_TOKENS',
          finishMessage: 'Output truncated',
          usageMetadata: { promptTokenCount: 512, candidatesTokenCount: 12288 },
        }),
      );
    });

    it('rejects non-empty text with non-STOP failure reasons like SAFETY or RECITATION', () => {
      expect(() =>
        requireRecipeText(
          { text: '{"name":"partial"}', candidates: [{ finishReason: 'SAFETY' }] },
          'social video',
        ),
      ).toThrow('Could not extract recipe - Gemini stopped early (SAFETY)');
      expect(() =>
        requireRecipeText(
          { text: '{"name":"partial"}', candidates: [{ finishReason: 'RECITATION' }] },
          'url',
        ),
      ).toThrow('Could not extract recipe - Gemini stopped early (RECITATION)');
    });
  });

  describe('RECIPE_SCHEMA contract', () => {
    it('uses integer types for prepTime, waitTime, servings and defines explicit propertyOrdering and required fields', () => {
      expect(RECIPE_MAX_OUTPUT_TOKENS).toBe(12288);
      expect(RECIPE_SCHEMA.properties.prepTime).toMatchObject({ type: 'integer', nullable: true });
      expect(RECIPE_SCHEMA.properties.waitTime).toMatchObject({ type: 'integer', nullable: true });
      expect(RECIPE_SCHEMA.properties.servings).toMatchObject({ type: 'integer', nullable: true });
      expect(RECIPE_SCHEMA.propertyOrdering).toEqual([
        'name',
        'description',
        'prepTime',
        'waitTime',
        'servings',
        'difficulty',
        'category',
        'mainIngredient',
        'ingredients',
        'ingredientSections',
        'instructions',
        'stages',
        'comments',
        'tags',
      ]);
      expect(RECIPE_SCHEMA.required).toEqual([
        'name',
        'difficulty',
        'category',
        'ingredients',
        'ingredientSections',
        'instructions',
        'stages',
      ]);
      expect(RECIPE_SCHEMA.properties.ingredients.items.propertyOrdering).toEqual([
        'item',
        'amount',
        'unit',
      ]);
      expect(RECIPE_SCHEMA.properties.ingredients.items.required).toEqual([
        'item',
        'amount',
        'unit',
      ]);
      expect(RECIPE_SCHEMA.properties.ingredients.items.properties.amount.nullable).toBe(true);
      expect(RECIPE_SCHEMA.properties.ingredients.items.properties.unit.nullable).toBe(true);

      const sectionSchema = RECIPE_SCHEMA.properties.ingredientSections.items;
      expect(sectionSchema.propertyOrdering).toEqual(['title', 'items']);
      expect(sectionSchema.properties.items.items.propertyOrdering).toEqual([
        'item',
        'amount',
        'unit',
      ]);
      expect(sectionSchema.properties.items.items.required).toEqual(['item', 'amount', 'unit']);

      expect(RECIPE_SCHEMA.properties.stages.items.propertyOrdering).toEqual([
        'title',
        'instructions',
      ]);
      expect(RECIPE_SCHEMA.properties.ingredients.nullable).toBe(true);
      expect(RECIPE_SCHEMA.properties.ingredientSections.nullable).toBe(true);
      expect(RECIPE_SCHEMA.properties.instructions.nullable).toBe(true);
      expect(RECIPE_SCHEMA.properties.stages.nullable).toBe(true);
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
      expect(generateContentMock.mock.calls[0][0].config.maxOutputTokens).toBe(
        RECIPE_MAX_OUTPUT_TOKENS,
      );
    });

    it('passes maxOutputTokens on both initial and cleanup URL extraction calls', async () => {
      generateContentMock
        .mockResolvedValueOnce({ text: 'Recipe text needing JSON cleanup' })
        .mockResolvedValueOnce({ text: JSON.stringify(VALID_RECIPE) });

      await expect(extractRecipeFromUrl('https://example.com/cleanup')).resolves.toEqual(
        VALID_RECIPE,
      );
      expect(generateContentMock).toHaveBeenCalledTimes(2);
      expect(generateContentMock.mock.calls[0][0].config.maxOutputTokens).toBe(
        RECIPE_MAX_OUTPUT_TOKENS,
      );
      expect(generateContentMock.mock.calls[1][0].config.maxOutputTokens).toBe(
        RECIPE_MAX_OUTPUT_TOKENS,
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
      expect(generateContentMock.mock.calls[0][0].config.maxOutputTokens).toBe(
        RECIPE_MAX_OUTPUT_TOKENS,
      );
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
      expect(callArg.config.maxOutputTokens).toBe(RECIPE_MAX_OUTPUT_TOKENS);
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
      expect(generateContentMock.mock.calls[0][0].config.maxOutputTokens).toBe(
        RECIPE_MAX_OUTPUT_TOKENS,
      );
    });

    it('normalizes Unicode line/paragraph separators (\\u2028/\\u2029) in caption and video prompts', async () => {
      generateContentMock.mockResolvedValue({ text: JSON.stringify(VALID_RECIPE) });

      await extractRecipeFromCaption({
        caption: 'מצרכים:\u20284 ביצים\u2029אופן הכנה: מבשלים את העגבניות ומוסיפים ביצים.',
        poster: '@chef_dan',
        url: 'https://www.instagram.com/reel/ABC/',
      });
      const captionPrompt = generateContentMock.mock.calls[0][0].contents[0].parts[0].text;
      expect(captionPrompt).not.toMatch(/[\u2028\u2029]/);
      expect(captionPrompt).toContain('מצרכים:\n4 ביצים\nאופן הכנה:');

      await extractRecipeFromUploadedVideo({
        buffer: Buffer.from('fake-mp4-video'),
        mimeType: 'video/mp4',
        caption: 'שורה ראשונה\u2028שורה שנייה\u2029שורה שלישית',
        poster: '@chef_dan',
        url: 'https://www.instagram.com/reel/ABC/',
      });
      const videoPrompt = generateContentMock.mock.calls[1][0].contents[0].parts[1].text;
      expect(videoPrompt).not.toMatch(/[\u2028\u2029]/);
      expect(videoPrompt).toContain('שורה ראשונה\nשורה שנייה\nשורה שלישית');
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
      expect(generateContentMock.mock.calls[0][0].config.maxOutputTokens).toBe(
        RECIPE_MAX_OUTPUT_TOKENS,
      );
    });
  });
});
