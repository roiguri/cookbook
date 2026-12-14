// Promo stand-in for src/js/services/_firebase/storage-service.js.
// Snapshot files are served from /__promo/storage/<path>; uploads live as data URLs in sessionStorage.
import { syncJson } from './store.js';
const manifest = new Set(syncJson('/__promo/storage-manifest.json'));
const UP = '__promo_uploads_v1';
const uploads = () => {
  try {
    return JSON.parse(sessionStorage.getItem(UP) || '{}');
  } catch {
    return {};
  }
};
const readAsDataUrl = (file) =>
  new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(file);
  });

export class StorageService {
  static async uploadFile(file, path) {
    const all = uploads();
    all[path] = await readAsDataUrl(file);
    // The resize extension would create WebP variants; reuse the original for them.
    all[path.replace(/\.[^.]+$/, '_400x400.webp')] = all[path];
    all[path.replace(/\.[^.]+$/, '_1080x1080.webp')] = all[path];
    sessionStorage.setItem(UP, JSON.stringify(all));
    return all[path];
  }
  static async getFileUrl(path) {
    if (manifest.has(path))
      return `/__promo/storage/${path.split('/').map(encodeURIComponent).join('/')}`;
    const up = uploads()[path];
    if (up) return up;
    throw new Error('Failed to get file URL');
  }
  static async deleteFile(path) {
    const all = uploads();
    delete all[path];
    sessionStorage.setItem(UP, JSON.stringify(all));
  }
  static async listFiles() {
    return { items: [], prefixes: [] };
  }
  static async getMetadata(path) {
    return { fullPath: path, customMetadata: {} };
  }
}
export const storageService = StorageService;
