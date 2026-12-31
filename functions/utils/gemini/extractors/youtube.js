const {
  createClient,
  DEFAULT_GEMINI_MODEL,
  RECIPE_MAX_OUTPUT_TOKENS,
  requireRecipeText,
} = require('../client');
const { RECIPE_SCHEMA, DATA_FORMATTING_RULES, validateRecipeData } = require('../recipe-schema');

/**
 * Parses a YouTube URL into `{ videoId, normalizedUrl }`. Returns `null` for
 * anything that isn't a recognized YouTube watch / Shorts / youtu.be / embed
 * URL with an 11-char video ID. The frontend has a sibling implementation in
 * `src/js/utils/youtube-url.js` — keep the two in sync.
 *
 * @param {string} input
 * @returns {{ videoId: string, normalizedUrl: string } | null}
 */
function parseYouTubeUrl(input) {
  if (typeof input !== 'string') return null;
  let url;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\.|^m\.|^music\./, '');
  let videoId = null;

  if (host === 'youtu.be') {
    videoId = url.pathname.slice(1).split('/')[0];
  } else if (host === 'youtube.com') {
    if (url.pathname === '/watch') {
      videoId = url.searchParams.get('v');
    } else if (url.pathname.startsWith('/shorts/')) {
      videoId = url.pathname.split('/')[2];
    } else if (url.pathname.startsWith('/embed/') || url.pathname.startsWith('/v/')) {
      videoId = url.pathname.split('/')[2];
    }
  }

  if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) return null;
  return { videoId, normalizedUrl: `https://www.youtube.com/watch?v=${videoId}` };
}

const VIDEO_EXTRACTION_PROMPT = `Extract the complete recipe from this cooking video.

The video may include:
- Spoken narration describing ingredients, quantities, and steps (Hebrew or English).
- On-screen text or graphics listing ingredients, measurements, or step titles.
- Visual demonstration of technique (use it to infer steps that aren't spoken aloud).
- Title/description metadata that may name the dish or list ingredients.

CRITICAL RULES FOR STRUCTURE:
1. SYNTHESIZE ACROSS SOURCES: Combine spoken audio, on-screen text, and visual cues into a single coherent recipe. Prefer on-screen quantities over guesses from visuals.
2. ANALYZE STRUCTURE: Look for named sections (e.g. "For the sauce", "Preparation", "Baking") in either audio or on-screen text.
3. FORCE SECTIONS: If named sections exist for ingredients, use 'ingredientSections' and set 'ingredients' to null.
4. FORCE STAGES: If named sections exist for instructions, use 'stages' and set 'instructions' to null.
5. EXCLUSIVITY: Never populate both flat lists and sections.

REQUIRED METADATA (always populate):
- category: Choose the BEST matching value from the enum based on the dish type.
- difficulty: Assess complexity based on number of ingredients, steps, and techniques.
- mainIngredient: Identify the primary/central ingredient (in Hebrew).

${DATA_FORMATTING_RULES}
- Instructions in a video: one technique per step.
- Language: Translate to Hebrew regardless of the spoken language in the video.

If the video does not contain a recognizable recipe (no ingredients OR no preparation steps), return a response with name set to null.`;

const YOUTUBE_CLIP_OFFSET = '600s';
const YOUTUBE_FPS = 0.5;
const OEMBED_TIMEOUT_MS = 5000;

/**
 * Fetches public video title and channel name via YouTube's keyless oEmbed
 * endpoint. Non-fatal: returns `null` on timeout, non-2xx, or network error.
 *
 * @param {string} normalizedUrl
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<{ title: string | null, authorName: string | null } | null>}
 */
async function fetchYouTubeOEmbed(normalizedUrl, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') return null;
  const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(normalizedUrl)}&format=json`;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), OEMBED_TIMEOUT_MS) : null;

  try {
    const res = await fetchImpl(endpoint, controller ? { signal: controller.signal } : undefined);
    if (!res || !res.ok) return null;
    const json = await res.json();
    const title = typeof json?.title === 'string' && json.title.trim() ? json.title.trim() : null;
    const authorName =
      typeof json?.author_name === 'string' && json.author_name.trim()
        ? json.author_name.trim()
        : null;
    if (!title && !authorName) return null;
    return { title, authorName };
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Extracts recipe data from a YouTube video using Gemini's fileData input.
 * Caps analysis to the first 10 minutes at 0.5 fps (~40k token ceiling) and
 * enriches attribution deterministically from YouTube oEmbed when available.
 *
 * @param {string} url - A YouTube watch / Shorts / youtu.be URL.
 * @param {{ fetchImpl?: typeof fetch }} [options]
 * @returns {Promise<Object>} The extracted recipe data.
 */
async function extractRecipeFromVideo(url, options = {}) {
  const parsed = parseYouTubeUrl(url);
  if (!parsed) {
    throw new Error('Could not extract: input is not a valid YouTube URL');
  }

  const client = createClient();
  const oembed = await fetchYouTubeOEmbed(parsed.normalizedUrl, options.fetchImpl);

  const metadataLines = [];
  if (oembed?.title) metadataLines.push(`Video title: ${oembed.title}`);
  if (oembed?.authorName) metadataLines.push(`Channel: ${oembed.authorName}`);
  const prompt =
    metadataLines.length > 0
      ? `${VIDEO_EXTRACTION_PROMPT}\n\nVIDEO METADATA:\n${metadataLines.join('\n')}`
      : VIDEO_EXTRACTION_PROMPT;

  try {
    const response = await client.models.generateContent({
      model: DEFAULT_GEMINI_MODEL,
      contents: [
        {
          parts: [
            {
              fileData: { fileUri: parsed.normalizedUrl, mimeType: 'video/mp4' },
              videoMetadata: { endOffset: YOUTUBE_CLIP_OFFSET, fps: YOUTUBE_FPS },
            },
            { text: prompt },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: RECIPE_SCHEMA,
        maxOutputTokens: RECIPE_MAX_OUTPUT_TOKENS,
      },
    });

    const data = JSON.parse(requireRecipeText(response, 'video'));

    if (!validateRecipeData(data)) {
      throw new Error(
        'Could not extract valid recipe data from this video. The video may not contain a recipe, may be private, or may be unavailable.',
      );
    }

    if (oembed?.authorName) {
      data.attribution = `${oembed.authorName} · ${parsed.normalizedUrl}`;
    }

    return data;
  } catch (error) {
    console.error('Error calling Gemini API for video:', error);
    if (error.message && error.message.includes('Could not extract')) {
      throw error;
    }
    throw new Error('Failed to extract recipe from video', { cause: error });
  }
}

module.exports = {
  YOUTUBE_CLIP_OFFSET,
  YOUTUBE_FPS,
  extractRecipeFromVideo,
  fetchYouTubeOEmbed,
  parseYouTubeUrl,
};
