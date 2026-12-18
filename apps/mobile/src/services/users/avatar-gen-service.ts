import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import { callCloudFunction } from '../_firebase/functions-adapter';
import { AvatarUploadService } from './avatar-upload-service';
import { captureError } from '../logger';

export interface StyledAvatarOptions {
  headwear: string;
  outfit: string;
  color: string;
  heldItem: string;
}

export interface GeneratedAvatarResult {
  base64: string;
  mimeType: string;
  remainingToday: number;
  dailyLimit: number;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/^data:[^;]+;base64,/, '');
  const binary = globalThis.atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export const AvatarGenService = {
  /**
   * Resizes the picked local photo to <=512px JPEG and invokes the
   * `generateStyledAvatar` callable Cloud Function (approved & manager only).
   */
  async generateFromPhotoUri(
    uri: string,
    options: StyledAvatarOptions,
  ): Promise<GeneratedAvatarResult> {
    try {
      const prepared = await ImageManipulator.manipulateAsync(uri, [{ resize: { width: 512 } }], {
        compress: 0.82,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      });
      if (!prepared.base64) {
        throw new Error('לא ניתן לקרוא את התמונה שנבחרה.');
      }

      const data = await callCloudFunction<
        { image: { base64: string; mimeType: string }; options: StyledAvatarOptions },
        GeneratedAvatarResult
      >(
        'generateStyledAvatar',
        {
          image: { base64: prepared.base64, mimeType: 'image/jpeg' },
          options,
        },
        { timeoutMs: 120_000 },
      );

      if (!data?.base64) {
        throw new Error('לא התקבלה תמונה מהשרת. נסו שוב.');
      }
      return data;
    } catch (err) {
      captureError(err, { service: 'avatar-gen', op: 'generateFromPhotoUri' });
      throw err;
    }
  },

  /**
   * Resizes a generated avatar base64 image down to a crisp 256x256 PNG
   * (< 200 KB Storage rules cap) and uploads it to `user-avatars/{uid}.png`.
   */
  async uploadGeneratedAvatar(
    uid: string,
    base64: string,
    mimeType = 'image/png',
  ): Promise<string> {
    const ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : 'png';
    const tmpUri = `${FileSystem.cacheDirectory}cookbook-styled-avatar-${Date.now()}.${ext}`;
    try {
      await FileSystem.writeAsStringAsync(tmpUri, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });

      // Resize to 256x256 PNG so it stays comfortably under the 200 KB Storage rule
      const resized = await ImageManipulator.manipulateAsync(
        tmpUri,
        [{ resize: { width: 256, height: 256 } }],
        {
          format: ImageManipulator.SaveFormat.PNG,
          base64: true,
        },
      );
      if (!resized.base64) {
        throw new Error('עיבוד האווטאר לשמירה נכשל.');
      }

      const bytes = base64ToUint8Array(resized.base64);
      return await AvatarUploadService.uploadAvatarPng(uid, bytes);
    } catch (err) {
      captureError(err, { service: 'avatar-gen', op: 'uploadGeneratedAvatar', uid });
      throw err;
    } finally {
      await FileSystem.deleteAsync(tmpUri, { idempotent: true }).catch(() => {});
    }
  },
};
