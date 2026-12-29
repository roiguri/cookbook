const {
  createClient,
  DEFAULT_GEMINI_MODEL,
  RECIPE_MAX_OUTPUT_TOKENS,
  requireRecipeText,
} = require('../client');
const { RECIPE_SCHEMA, DATA_FORMATTING_RULES, validateRecipeData } = require('../recipe-schema');

const INLINE_VIDEO_MAX_BYTES = 18 * 1024 * 1024;
const CAPTION_MAX_CHARS = 6000;
const FILE_ACTIVE_POLL_MS = 2000;
const FILE_ACTIVE_MAX_WAIT_MS = 30000;

function sanitizeCaption(caption) {
  if (typeof caption !== 'string') return '';
  return caption
    .replace(/[\u2028\u2029]/g, '\n')
    .trim()
    .slice(0, CAPTION_MAX_CHARS);
}

function formatSocialAttribution(poster, url) {
  const cleanPoster = typeof poster === 'string' ? poster.trim() : '';
  const cleanUrl = typeof url === 'string' ? url.trim() : '';
  if (cleanPoster && cleanUrl) return `${cleanPoster} · ${cleanUrl}`;
  return cleanUrl || cleanPoster;
}

const CAPTION_EXTRACTION_PROMPT = `Extract the complete recipe from this social media post caption.

STRICT COMPLETENESS RULE:
- Only return a recipe if the caption ITSELF contains BOTH a usable ingredients list AND concrete preparation steps.
- If the caption only teases the recipe (e.g. "recipe in the video", "comment for recipe", "watch to see how"), or is missing either ingredients or preparation steps, return a JSON object with name set to "" and empty ingredients/instructions so the caller knows to analyze the video instead.

CRITICAL RULES FOR STRUCTURE:
1. ANALYZE STRUCTURE: Look for named sections (e.g. "For the sauce", "For the dough").
2. FORCE SECTIONS: If named sections exist for ingredients, use 'ingredientSections' and set 'ingredients' to null.
3. FORCE STAGES: If named sections exist for instructions, use 'stages' and set 'instructions' to null.
4. EXCLUSIVITY: Never populate both flat lists and sections.

REQUIRED METADATA (always populate when a recipe is present):
- category: Choose the BEST matching value from the enum based on the dish type.
- difficulty: Assess complexity based on number of ingredients, steps, and techniques.
- mainIngredient: Identify the primary/central ingredient (in Hebrew).

${DATA_FORMATTING_RULES}
- Language: Translate to Hebrew regardless of the caption's language.`;

const SOCIAL_VIDEO_EXTRACTION_PROMPT = `Extract the complete recipe from this short cooking video (Instagram Reel or TikTok) and its caption.

Combine ALL available cues:
- Spoken narration describing ingredients, quantities, and steps (Hebrew or English).
- On-screen text overlays listing ingredients, measurements, or step titles.
- Visual demonstration of technique (use it to infer steps that are not spoken aloud).
- The post caption provided below (prefer explicit quantities from caption/on-screen text over visual guesses).

CRITICAL RULES FOR STRUCTURE:
1. ANALYZE STRUCTURE: Look for named sections for ingredients or steps.
2. FORCE SECTIONS: If named sections exist for ingredients, use 'ingredientSections' and set 'ingredients' to null.
3. FORCE STAGES: If named sections exist for instructions, use 'stages' and set 'instructions' to null.
4. EXCLUSIVITY: Never populate both flat lists and sections.

REQUIRED METADATA (always populate):
- category: Choose the BEST matching value from the enum based on the dish type.
- difficulty: Assess complexity based on number of ingredients, steps, and techniques.
- mainIngredient: Identify the primary/central ingredient (in Hebrew).

${DATA_FORMATTING_RULES}
- Instructions in a video: one technique per step.
- Language: Translate to Hebrew regardless of the spoken language in the video.

If the video and caption do not contain a recognizable recipe (no ingredients OR no preparation steps), return a response with name set to "" and empty ingredients/instructions.`;

/**
 * Attempts to extract a complete recipe from a social post's caption alone.
 * Returns the validated recipe object (with deterministic `attribution`), or
 * `null` when the caption does not contain a complete recipe (signaling the
 * caller to proceed with video analysis if a video is available).
 *
 * @param {{ caption?: string, poster?: string, url?: string }} params
 * @returns {Promise<Object | null>}
 */
async function extractRecipeFromCaption({ caption, poster, url }) {
  const cleanCaption = sanitizeCaption(caption);
  if (cleanCaption.length < 30) {
    return null;
  }

  const client = createClient();
  const prompt = `${CAPTION_EXTRACTION_PROMPT}

POST METADATA:
Creator: ${poster || 'unknown'}
Caption:
${cleanCaption}`;

  const response = await client.models.generateContent({
    model: DEFAULT_GEMINI_MODEL,
    contents: [{ parts: [{ text: prompt }] }],
    config: {
      responseMimeType: 'application/json',
      responseSchema: RECIPE_SCHEMA,
      maxOutputTokens: RECIPE_MAX_OUTPUT_TOKENS,
    },
  });

  const data = JSON.parse(requireRecipeText(response, 'social caption'));
  if (!validateRecipeData(data)) {
    return null;
  }

  const attribution = formatSocialAttribution(poster, url);
  if (attribution) {
    data.attribution = attribution;
  }
  return data;
}

async function waitForFileActive(client, fileName) {
  const deadline = Date.now() + FILE_ACTIVE_MAX_WAIT_MS;
  while (Date.now() < deadline) {
    const info = await client.files.get({ name: fileName });
    if (info?.state === 'ACTIVE') return info;
    if (info?.state === 'FAILED') {
      throw new Error('Gemini File API failed to process uploaded video');
    }
    await new Promise((resolve) => setTimeout(resolve, FILE_ACTIVE_POLL_MS));
  }
  throw new Error('Timed out waiting for Gemini File API to process uploaded video');
}

/**
 * Extracts recipe data from a downloaded social video (MP4/WebM) plus optional
 * caption and creator metadata. Uses inlineData for <= 18 MiB videos and falls
 * back to Gemini Files API for larger videos (up to 50 MiB).
 *
 * @param {{ buffer: Buffer, mimeType?: string, caption?: string, poster?: string, url?: string }} params
 * @returns {Promise<Object>}
 */
async function extractRecipeFromUploadedVideo({
  buffer,
  mimeType = 'video/mp4',
  caption = '',
  poster = '',
  url = '',
}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Could not extract: uploaded video buffer is empty');
  }

  const client = createClient();
  const cleanCaption = sanitizeCaption(caption);
  const prompt = `${SOCIAL_VIDEO_EXTRACTION_PROMPT}

POST METADATA:
Creator: ${poster || 'unknown'}
Caption:
${cleanCaption || '(none)'}`;

  let uploadedFileName = null;
  try {
    let mediaPart;
    if (buffer.length <= INLINE_VIDEO_MAX_BYTES || !client.files?.upload) {
      mediaPart = {
        inlineData: {
          mimeType,
          data: buffer.toString('base64'),
        },
      };
    } else {
      const uploaded = await client.files.upload({
        file: new Blob([buffer], { type: mimeType }),
        config: { mimeType },
      });
      uploadedFileName = uploaded.name;
      const active =
        uploaded.state === 'ACTIVE' ? uploaded : await waitForFileActive(client, uploaded.name);
      mediaPart = {
        fileData: {
          fileUri: active.uri || uploaded.uri,
          mimeType,
        },
      };
    }

    const response = await client.models.generateContent({
      model: DEFAULT_GEMINI_MODEL,
      contents: [
        {
          parts: [mediaPart, { text: prompt }],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: RECIPE_SCHEMA,
        maxOutputTokens: RECIPE_MAX_OUTPUT_TOKENS,
      },
    });

    const data = JSON.parse(requireRecipeText(response, 'social video'));
    if (!validateRecipeData(data)) {
      throw new Error(
        'Could not extract valid recipe data from this video. The video may not contain a recognizable recipe.',
      );
    }

    const attribution = formatSocialAttribution(poster, url);
    if (attribution) {
      data.attribution = attribution;
    }
    return data;
  } finally {
    if (uploadedFileName && client.files?.delete) {
      await client.files.delete({ name: uploadedFileName }).catch((err) => {
        console.warn(
          `[gemini] failed to delete temporary Gemini file ${uploadedFileName}:`,
          err?.message,
        );
      });
    }
  }
}

module.exports = {
  INLINE_VIDEO_MAX_BYTES,
  extractRecipeFromCaption,
  extractRecipeFromUploadedVideo,
  formatSocialAttribution,
};
