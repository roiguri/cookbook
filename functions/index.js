const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { onObjectFinalized } = require('firebase-functions/v2/storage');
const { defineSecret } = require('firebase-functions/params');
const {
  onDocumentCreated,
  onDocumentUpdated,
  onDocumentDeleted,
  onDocumentWritten,
} = require('firebase-functions/v2/firestore');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const { getStorage } = require('firebase-admin/storage');
const { getAuth } = require('firebase-admin/auth');
const {
  extractRecipeFromImage,
  extractRecipeFromUrl,
  extractRecipeFromVideo,
  enhanceFoodImage,
  PARAMETER_TAXONOMY,
  generateStyledAvatar,
} = require('./utils/gemini-service');
const { withAuthAndRole } = require('./utils/guards');
const { FAMILY_ROLES, familyMembers } = require('./utils/family');
const apiTokens = require('./utils/api-tokens');
const recipeApi = require('./api');
const {
  sendNotificationToRole,
  sendNotificationToUsers,
  sendNotificationToAllOptedIn,
  interpolateNotificationTemplate,
} = require('./notifications');
const { processImportJob, cleanupTempImages } = require('./import-jobs');
const {
  SOCIAL_QUEUE_COLLECTION,
  claimNextSocialJob,
  submitSocialImportResult,
  sweepSocialImportQueue,
  verifyWorkerToken,
} = require('./social-import');
const { syncRecipeStepTimers } = require('./step-timers');
const { handleRecipeImageFinalized } = require('./resize-images');

// Initialize Firebase Admin
initializeApp();
const db = getFirestore();

// Emulators run with local twins or demo keys, so Secret Manager secrets are
// bound only when deployed (a clean CI runner with no Secret Manager access
// would otherwise fail to load functions in the emulator).
const IN_EMULATOR = process.env.FUNCTIONS_EMULATOR === 'true';
const GEMINI_SECRETS = IN_EMULATOR ? [] : ['GEMINI_API_KEY'];
const socialWorkerTokenSecret = defineSecret('SOCIAL_WORKER_TOKEN');
const SOCIAL_WORKER_SECRETS = IN_EMULATOR ? [] : [socialWorkerTokenSecret];
const SOCIAL_SUBMIT_SECRETS = IN_EMULATOR ? [] : [socialWorkerTokenSecret, 'GEMINI_API_KEY'];

function getExpectedSocialWorkerToken() {
  if (IN_EMULATOR) {
    return process.env.SOCIAL_WORKER_TOKEN || 'dev-social-worker-token';
  }
  return socialWorkerTokenSecret.value();
}

async function logFailedUrlExtraction(url, error, userId, kind = 'url') {
  try {
    const collectionRef = db.collection('failed_url_extractions');
    const snapshot = await collectionRef.where('url', '==', url).limit(1).get();

    const errorData = {
      message: error.message || 'Unknown error',
      stack: error.stack || 'No stack trace',
      code: error.code || 'unknown',
    };

    if (!snapshot.empty) {
      const doc = snapshot.docs[0];
      await doc.ref.update({
        count: FieldValue.increment(1),
        lastAttempt: Timestamp.now(),
        error: errorData,
        lastUserId: userId,
        kind,
      });
    } else {
      await collectionRef.add({
        url: url,
        count: 1,
        firstAttempt: Timestamp.now(),
        lastAttempt: Timestamp.now(),
        error: errorData,
        lastUserId: userId,
        kind,
      });
    }
  } catch (logError) {
    console.error('Failed to log failed URL extraction:', logError);
  }
}

exports.extractRecipeFromImage = onCall(
  { secrets: GEMINI_SECRETS },
  withAuthAndRole(['approved', 'manager'], async (request) => {
    const { images } = request.data;

    if (!images || !Array.isArray(images) || images.length === 0) {
      throw new HttpsError('invalid-argument', 'The function must be called with an images array.');
    }

    try {
      return await extractRecipeFromImage(images);
    } catch (error) {
      console.error('Error extracting recipe:', error);
      if (error instanceof HttpsError) throw error;
      throw new HttpsError('internal', 'Recipe extraction failed', error.message);
    }
  }),
);

const MAX_INSTRUCTION_LENGTH = 500;

function validateEnhancementParameters(parameters) {
  if (parameters === undefined || parameters === null) return;
  if (typeof parameters !== 'object' || Array.isArray(parameters)) {
    throw new HttpsError('invalid-argument', 'parameters must be an object.');
  }
  for (const [axis, value] of Object.entries(parameters)) {
    if (!(axis in PARAMETER_TAXONOMY)) {
      throw new HttpsError('invalid-argument', `Unknown parameter axis: ${axis}.`);
    }
    if (value === null || value === undefined || value === '') continue;
    if (typeof value !== 'string' || !PARAMETER_TAXONOMY[axis][value]) {
      throw new HttpsError('invalid-argument', `Invalid value '${value}' for parameter '${axis}'.`);
    }
  }
}

function validateInstruction(instruction) {
  if (instruction === undefined || instruction === null || instruction === '') return;
  if (typeof instruction !== 'string') {
    throw new HttpsError('invalid-argument', 'instruction must be a string.');
  }
  if (instruction.length > MAX_INSTRUCTION_LENGTH) {
    throw new HttpsError(
      'invalid-argument',
      `instruction exceeds ${MAX_INSTRUCTION_LENGTH} characters.`,
    );
  }
}

exports.enhanceFoodImage = onCall(
  { secrets: GEMINI_SECRETS },
  withAuthAndRole(['manager'], async (request) => {
    const { image, parameters, instruction } = request.data || {};

    if (!image || typeof image !== 'object' || typeof image.base64 !== 'string' || !image.base64) {
      throw new HttpsError(
        'invalid-argument',
        'image must be an object of shape { base64, mimeType? }.',
      );
    }
    validateEnhancementParameters(parameters);
    validateInstruction(instruction);

    try {
      return await enhanceFoodImage({ image, parameters, instruction });
    } catch (error) {
      console.error('Error enhancing image:', error);
      if (error instanceof HttpsError) throw error;
      throw new HttpsError('internal', 'Image enhancement failed');
    }
  }),
);

const AVATAR_GEN_DAILY_LIMIT = 10;

exports.generateStyledAvatar = onCall(
  { secrets: GEMINI_SECRETS, timeoutSeconds: 120, memory: '512MiB' },
  withAuthAndRole(['approved', 'manager'], async (request, { uid }) => {
    const { image, options } = request.data || {};
    if (!image || typeof image !== 'object' || typeof image.base64 !== 'string' || !image.base64) {
      throw new HttpsError(
        'invalid-argument',
        'image must be an object of shape { base64, mimeType? }.',
      );
    }

    const todayKey = new Date().toISOString().slice(0, 10);
    const quotaRef = getFirestore().doc(`users/${uid}/private/avatar_quota`);
    const quotaSnap = await quotaRef.get();
    const quotaData = quotaSnap.exists ? quotaSnap.data() : null;
    const usedToday = quotaData && quotaData.date === todayKey ? Number(quotaData.count) || 0 : 0;

    if (usedToday >= AVATAR_GEN_DAILY_LIMIT) {
      throw new HttpsError(
        'resource-exhausted',
        `הגעתם למגבלה היומית של ${AVATAR_GEN_DAILY_LIMIT} יצירות אווטאר. נסו שוב מחר.`,
      );
    }

    try {
      const result = await generateStyledAvatar({ image, options });
      const nextCount = usedToday + 1;
      await quotaRef.set(
        { date: todayKey, count: nextCount, updatedAt: FieldValue.serverTimestamp() },
        { merge: true },
      );
      return {
        ...result,
        remainingToday: Math.max(0, AVATAR_GEN_DAILY_LIMIT - nextCount),
        dailyLimit: AVATAR_GEN_DAILY_LIMIT,
      };
    } catch (error) {
      console.error('Error generating styled avatar:', error);
      if (error instanceof HttpsError) throw error;
      if (error && typeof error.message === 'string' && error.message.includes('too large')) {
        throw new HttpsError('invalid-argument', error.message);
      }
      throw new HttpsError(
        'internal',
        'לא הצלחנו ליצור אווטאר מהתמונה הזו. נסו תמונה ברורה יותר של הפנים בתאורה טובה.',
      );
    }
  }),
);

exports.extractRecipeFromUrl = onCall(
  { secrets: GEMINI_SECRETS },
  withAuthAndRole(['approved', 'manager'], async (request, { uid }) => {
    const { url } = request.data;

    if (!url || typeof url !== 'string') {
      throw new HttpsError(
        'invalid-argument',
        'The function must be called with a valid URL string.',
      );
    }

    try {
      new URL(url);
    } catch (urlError) {
      throw new HttpsError('invalid-argument', 'Invalid URL format provided.');
    }

    try {
      return await extractRecipeFromUrl(url);
    } catch (error) {
      console.error('Error extracting recipe from URL:', error);
      await logFailedUrlExtraction(url, error, uid, 'url');
      if (error instanceof HttpsError) throw error;
      throw new HttpsError('internal', 'Recipe extraction from URL failed', error.message);
    }
  }),
);

exports.extractRecipeFromVideo = onCall(
  { secrets: GEMINI_SECRETS, timeoutSeconds: 300 },
  withAuthAndRole(['approved', 'manager'], async (request, { uid }) => {
    const { url } = request.data || {};

    if (!url || typeof url !== 'string') {
      throw new HttpsError(
        'invalid-argument',
        'The function must be called with a YouTube URL string.',
      );
    }

    try {
      return await extractRecipeFromVideo(url);
    } catch (error) {
      console.error('Error extracting recipe from video:', error);
      await logFailedUrlExtraction(url, error, uid, 'video');
      if (error instanceof HttpsError) throw error;
      // Surface "not a YouTube URL" as invalid-argument so the client can show
      // a precise message instead of a generic internal error.
      if (error.message && error.message.includes('is not a valid YouTube URL')) {
        throw new HttpsError('invalid-argument', error.message);
      }
      throw new HttpsError('internal', 'Recipe extraction from video failed', error.message);
    }
  }),
);

/**
 * Copy an edit suggestion's staged files (`suggestions/{id}/images|media/…`) into
 * its recipe's folders (`recipes/{recipeId}/images|media/…`) so a manager can
 * apply the suggestion. Returns `{ mapping: { oldPath: newPath } }` for the
 * client to repoint the suggestion's changes.
 *
 * Idempotent: a file already copied is not copied again. Copies are re-tagged
 * `uploadedBy` = the approving manager, so the suggester can't later delete a
 * file that has become part of the live recipe (storage.rules let uploaders
 * delete their own files). Runs server-side because suggesters' staged files
 * and the recipe's folder have different owners.
 */
exports.promoteSuggestionFiles = onCall(
  withAuthAndRole(['manager'], async (request, { uid }) => {
    const { suggestionId } = request.data || {};
    if (typeof suggestionId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(suggestionId)) {
      throw new HttpsError('invalid-argument', 'suggestionId must be a document id.');
    }

    const snap = await db.collection('recipe_edit_suggestions').doc(suggestionId).get();
    if (!snap.exists) throw new HttpsError('not-found', 'Suggestion not found.');
    const { recipeId, storagePaths = [] } = snap.data();
    if (typeof recipeId !== 'string' || !recipeId) {
      throw new HttpsError('failed-precondition', 'Suggestion has no recipe.');
    }

    const bucket = getStorage().bucket();
    const prefix = `suggestions/${suggestionId}/`;
    const mapping = {};
    for (const entry of storagePaths) {
      const source = entry && entry.path;
      if (typeof source !== 'string' || !source.startsWith(prefix)) continue;
      const fileName = source.slice(source.lastIndexOf('/') + 1);
      const kind = entry.type === 'media' ? 'media' : 'images';
      const target = `recipes/${recipeId}/${kind}/${fileName}`;
      const [exists] = await bucket.file(target).exists();
      if (!exists) {
        await bucket.file(source).copy(bucket.file(target));
        await bucket.file(target).setMetadata({ metadata: { uploadedBy: uid } });
      }
      mapping[source] = target;
    }
    return { mapping };
  }),
);

/**
 * The family list for sharing a private recipe: name and avatar of approved
 * family and managers, for approved family and managers only. Runs server-side
 * because `users/` is readable only by its owner and managers.
 */
exports.listFamilyMembers = onCall(
  withAuthAndRole(FAMILY_ROLES, async (request, { uid }) => {
    const snap = await db.collection('users').where('role', 'in', FAMILY_ROLES).get();
    const members = familyMembers(
      snap.docs.map((d) => ({ id: d.id, data: d.data() })),
      uid,
    );
    return { members };
  }),
);

// ---------------------------------------------------------------------------
// Recipe API tokens — managers issue,
// list and revoke personal tokens from the dashboard. Only these functions touch
// api_tokens (the rules deny clients). Never log a token or its hash.
// ---------------------------------------------------------------------------

exports.createApiToken = onCall(
  withAuthAndRole(['manager'], async (request, { uid: managerUid }) => {
    const input = apiTokens.validateCreateInput(request.data);
    if (!input.ok) throw new HttpsError('invalid-argument', input.message);
    const { uid, name, scope } = input.value;

    const owner = await db.collection('users').doc(uid).get();
    if (!owner.exists || !apiTokens.TOKEN_ROLES.includes(owner.get('role'))) {
      throw new HttpsError(
        'failed-precondition',
        'Tokens can only be issued to approved family or managers.',
      );
    }

    const tokens = db.collection(apiTokens.TOKENS_COLLECTION);
    const ref = tokens.doc();
    const token = apiTokens.generateToken();
    const record = apiTokens.tokenRecord({
      token,
      uid,
      name,
      scope,
      createdBy: managerUid,
      createdAt: Timestamp.now(),
    });
    // The per-user cap is checked inside the transaction, so two concurrent
    // creates can't both slip under it.
    await db.runTransaction(async (tx) => {
      const existing = await tx.get(tokens.where('uid', '==', uid));
      if (existing.size >= apiTokens.MAX_TOKENS_PER_USER) {
        throw new HttpsError(
          'resource-exhausted',
          `A user can have at most ${apiTokens.MAX_TOKENS_PER_USER} tokens.`,
        );
      }
      tx.set(ref, record);
    });

    // The only time the secret leaves the server.
    return { token, ...apiTokens.toPublicToken(ref.id, record) };
  }),
);

exports.listApiTokens = onCall(
  withAuthAndRole(['manager'], async () => {
    const snap = await db.collection(apiTokens.TOKENS_COLLECTION).get();
    return {
      tokens: snap.docs.map((d) => apiTokens.toPublicToken(d.id, d.data())),
      maxPerUser: apiTokens.MAX_TOKENS_PER_USER,
    };
  }),
);

exports.revokeApiToken = onCall(
  withAuthAndRole(['manager'], async (request) => {
    const tokenId = request.data?.tokenId;
    if (!apiTokens.isDocId(tokenId)) {
      throw new HttpsError('invalid-argument', 'tokenId must be a token id.');
    }
    // Revoking deletes the record; deleting a missing one is a no-op.
    await db.collection(apiTokens.TOKENS_COLLECTION).doc(tokenId).delete();
    return { revoked: tokenId };
  }),
);

// ---------------------------------------------------------------------------
// Recipe API — HTTP, authenticated by personal
// tokens; works as the token's owner through the client SDK (functions/api/).
// WEB_API_KEY: the web API key the server signs users in with (Secret Manager).
// ---------------------------------------------------------------------------

const WEB_API_KEY = defineSecret('WEB_API_KEY');

exports.recipeApi = onRequest(
  {
    secrets: IN_EMULATOR ? [] : [WEB_API_KEY],
    // A public endpoint: bound what a flood of requests can cost.
    maxInstances: 5,
    timeoutSeconds: 60,
    // Multipart bodies (≤ 30 MB) are held in memory a few times over: few requests per
    // instance, and room for them.
    memory: '1GiB',
    concurrency: 4,
  },
  (req, res) =>
    recipeApi.handleRequest(req, res, {
      db,
      auth: getAuth(),
      Timestamp,
      FieldValue,
      apiKey: IN_EMULATOR ? '' : WEB_API_KEY.value(),
    }),
);

// Tell the managers a recipe is waiting — on a new submission, and on a
// resubmission after a rejection (an update back to pending).
async function notifyManagersOfSubmission(recipeId, { resubmitted = false } = {}) {
  let recipeName = 'מתכון חדש';
  try {
    const recipeSnap = await db.collection('recipes').doc(recipeId).get();
    recipeName = recipeSnap.get('name') || recipeName;
  } catch (error) {
    console.warn(`[submissions] could not read recipe ${recipeId}:`, error);
  }

  try {
    const result = await sendNotificationToRole('manager', {
      title: resubmitted ? 'מתכון נשלח שוב לאישור' : 'מתכון חדש ממתין לאישור',
      body: recipeName,
      collapseKey: 'recipe-approval',
      url: '/dashboard',
      category: 'manager',
      data: {
        type: 'recipe-approval',
        recipeId,
      },
    });
    console.log(`[submissions] notified managers for ${recipeId}:`, result);
  } catch (error) {
    console.error(`[submissions] notification failed for ${recipeId}:`, error);
    // Don't rethrow — notification failure must not block the submission.
  }
}

/**
 * Notify managers when a recipe is submitted to the family book for approval.
 *
 * Fires on every new `recipe_submissions` document. (It used to fire on every
 * recipe create with `approved === false`; once authors keep private recipes
 * they haven't submitted, that would ping managers for every private draft.)
 *
 * One push per event for v1. Batching tracked separately.
 */
exports.onRecipeSubmitted = onDocumentCreated('recipe_submissions/{recipeId}', async (event) => {
  const submission = event.data?.data() || {};
  if (submission.status !== 'pending') return;
  await notifyManagersOfSubmission(event.params.recipeId);
});

/**
 * Notify managers when an author resubmits a rejected recipe (the submission
 * goes back to pending — an update, so onRecipeSubmitted doesn't see it).
 */
exports.onRecipeResubmitted = onDocumentUpdated('recipe_submissions/{recipeId}', async (event) => {
  const before = event.data?.before?.data() || {};
  const after = event.data?.after?.data() || {};
  if (before.status !== 'rejected' || after.status !== 'pending') return;
  await notifyManagersOfSubmission(event.params.recipeId, { resubmitted: true });
});

/**
 * Notify recipe author when a manager approves or rejects their submission.
 */
exports.onSubmissionReviewed = onDocumentUpdated('recipe_submissions/{recipeId}', async (event) => {
  const before = event.data?.before?.data() || {};
  const after = event.data?.after?.data() || {};
  if (before.status !== 'pending') return;
  if (after.status !== 'approved' && after.status !== 'rejected') return;

  const authorId = after.authorId;
  if (!authorId || authorId === after.reviewedBy) return;

  const recipeId = event.params.recipeId;
  let recipeName = after.recipeName || 'המתכון שלך';
  try {
    const snap = await db.collection('recipes').doc(recipeId).get();
    recipeName = snap.get('name') || recipeName;
  } catch {
    // fallback to submission recipeName
  }

  const isApproved = after.status === 'approved';
  const reason = typeof after.rejectionReason === 'string' ? after.rejectionReason.trim() : '';
  const body = isApproved ? recipeName : reason ? `${recipeName} — ${reason}` : recipeName;

  try {
    await sendNotificationToUsers([authorId], {
      title: isApproved ? 'המתכון שלך אושר ופורסם!' : 'המתכון שלך ממתין לתיקון',
      body,
      url: `/recipe/${encodeURIComponent(recipeId)}`,
      collapseKey: `submission-review-${recipeId}`,
      category: 'reviews',
      data: {
        type: isApproved ? 'submission-approved' : 'submission-rejected',
        recipeId,
      },
    });
  } catch (error) {
    console.error(`[submissions] author review notification failed for ${recipeId}:`, error);
  }
});

/**
 * Notify recipient when a family member shares a private recipe with them.
 */
exports.onRecipeShared = onDocumentCreated(
  'recipes/{recipeId}/shares/{recipientUid}',
  async (event) => {
    const share = event.data?.data() || {};
    const { recipeId, recipientUid } = event.params;
    const sharedByUid = share.sharedBy?.uid || share.sharedByUid || '';
    if (!recipientUid || recipientUid === sharedByUid) return;

    const sharerName = share.sharedBy?.name || 'בן משפחה';
    let recipeName = share.recipeName || 'מתכון חדש';
    try {
      const snap = await db.collection('recipes').doc(recipeId).get();
      recipeName = snap.get('name') || recipeName;
    } catch {
      // fallback
    }

    try {
      await sendNotificationToUsers([recipientUid], {
        title: `${sharerName} שיתף/ה איתך מתכון`,
        body: recipeName,
        url: `/recipe/${encodeURIComponent(recipeId)}`,
        collapseKey: `recipe-share-${recipeId}`,
        category: 'sharing',
        data: {
          type: 'recipe-shared',
          recipeId,
        },
      });
    } catch (error) {
      console.error(`[shares] share notification failed for ${recipeId}/${recipientUid}:`, error);
    }
  },
);

/**
 * Notify managers when a new recipe edit suggestion is created.
 */
exports.onEditSuggestionCreated = onDocumentCreated(
  'recipe_edit_suggestions/{suggestionId}',
  async (event) => {
    const suggestion = event.data?.data() || {};
    if (suggestion.status && suggestion.status !== 'pending') return;

    const recipeId = suggestion.recipeId || '';
    let recipeName = suggestion.recipeName || 'מתכון';
    if (recipeId) {
      try {
        const snap = await db.collection('recipes').doc(recipeId).get();
        recipeName = snap.get('name') || recipeName;
      } catch {
        // fallback
      }
    }

    try {
      await sendNotificationToRole('manager', {
        title: 'הצעת עריכה חדשה ממתינה לאישור',
        body: recipeName,
        url: '/dashboard',
        collapseKey: 'edit-suggestion-approval',
        category: 'manager',
        excludeUids: suggestion.suggestedBy ? [suggestion.suggestedBy] : [],
        data: {
          type: 'edit-suggestion-created',
          suggestionId: event.params.suggestionId,
          recipeId,
        },
      });
    } catch (error) {
      console.error(`[edit-suggestions] manager notification failed:`, error);
    }
  },
);

/**
 * Notify suggester when a manager approves or rejects their edit suggestion.
 */
exports.onEditSuggestionReviewed = onDocumentUpdated(
  'recipe_edit_suggestions/{suggestionId}',
  async (event) => {
    const before = event.data?.before?.data() || {};
    const after = event.data?.after?.data() || {};
    if (before.status !== 'pending') return;
    if (after.status !== 'approved' && after.status !== 'rejected') return;

    const suggesterUid = after.suggestedBy || after.userId || '';
    if (!suggesterUid || suggesterUid === after.reviewedBy) return;

    const recipeId = after.recipeId || '';
    let recipeName = after.recipeName || 'המתכון';
    if (recipeId) {
      try {
        const snap = await db.collection('recipes').doc(recipeId).get();
        recipeName = snap.get('name') || recipeName;
      } catch {
        // fallback
      }
    }

    const isApproved = after.status === 'approved';
    try {
      await sendNotificationToUsers([suggesterUid], {
        title: isApproved ? 'הצעת העריכה שלך אושרה!' : 'הצעת העריכה שלך לא אושרה',
        body: recipeName,
        url: recipeId ? `/recipe/${encodeURIComponent(recipeId)}` : '/my-recipes',
        collapseKey: `edit-suggestion-${event.params.suggestionId}`,
        category: 'reviews',
        data: {
          type: isApproved ? 'edit-suggestion-approved' : 'edit-suggestion-rejected',
          suggestionId: event.params.suggestionId,
          recipeId,
        },
      });
    } catch (error) {
      console.error(`[edit-suggestions] suggester notification failed:`, error);
    }
  },
);

/**
 * Notify users who explicitly opted in (`notificationPrefs.newRecipes === true`)
 * whenever a recipe is newly published to the family cookbook.
 */
exports.onRecipePublished = onDocumentWritten('recipes/{recipeId}', async (event) => {
  const before = event.data?.before?.exists ? event.data.before.data() || {} : null;
  const after = event.data?.after?.exists ? event.data.after.data() || {} : null;
  if (!after) return;

  const wasPublished = Boolean(
    before && (before.visibility === 'published' || before.approved === true),
  );
  const isPublished = after.visibility === 'published' || after.approved === true;
  if (wasPublished || !isPublished) return;

  const recipeId = event.params.recipeId;
  const recipeName = after.name || 'מתכון חדש';
  const authorId = after.authorId || after.userId || '';

  try {
    await sendNotificationToAllOptedIn('newRecipes', {
      title: 'מתכון חדש בספר המשפחתי!',
      body: recipeName,
      url: `/recipe/${encodeURIComponent(recipeId)}`,
      collapseKey: `new-recipe-${recipeId}`,
      excludeUids: authorId ? [authorId] : [],
      data: {
        type: 'new-recipe',
        recipeId,
      },
    });
  } catch (error) {
    console.error(`[recipes] new-recipe notification failed for ${recipeId}:`, error);
  }
});

/**
 * Manager-only callable to broadcast an app update / announcement push notification
 * to all users who have `announcements` enabled (on by default).
 */
exports.sendAnnouncementNotification = onCall(
  withAuthAndRole(['manager'], async (request, { uid }) => {
    const rawTitle = typeof request.data?.title === 'string' ? request.data.title.trim() : '';
    const rawBody = typeof request.data?.body === 'string' ? request.data.body.trim() : '';
    const rawUrl = typeof request.data?.url === 'string' ? request.data.url.trim() : '/home';
    const testOnly = Boolean(request.data?.testOnly);

    if (!rawTitle || rawTitle.length > 120) {
      throw new HttpsError('invalid-argument', 'Announcement title must be 1–120 characters.');
    }
    if (!rawBody || rawBody.length > 300) {
      throw new HttpsError('invalid-argument', 'Announcement body must be 1–300 characters.');
    }
    const safeUrl = rawUrl.startsWith('/') ? rawUrl : '/home';

    if (testOnly) {
      const meSnap = await db
        .collection('users')
        .doc(uid)
        .get()
        .catch(() => null);
      const meData = meSnap && meSnap.exists ? meSnap.data() : null;
      const res = await sendNotificationToUsers([uid], {
        title: interpolateNotificationTemplate(rawTitle, meData),
        body: interpolateNotificationTemplate(rawBody, meData),
        url: safeUrl,
        collapseKey: 'app-announcement-test',
        data: {
          type: 'announcement-test',
        },
      });
      return { ...res, targetedUsers: 1, testOnly: true };
    }

    const res = await sendNotificationToAllOptedIn('announcements', {
      title: rawTitle,
      body: rawBody,
      url: safeUrl,
      collapseKey: 'app-announcement',
      data: {
        type: 'announcement',
      },
    });
    return { ...res, testOnly: false };
  }),
);

// ---------------------------------------------------------------------------
// Background AI Recipe Import Jobs (`users/{uid}/import_jobs/{jobId}`)
// ---------------------------------------------------------------------------

exports.onImportJobCreated = onDocumentCreated(
  {
    document: 'users/{uid}/import_jobs/{jobId}',
    secrets: GEMINI_SECRETS,
    timeoutSeconds: 300,
    memory: '512MiB',
  },
  async (event) => {
    const job = event.data?.data() || {};
    if (job.status !== 'queued') return;
    await processImportJob(event.params.uid, event.params.jobId, {
      db,
      logFailedUrlExtraction,
    });
  },
);

exports.onImportJobRetried = onDocumentUpdated(
  {
    document: 'users/{uid}/import_jobs/{jobId}',
    secrets: GEMINI_SECRETS,
    timeoutSeconds: 300,
    memory: '512MiB',
  },
  async (event) => {
    const before = event.data?.before?.data() || {};
    const after = event.data?.after?.data() || {};
    if (before.status !== 'failed' || after.status !== 'queued') return;
    await processImportJob(event.params.uid, event.params.jobId, {
      db,
      logFailedUrlExtraction,
    });
  },
);

exports.onImportJobDeleted = onDocumentDeleted('users/{uid}/import_jobs/{jobId}', async (event) => {
  const deleted = event.data?.data() || {};
  const { uid, jobId } = event.params;
  const tempImagePaths = Array.isArray(deleted.tempImagePaths) ? [...deleted.tempImagePaths] : [];
  if (typeof deleted.coverImagePath === 'string' && deleted.coverImagePath) {
    tempImagePaths.push(deleted.coverImagePath);
  }
  if (tempImagePaths.length > 0) {
    await cleanupTempImages(uid, jobId, tempImagePaths);
  }
  await db
    .collection(SOCIAL_QUEUE_COLLECTION)
    .doc(jobId)
    .delete()
    .catch(() => {});
});

// ---------------------------------------------------------------------------
// Homelab Social Import Pull Worker Endpoints (Instagram / TikTok)
// ---------------------------------------------------------------------------

exports.socialImportPoll = onRequest(
  {
    secrets: SOCIAL_WORKER_SECRETS,
    timeoutSeconds: 30,
    memory: '256MiB',
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }
    if (!verifyWorkerToken(req, getExpectedSocialWorkerToken())) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    try {
      const claimed = await claimNextSocialJob({ db });
      if (!claimed) {
        res.status(204).end();
        return;
      }
      res.status(200).json(claimed);
    } catch (error) {
      console.error('[social-import] poll failed:', error);
      res.status(500).json({ error: 'Internal error' });
    }
  },
);

exports.socialImportSubmit = onRequest(
  {
    secrets: SOCIAL_SUBMIT_SECRETS,
    timeoutSeconds: 300,
    memory: '512MiB',
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }
    if (!verifyWorkerToken(req, getExpectedSocialWorkerToken())) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    try {
      const result = await submitSocialImportResult(req.body, {
        db,
        logFailedUrlExtraction,
      });
      res.status(200).json(result);
    } catch (error) {
      if (error.message === 'Invalid social import submission payload') {
        res.status(400).json({ error: error.message });
        return;
      }
      console.error('[social-import] submit failed:', error);
      res.status(500).json({ error: 'Internal error' });
    }
  },
);

exports.sweepSocialImportQueue = onSchedule(
  {
    schedule: 'every 2 minutes',
    timeoutSeconds: 60,
    memory: '256MiB',
  },
  async () => {
    const summary = await sweepSocialImportQueue({ db });
    if (summary.timedOutOffline || summary.requeued || summary.failedLease) {
      console.log('[social-import] sweep summary:', JSON.stringify(summary));
    }
  },
);

exports.onRecipeStepTimersSync = onDocumentWritten(
  {
    document: 'recipes/{recipeId}',
    secrets: GEMINI_SECRETS,
    timeoutSeconds: 60,
    memory: '256MiB',
  },
  async (event) => {
    const afterSnap = event.data?.after;
    if (!afterSnap || !afterSnap.exists) return;
    try {
      await syncRecipeStepTimers(afterSnap.data(), afterSnap.ref);
    } catch (err) {
      console.error(`[stepTimers] Failed to sync recipe ${event.params.recipeId}:`, err);
    }
  },
);

exports.resizeRecipeImage = onObjectFinalized(
  {
    memory: '512MiB',
    timeoutSeconds: 60,
  },
  async (event) => {
    const bucket = getStorage().bucket(event.data.bucket);
    const result = await handleRecipeImageFinalized(event.data, bucket);
    if (!result.skipped) {
      console.log(
        `[resizeRecipeImage] Generated ${result.generated.length} variants for ${event.data.name}`,
      );
    }
  },
);
