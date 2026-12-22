#!/usr/bin/env node
// =============================================================================
// Release 5 cleanup (#390) - Remove legacy migration fields and Storage trees
//
// Safe by design:
//   1. Scans every `recipes` doc to verify ZERO live references to `img/recipes/`
//      or `recipes/*/media-instructions/`. Aborts immediately if any reference is found.
//   2. Dry-run by default: reports exact counts of Firestore fields and Storage
//      files that would be deleted without modifying anything.
//   3. With `--apply`:
//      - Strips legacy unused fields from `recipes` (`approved`, `userId`,
//        `allowImageSuggestions`, `pendingImages`, `pendingImage`, `toDelete`,
//        `image`, `cookingTime`) and `publishedId` from `recipe_submissions`.
//      - Deletes all unreferenced files under `img/recipes/` and
//        `recipes/*/media-instructions/` in Cloud Storage.
//
// Usage (from repo root; uses gcloud application-default credentials):
//   node scripts/migrations/006-release5-cleanup.mjs --project staging
//   node scripts/migrations/006-release5-cleanup.mjs --project staging --apply
//   node scripts/migrations/006-release5-cleanup.mjs --project production
//   node scripts/migrations/006-release5-cleanup.mjs --project production --apply
// =============================================================================
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

const LEGACY_RECIPE_FIELDS = [
  'approved',
  'userId',
  'allowImageSuggestions',
  'pendingImages',
  'pendingImage',
  'toDelete',
  'image',
  'cookingTime',
];

const LEGACY_SUBMISSION_FIELDS = ['publishedId'];

const args = process.argv.slice(2);
const projectIdx = args.indexOf('--project');
const alias = projectIdx >= 0 ? args[projectIdx + 1] : null;
const APPLY = args.includes('--apply');

if (!alias || alias.startsWith('--')) {
  console.error('Usage: 006-release5-cleanup.mjs --project <staging|production> [--apply]');
  process.exit(2);
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const projects = JSON.parse(readFileSync(join(root, '.firebaserc'), 'utf8')).projects;
const projectId = projects[alias];
if (!projectId) {
  console.error(`Unknown .firebaserc alias: ${alias}`);
  process.exit(2);
}

initializeApp({ projectId });
const db = getFirestore();
const storage = getStorage();

async function resolveBucket() {
  for (const name of [`${projectId}.appspot.com`, `${projectId}.firebasestorage.app`]) {
    try {
      const b = storage.bucket(name);
      const [exists] = await b.exists();
      if (exists) return b;
    } catch {
      // try next bucket name
    }
  }
  throw new Error(`Could not locate Storage bucket for project ${projectId}`);
}

async function main() {
  console.log(
    `\n=== Release 5 Cleanup (${alias}: ${projectId}) [${APPLY ? 'APPLY' : 'DRY RUN'}] ===`,
  );

  // 1. Audit Firestore recipes and verify ZERO references to legacy Storage trees
  const recipesSnap = await db.collection('recipes').get();
  const liveLegacyRefs = [];
  const recipeUpdates = [];
  const fieldCounts = Object.fromEntries(LEGACY_RECIPE_FIELDS.map((k) => [k, 0]));

  for (const doc of recipesSnap.docs) {
    const data = doc.data();

    if (Array.isArray(data.images)) {
      for (const img of data.images) {
        const candidates =
          typeof img === 'string'
            ? [img]
            : [img?.full, img?.url, img?.originalBackup].filter(Boolean);
        for (const p of candidates) {
          if (String(p).includes('img/recipes/')) {
            liveLegacyRefs.push({ recipeId: doc.id, path: p });
          }
        }
      }
    }
    if (Array.isArray(data.mediaInstructions)) {
      for (const m of data.mediaInstructions) {
        if (m?.path && String(m.path).includes('media-instructions/')) {
          liveLegacyRefs.push({ recipeId: doc.id, path: m.path });
        }
      }
    }

    const patch = {};
    for (const field of LEGACY_RECIPE_FIELDS) {
      if (field in data) {
        fieldCounts[field]++;
        patch[field] = FieldValue.delete();
      }
    }
    if (Object.keys(patch).length > 0) {
      recipeUpdates.push({ ref: doc.ref, id: doc.id, patch });
    }
  }

  if (liveLegacyRefs.length > 0) {
    console.error('ABORTING: Found live Firestore references to legacy Storage paths:');
    console.error(liveLegacyRefs.slice(0, 20));
    process.exit(1);
  }

  // 2. Audit recipe_submissions for legacy publishedId
  const subsSnap = await db.collection('recipe_submissions').get();
  const subUpdates = [];
  for (const doc of subsSnap.docs) {
    const data = doc.data();
    const patch = {};
    for (const field of LEGACY_SUBMISSION_FIELDS) {
      if (field in data) patch[field] = FieldValue.delete();
    }
    if (Object.keys(patch).length > 0) {
      subUpdates.push({ ref: doc.ref, id: doc.id, patch });
    }
  }

  // 3. Scan Storage for legacy trees
  const bucket = await resolveBucket();
  const [oldImgFiles] = await bucket.getFiles({ prefix: 'img/recipes/' });
  const [recipeFiles] = await bucket.getFiles({ prefix: 'recipes/' });
  const oldMediaFiles = recipeFiles.filter((f) => f.name.includes('/media-instructions/'));

  console.log(`Live legacy Storage references in Firestore: 0 (safe to proceed)`);
  console.log(`Recipes to clean: ${recipeUpdates.length} / ${recipesSnap.size}`);
  console.log(`Legacy recipe field counts:`, fieldCounts);
  console.log(`Submissions to clean (publishedId): ${subUpdates.length} / ${subsSnap.size}`);
  console.log(`Storage bucket: ${bucket.name}`);
  console.log(`  img/recipes/ files to delete: ${oldImgFiles.length}`);
  console.log(`  recipes/*/media-instructions/ files to delete: ${oldMediaFiles.length}`);

  if (!APPLY) {
    console.log('\nDry run complete. Re-run with --apply to execute cleanup.');
    return;
  }

  // 4. Apply Firestore deletes in batches of 400
  const allUpdates = [...recipeUpdates, ...subUpdates];
  for (let i = 0; i < allUpdates.length; i += 400) {
    const batch = db.batch();
    for (const item of allUpdates.slice(i, i + 400)) {
      batch.update(item.ref, item.patch);
    }
    await batch.commit();
  }
  console.log(
    `Cleaned legacy fields from ${recipeUpdates.length} recipes and ${subUpdates.length} submissions.`,
  );

  // 5. Delete legacy Storage files in chunks of 20
  const filesToDelete = [...oldImgFiles, ...oldMediaFiles];
  let deleted = 0;
  for (let i = 0; i < filesToDelete.length; i += 20) {
    await Promise.all(
      filesToDelete.slice(i, i + 20).map(async (f) => {
        await f.delete({ ignoreNotFound: true });
        deleted++;
      }),
    );
  }
  console.log(`Deleted ${deleted} legacy Storage files.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
