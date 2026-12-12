import { callCloudFunction } from '../_firebase/functions-adapter';
import { captureError } from '../logger';

export interface SendAnnouncementInput {
  title: string;
  body: string;
  url?: string;
  testOnly?: boolean;
}

export interface SendAnnouncementResult {
  sent: number;
  failed: number;
  testOnly: boolean;
}

export const AnnouncementService = {
  async send(input: SendAnnouncementInput): Promise<SendAnnouncementResult> {
    try {
      return await callCloudFunction<SendAnnouncementInput, SendAnnouncementResult>(
        'sendAnnouncementNotification',
        {
          title: input.title.trim(),
          body: input.body.trim(),
          url: input.url?.trim() || '/home',
          testOnly: Boolean(input.testOnly),
        },
        { timeoutMs: 60_000 },
      );
    } catch (err) {
      captureError(err, {
        service: 'announcement',
        op: 'send',
        testOnly: Boolean(input.testOnly),
      });
      throw err;
    }
  },
};
