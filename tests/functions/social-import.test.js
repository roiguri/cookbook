/**
 * End-to-end Firebase Emulator integration tests for the social import pull
 * queue, Firestore triggers (`onImportJobCreated`, `onImportJobRetried`,
 * `onImportJobDeleted`), and HTTP worker bridge (`socialImportPoll`,
 * `socialImportSubmit`).
 */
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { startContext, FUNCTIONS_URL } from './helpers.js';

const WORKER_TOKEN = process.env.SOCIAL_WORKER_TOKEN || 'dev-social-worker-token';
const POLL_URL = `${FUNCTIONS_URL}/socialImportPoll`;
const SUBMIT_URL = `${FUNCTIONS_URL}/socialImportSubmit`;

async function waitFor(predicate, { timeoutMs = 10000, intervalMs = 150 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await predicate();
    if (result) return result;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error('Timed out waiting for emulator condition');
}

describe('social import emulator E2E (triggers + HTTP worker bridge)', () => {
  let ctx;

  beforeAll(async () => {
    ctx = await startContext({ author: 'approved' });
  });

  beforeEach(async () => {
    await ctx.reset();
  });

  afterAll(async () => {
    await ctx?.close();
  });

  it('rejects unauthenticated or non-POST requests to socialImportPoll and socialImportSubmit', async () => {
    const getRes = await fetch(POLL_URL, { method: 'GET' });
    expect(getRes.status).toBe(405);

    const noAuth = await fetch(POLL_URL, { method: 'POST', body: '{}' });
    expect(noAuth.status).toBe(401);

    const wrongAuth = await fetch(SUBMIT_URL, {
      method: 'POST',
      headers: { Authorization: 'Bearer wrong-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId: 'j1', uid: ctx.uid.author, phase: 'error' }),
    });
    expect(wrongAuth.status).toBe(401);
  });

  it('returns 204 when social_import_queue is empty', async () => {
    const res = await fetch(POLL_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${WORKER_TOKEN}` },
    });
    expect(res.status).toBe(204);
  });

  it('enqueues Instagram job on create, claims via poll, handles error submit, retries, and cleans up on delete', async () => {
    const uid = ctx.uid.author;
    const jobId = 'ig-e2e-1';
    const sourceUrl = 'https://www.instagram.com/reel/E2E123/';

    // 1. Client creates queued Instagram import job -> triggers onImportJobCreated
    await ctx.asAdmin((db) =>
      setDoc(doc(db, 'users', uid, 'import_jobs', jobId), {
        userId: uid,
        mode: 'url',
        status: 'queued',
        sourceUrl,
        sourceDomain: 'instagram.com',
        tempImagePaths: [],
        extractedData: null,
        errorCode: null,
        errorMessage: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        completedAt: null,
      }),
    );

    // Wait for trigger to transition job to processing and create social_import_queue/{jobId}
    await waitFor(async () =>
      ctx.asAdmin(async (db) => {
        const qSnap = await getDoc(doc(db, 'social_import_queue', jobId));
        const jSnap = await getDoc(doc(db, 'users', uid, 'import_jobs', jobId));
        return qSnap.exists() && jSnap.data()?.status === 'processing';
      }),
    );

    // 2. Worker polls -> claims job with upload URLs
    const poll1 = await fetch(POLL_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${WORKER_TOKEN}` },
    });
    expect(poll1.status).toBe(200);
    const claimed = await poll1.json();
    expect(claimed.leaseToken).toEqual(expect.any(String));
    expect(claimed.leaseToken.length).toBeGreaterThan(10);
    expect(claimed).toMatchObject({
      jobId,
      uid,
      sourceUrl,
      attempt: 1,
      leaseToken: claimed.leaseToken,
      paths: {
        cover: `users/${uid}/import-temp/${jobId}/${claimed.leaseToken}/cover.jpg`,
        video: `users/${uid}/import-temp/${jobId}/${claimed.leaseToken}/video.mp4`,
      },
    });
    expect(claimed.uploadUrls.cover).toContain(encodeURIComponent(claimed.paths.cover));
    expect(claimed.uploadUrls.video).toContain(encodeURIComponent(claimed.paths.video));

    // Second poll while claimed -> 204
    const poll2 = await fetch(POLL_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${WORKER_TOKEN}` },
    });
    expect(poll2.status).toBe(204);

    // 2b. Submitting with a mismatched leaseToken returns stale and leaves job/queue intact
    const staleRes = await fetch(SUBMIT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${WORKER_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jobId,
        uid,
        phase: 'error',
        leaseToken: 'wrong-lease-token',
        canonicalUrl: sourceUrl,
        errorReason: 'login_required',
        errorDetail: 'Stale worker attempt',
      }),
    });
    expect(staleRes.status).toBe(200);
    expect(await staleRes.json()).toEqual({ status: 'stale' });
    const stillClaimed = await ctx.asAdmin((db) =>
      getDoc(doc(db, 'social_import_queue', jobId)).then((s) => s.data()),
    );
    expect(stillClaimed.status).toBe('claimed');
    expect(stillClaimed.leaseToken).toBe(claimed.leaseToken);

    // 3. Worker submits login_required error with matching leaseToken -> job marked failed, queue deleted
    const errRes = await fetch(SUBMIT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${WORKER_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        jobId,
        uid,
        phase: 'error',
        leaseToken: claimed.leaseToken,
        canonicalUrl: sourceUrl,
        errorReason: 'login_required',
        errorDetail: 'Empty media response',
      }),
    });
    expect(errRes.status).toBe(200);
    const errBody = await errRes.json();
    expect(errBody.status).toBe('failed');
    expect(errBody.errorCode).toBe('unsupported_site');

    const failedJob = await ctx.asAdmin((db) =>
      getDoc(doc(db, 'users', uid, 'import_jobs', jobId)).then((s) => s.data()),
    );
    expect(failedJob.status).toBe('failed');
    expect(failedJob.errorCode).toBe('unsupported_site');

    // 4. User retries failed job -> triggers onImportJobRetried -> re-enqueued
    await ctx.asAdmin((db) =>
      updateDoc(doc(db, 'users', uid, 'import_jobs', jobId), {
        status: 'queued',
        coverImagePath: null,
        errorCode: null,
        errorMessage: null,
        completedAt: null,
        extractedData: null,
        updatedAt: serverTimestamp(),
      }),
    );

    await waitFor(async () =>
      ctx.asAdmin(async (db) => {
        const qSnap = await getDoc(doc(db, 'social_import_queue', jobId));
        return qSnap.exists() && qSnap.data()?.status === 'pending';
      }),
    );

    // 5. User deletes active job -> triggers onImportJobDeleted -> queue ticket removed
    await ctx.asAdmin((db) => deleteDoc(doc(db, 'users', uid, 'import_jobs', jobId)));

    await waitFor(async () =>
      ctx.asAdmin(async (db) => {
        const qSnap = await getDoc(doc(db, 'social_import_queue', jobId));
        return !qSnap.exists();
      }),
    );
  });
});
