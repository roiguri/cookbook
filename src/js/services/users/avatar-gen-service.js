import { getFunctions, httpsCallable } from 'firebase/functions';
import { getFirebaseApp } from '../_firebase/firebase-service.js';

/**
 * Resizes a File/Blob or data URL to a target square/max dimension via `<canvas>`.
 * @param {Blob|string} source
 * @param {{ maxSize: number, mimeType: string, quality?: number, squareCrop?: boolean }} opts
 * @returns {Promise<{ blob: Blob, base64: string, mimeType: string }>}
 */
async function canvasResize(source, { maxSize, mimeType, quality = 0.85, squareCrop = false }) {
  const objectUrl = typeof source === 'string' ? source : URL.createObjectURL(source);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('לא ניתן לקרוא את התמונה שנבחרה.'));
      el.src = objectUrl;
    });

    const sw = img.naturalWidth || img.width;
    const sh = img.naturalHeight || img.height;
    let sx = 0;
    let sy = 0;
    let sWidth = sw;
    let sHeight = sh;
    let dw = sw;
    let dh = sh;

    if (squareCrop) {
      const side = Math.min(sw, sh);
      sx = Math.floor((sw - side) / 2);
      sy = Math.floor((sh - side) / 2);
      sWidth = side;
      sHeight = side;
      dw = maxSize;
      dh = maxSize;
    } else if (Math.max(sw, sh) > maxSize) {
      const ratio = maxSize / Math.max(sw, sh);
      dw = Math.round(sw * ratio);
      dh = Math.round(sh * ratio);
    }

    const canvas = document.createElement('canvas');
    canvas.width = dw;
    canvas.height = dh;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, dw, dh);

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('עיבוד התמונה נכשל.'))),
        mimeType,
        quality,
      );
    });
    const dataUrl = canvas.toDataURL(mimeType, quality);
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    return { blob, base64, mimeType };
  } finally {
    if (typeof source !== 'string') URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Calls the `generateStyledAvatar` callable Cloud Function (approved & manager users).
 * @param {{ file: File, options: { chefHat: boolean, apronColor: string, heldItem: string } }} params
 */
export async function generateStyledAvatarFromFile({ file, options }) {
  const { base64, mimeType } = await canvasResize(file, {
    maxSize: 512,
    mimeType: 'image/jpeg',
    quality: 0.82,
    squareCrop: false,
  });

  const fns = getFunctions(getFirebaseApp());
  const fn = httpsCallable(fns, 'generateStyledAvatar', { timeout: 120_000 });
  const result = await fn({
    image: { base64, mimeType },
    options,
  });

  if (!result?.data?.base64) {
    throw new Error('לא התקבלה תמונה מהשרת. נסו שוב.');
  }
  return result.data;
}

/**
 * Resizes a generated avatar base64 image down to a 256x256 PNG Blob (< 200 KB Storage rule).
 * @param {string} base64
 * @param {string} [mimeType]
 * @returns {Promise<Blob>}
 */
export async function generatedAvatarToPngBlob(base64, mimeType = 'image/png') {
  const dataUrl = `data:${mimeType};base64,${base64}`;
  const { blob } = await canvasResize(dataUrl, {
    maxSize: 256,
    mimeType: 'image/png',
    squareCrop: true,
  });
  return blob;
}
