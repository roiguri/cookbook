// src/js/services/admin/announcement-service.js

import { getFunctions, httpsCallable } from 'firebase/functions';
import { getFirebaseApp } from '../_firebase/firebase-service.js';

export class AnnouncementService {
  /**
   * Sends a manager announcement push notification (or test-only preview to self).
   *
   * @param {{ title: string, body: string, url?: string, testOnly?: boolean }} input
   * @returns {Promise<{ sent: number, failed: number, testOnly: boolean }>}
   */
  static async send({ title, body, url = '/home', testOnly = false }) {
    const fn = httpsCallable(getFunctions(getFirebaseApp()), 'sendAnnouncementNotification');
    const { data } = await fn({
      title: String(title || '').trim(),
      body: String(body || '').trim(),
      url: String(url || '/home').trim() || '/home',
      testOnly: Boolean(testOnly),
    });
    return data;
  }
}
