// Read-only snapshot of the PUBLISHED recipes and their photos from production (public data only).
// Usage: node promo/kit/backend/snapshot.mjs   (reads the Firebase web config from the repo's .env.production)
// Writes promo/.data/recipes.json, promo/.data/storage/<path>, promo/.data/storage-manifest.json.
import fs from 'node:fs';
import path from 'node:path';
import { DATA, REPO } from '../paths.mjs';

function readEnv(file) {
  const env = {};
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*(?:export\s+)?(VITE_FIREBASE_[A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2'); // strip one pair of quotes
  }
  return env;
}

const env = readEnv(path.join(REPO, '.env.production'));
const project = env.VITE_FIREBASE_PROJECT_ID;
const key = env.VITE_FIREBASE_API_KEY;
const bucket = env.VITE_FIREBASE_STORAGE_BUCKET;
if (!project || !key || !bucket)
  throw new Error('.env.production is missing the Firebase web config');

const conv = (v) => {
  const [t, x] = Object.entries(v)[0];
  if (t === 'integerValue') return Number(x);
  if (t === 'timestampValue') return { __ts: x };
  if (t === 'arrayValue') return (x.values || []).map(conv);
  if (t === 'mapValue')
    return Object.fromEntries(Object.entries(x.fields || {}).map(([k, y]) => [k, conv(y)]));
  if (t === 'nullValue') return null;
  return x;
};

const res = await fetch(
  `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents:runQuery?key=${key}`,
  {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'recipes' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'visibility' },
            op: 'EQUAL',
            value: { stringValue: 'published' },
          },
        },
      },
    }),
  },
);
if (!res.ok) throw new Error(`recipes query failed: ${res.status}`);
const recipes = {};
for (const row of await res.json()) {
  if (!row.document) continue;
  recipes[row.document.name.split('/').pop()] = Object.fromEntries(
    Object.entries(row.document.fields).map(([k, v]) => [k, conv(v)]),
  );
}
fs.mkdirSync(DATA, { recursive: true });
fs.writeFileSync(path.join(DATA, 'recipes.json'), JSON.stringify(recipes, null, 1));

const paths = [];
for (const r of Object.values(recipes)) {
  for (const img of r.images || []) {
    if (!img.full) continue;
    paths.push(
      img.full,
      img.full.replace(/\.[^.]+$/, '_400x400.webp'),
      img.full.replace(/\.[^.]+$/, '_1080x1080.webp'),
    );
  }
}
const ok = [];
for (const p of paths) {
  const out = path.join(DATA, 'storage', p);
  if (!fs.existsSync(out)) {
    const r = await fetch(
      `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(p)}?alt=media`,
    );
    if (!r.ok) continue;
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, Buffer.from(await r.arrayBuffer()));
  }
  ok.push(p);
}
fs.writeFileSync(path.join(DATA, 'storage-manifest.json'), JSON.stringify(ok.sort(), null, 1));
console.log(`snapshot: ${Object.keys(recipes).length} recipes, ${ok.length}/${paths.length} files`);
