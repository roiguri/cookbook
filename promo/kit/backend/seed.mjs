// Builds promo/.data/seed.json: the snapshot's recipes plus the demo accounts.
// The demo cook has an illustrated avatar and a placeholder name — no real people on screen.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../paths.mjs';

const recipes = JSON.parse(fs.readFileSync(path.join(DATA, 'recipes.json'), 'utf8'));
const created = { __ts: '2025-01-01T10:00:00Z' };
const seed = {
  recipes,
  users: {
    'promo-demo-user': {
      role: 'approved',
      displayName: 'נועה',
      email: 'noa@example.com',
      avatarUrl: '/__promo/avatar.png',
      favorites: [],
      createdAt: created,
    },
    'promo-manager': {
      role: 'manager',
      displayName: 'מנהל הספר',
      email: 'manager@example.com',
      favorites: [],
      createdAt: created,
    },
  },
};
fs.writeFileSync(path.join(DATA, 'seed.json'), JSON.stringify(seed));
console.log(`seed: ${Object.keys(recipes).length} recipes, 2 demo users`);
