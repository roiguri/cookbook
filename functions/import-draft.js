/**
 * Promotes a completed background AI recipe import directly into a private
 * `to-try` draft recipe (`recipes/{recipeId}`), promotes any extracted cover
 * thumbnail into `recipes/{recipeId}/images/`, removes the temporary
 * `import_jobs/{jobId}` doc, and sends an FCM push linking directly to the
 * new recipe (`/recipe/{recipeId}`).
 */
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { sendNotificationToUsers } = require('./notifications');

const ALLOWED_CATEGORIES = new Set([
  'appetizers',
  'main-courses',
  'side-dishes',
  'soups-stews',
  'salads',
  'desserts',
  'breakfast-brunch',
  'breads-pastries',
  'snacks',
  'beverages',
]);

const ALLOWED_DIFFICULTIES = new Set(['קלה', 'בינונית', 'קשה']);

function toFiniteNumberOrNull(val, { allowZero = true } = {}) {
  if (typeof val === 'number' && Number.isFinite(val)) {
    if (allowZero ? val >= 0 : val > 0) return val;
    return null;
  }
  if (typeof val === 'string' && val.trim()) {
    const parsed = Number(val.trim());
    if (Number.isFinite(parsed) && (allowZero ? parsed >= 0 : parsed > 0)) return parsed;
  }
  return null;
}

function normalizeIngredientList(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((ing) => {
      if (!ing || typeof ing !== 'object') return null;
      const item = typeof ing.item === 'string' ? ing.item.trim() : '';
      if (!item) return null;
      const amount = toFiniteNumberOrNull(ing.amount, { allowZero: false });
      const unit = typeof ing.unit === 'string' ? ing.unit.trim() : '';
      return {
        item,
        amount: amount != null ? String(amount) : '',
        unit,
      };
    })
    .filter(Boolean);
}

function normalizeStringList(list) {
  if (!Array.isArray(list)) return [];
  return list.map((v) => (typeof v === 'string' ? v.trim() : '')).filter(Boolean);
}

/**
 * Builds a canonical private `to-try` recipe document from Gemini's extractedData.
 *
 * @param {Object} extractedData
 * @param {{ uid: string, sourceUrl?: string | null, now?: any }} options
 * @returns {Object}
 */
function buildImportedDraftRecipe(extractedData, { uid, sourceUrl = null, now = Timestamp.now() }) {
  const src = extractedData && typeof extractedData === 'object' ? extractedData : {};
  const name = (typeof src.name === 'string' && src.name.trim()) || 'מתכון מיובא';
  const category = ALLOWED_CATEGORIES.has(src.category) ? src.category : 'main-courses';
  const difficulty = ALLOWED_DIFFICULTIES.has(src.difficulty) ? src.difficulty : 'בינונית';
  const attribution =
    (typeof src.attribution === 'string' && src.attribution.trim()) ||
    (typeof sourceUrl === 'string' && sourceUrl.trim()) ||
    '';

  const recipe = {
    name,
    category,
    difficulty,
    mainIngredient: typeof src.mainIngredient === 'string' ? src.mainIngredient.trim() : '',
    description: typeof src.description === 'string' ? src.description.trim() : '',
    prepTime: toFiniteNumberOrNull(src.prepTime, { allowZero: true }),
    waitTime: toFiniteNumberOrNull(src.waitTime, { allowZero: true }),
    servings: toFiniteNumberOrNull(src.servings, { allowZero: false }),
    servingsUnit:
      typeof src.servingsUnit === 'string' && src.servingsUnit.trim()
        ? src.servingsUnit.trim()
        : 'מנות',
    attribution,
    comments: normalizeStringList(src.comments),
    tags: normalizeStringList(src.tags),
    authorId: uid,
    visibility: 'private',
    stage: 'to-try',
    creationTime: now,
    updatedAt: now,
  };

  // Ingredients: sections OR flat list (never both)
  const rawSections = Array.isArray(src.ingredientSections)
    ? src.ingredientSections
        .map((sec) => ({
          title: (typeof sec?.title === 'string' && sec.title.trim()) || 'כללי',
          items: normalizeIngredientList(sec?.items),
        }))
        .filter((sec) => sec.items.length > 0)
    : [];

  if (rawSections.length > 0) {
    recipe.ingredientSections = rawSections;
  } else {
    recipe.ingredients = normalizeIngredientList(src.ingredients);
  }

  // Instructions: stages OR flat list (never both)
  const rawStages = Array.isArray(src.stages)
    ? src.stages
        .map((stg) => ({
          title: (typeof stg?.title === 'string' && stg.title.trim()) || 'שלב',
          instructions: normalizeStringList(stg?.instructions),
        }))
        .filter((stg) => stg.instructions.length > 0)
    : [];

  if (rawStages.length > 0) {
    recipe.stages = rawStages;
  } else {
    recipe.instructions = normalizeStringList(src.instructions);
  }

  return recipe;
}

/**
 * Copies a temp cover thumbnail from `users/{uid}/import-temp/{jobId}/cover.*`
 * into `recipes/{recipeId}/images/{id}.{ext}` tagged with `uploadedBy: uid`
 * and deletes the temp cover file. Non-fatal on error.
 */
async function promoteCoverImage({ bucket, uid, recipeId, coverImagePath, now }) {
  if (!bucket || typeof coverImagePath !== 'string' || !coverImagePath.trim()) {
    return null;
  }

  try {
    const srcFile = bucket.file(coverImagePath);
    const [buffer] = await srcFile.download();
    if (!buffer || buffer.length === 0) return null;

    let contentType = 'image/jpeg';
    try {
      const [meta] = await srcFile.getMetadata();
      if (meta?.contentType && meta.contentType.startsWith('image/')) {
        contentType = meta.contentType;
      }
    } catch {
      // Fallback to image/jpeg
    }

    const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
    const id = `img-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const fileName = `${id}.${ext}`;
    const destPath = `recipes/${recipeId}/images/${fileName}`;

    await bucket.file(destPath).save(buffer, {
      resumable: false,
      metadata: {
        contentType,
        metadata: {
          uploadedBy: uid,
        },
      },
    });

    await srcFile.delete({ ignoreNotFound: true }).catch(() => {});

    return {
      id,
      full: destPath,
      fileName,
      isPrimary: true,
      uploadedBy: uid,
      uploadTimestamp: now,
    };
  } catch (err) {
    console.warn(`[import-draft] failed to promote cover image ${coverImagePath}:`, err?.message);
    return null;
  }
}

/**
 * Creates a private `to-try` draft recipe from extractedData, cleans up the
 * import job (and optional queue ticket), and sends an FCM push directly to
 * `/recipe/{recipeId}`.
 */
async function saveImportedDraftAndNotify({
  db: dbArg,
  bucket: bucketArg,
  uid,
  jobId,
  jobRef,
  queueRef = null,
  extractedData,
  sourceUrl = null,
  coverImagePath = null,
  nowFn = () => Timestamp.now(),
  sendPush = sendNotificationToUsers,
  verifyOwnership = null,
}) {
  const db = dbArg || getFirestore();
  const bucket = bucketArg || (coverImagePath ? getStorage().bucket() : null);
  const now = nowFn();

  const recipeRef = db.collection('recipes').doc();
  const recipeId = recipeRef.id;

  const draft = buildImportedDraftRecipe(extractedData, { uid, sourceUrl, now });

  let promotedImagePath = null;
  if (coverImagePath && bucket) {
    const imageEntry = await promoteCoverImage({
      bucket,
      uid,
      recipeId,
      coverImagePath,
      now,
    });
    if (imageEntry) {
      draft.images = [imageEntry];
      promotedImagePath = imageEntry.full;
    }
  }

  if (typeof verifyOwnership === 'function') {
    const committed = await db.runTransaction(async (tx) => {
      const stillOwned = await verifyOwnership(tx);
      if (!stillOwned) return false;
      tx.set(recipeRef, draft);
      if (jobRef) tx.delete(jobRef);
      if (queueRef) tx.delete(queueRef);
      return true;
    });
    if (!committed) {
      if (promotedImagePath && bucket) {
        await bucket
          .file(promotedImagePath)
          .delete({ ignoreNotFound: true })
          .catch(() => {});
      }
      return { status: 'stale' };
    }
  } else {
    await recipeRef.set(draft);

    if (jobRef) {
      await jobRef.delete().catch((err) => {
        console.warn(
          `[import-draft] failed to delete completed import job ${uid}/${jobId}:`,
          err?.message,
        );
      });
    }
    if (queueRef) {
      await queueRef.delete().catch(() => {});
    }
  }

  const recipeName = draft.name;

  try {
    await sendPush([uid], {
      title: 'המתכון נשמר אצלך בטיוטות!',
      body: recipeName,
      collapseKey: `import-job-${jobId}`,
      url: `/recipe/${encodeURIComponent(recipeId)}`,
      category: 'imports',
      data: {
        type: 'import-job-ready',
        importJobId: jobId,
        recipeId,
      },
    });
  } catch (pushError) {
    console.error(`[import-draft] ready push failed for ${uid}/${jobId}:`, pushError);
  }

  return { status: 'ready', recipeId, recipeName };
}

module.exports = {
  buildImportedDraftRecipe,
  promoteCoverImage,
  saveImportedDraftAndNotify,
};
