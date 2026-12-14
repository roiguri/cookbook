// The real app, with its Firebase layer swapped for the in-memory fakes in ./mocks.
// Run from the repo root: npx vite --config promo/kit/backend/vite.config.mjs   (port 5199)
import fs from 'node:fs';
import path from 'node:path';
import baseConfig from '../../../vite.config.js';
import { ASSETS, DATA, PORT, REPO } from '../paths.mjs';

const MOCKS = path.join(path.dirname(new URL(import.meta.url).pathname), 'mocks');
const SERVICES = path.join(REPO, 'src/js/services/_firebase');
const files = {
  [path.join(SERVICES, 'firebase-service.js')]: path.join(MOCKS, 'firebase-service.js'),
  [path.join(SERVICES, 'firestore-service.js')]: path.join(MOCKS, 'firestore-service.js'),
  [path.join(SERVICES, 'storage-service.js')]: path.join(MOCKS, 'storage-service.js'),
};
const bare = {
  'firebase/firestore': path.join(MOCKS, 'firebase-firestore.js'),
  'firebase/auth': path.join(MOCKS, 'firebase-auth.js'),
  'firebase/functions': path.join(MOCKS, 'firebase-functions.js'),
  'firebase/messaging': path.join(MOCKS, 'firebase-messaging.js'),
};

function promoMocks() {
  return {
    name: 'promo-mocks',
    enforce: 'pre',
    resolveId(source, importer) {
      if (bare[source] && !(importer || '').startsWith(MOCKS)) return bare[source];
      if (importer && source.startsWith('.')) {
        const abs = path.resolve(path.dirname(importer.split('?')[0]), source);
        if (files[abs]) return files[abs];
      }
      return null;
    },
  };
}

// Serves /__promo/*: the seed and snapshot photos (.data), AI fixtures (.assets/functions), the avatar.
function promoFiles() {
  const map = (url) => {
    const p = decodeURIComponent(url.split('?')[0].replace(/^\/__promo\//, ''));
    if (p === 'avatar.png') return path.join(path.dirname(MOCKS), 'avatar.png');
    if (p.startsWith('functions/')) return path.join(ASSETS, p);
    return path.join(DATA, p);
  };
  const types = {
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.mp4': 'video/mp4',
  };
  return {
    name: 'promo-files',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url.startsWith('/__promo/')) return next();
        const file = map(req.url);
        if (!file.startsWith(DATA) && !file.startsWith(ASSETS) && !file.endsWith('avatar.png'))
          return next();
        if (!fs.existsSync(file)) {
          res.statusCode = 404;
          return res.end();
        }
        res.setHeader(
          'Content-Type',
          types[path.extname(file).toLowerCase()] || 'application/octet-stream',
        );
        fs.createReadStream(file).pipe(res);
      });
    },
  };
}

export default async (env) => {
  const base = typeof baseConfig === 'function' ? await baseConfig(env) : baseConfig;
  return {
    ...base,
    root: REPO,
    plugins: [promoMocks(), promoFiles(), ...(base.plugins || [])],
    server: {
      ...(base.server || {}),
      port: PORT,
      strictPort: true,
      // Editing films, the recorder or the edit must not reload the app mid-take (only the mocks matter).
      watch: {
        ignored: [
          '**/promo/films/**',
          '**/promo/kit/recorder/**',
          '**/promo/kit/video/**',
          '**/promo/.*/**',
          '**/promo/out/**',
          '**/promo/node_modules/**',
        ],
      },
    },
    optimizeDeps: { ...(base.optimizeDeps || {}), exclude: ['firebase', '@firebase/firestore'] },
  };
};
