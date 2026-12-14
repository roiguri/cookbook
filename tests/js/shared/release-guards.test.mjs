import { checkVersionCodeMonotonicity } from '../../../factory/scripts/release-production-android.mjs';

describe('Production Android release guards', () => {
  test('passes when androidVersionCode is strictly greater than previous release tag', () => {
    expect(
      checkVersionCodeMonotonicity({
        currentVersionCode: 2,
        previousVersionCode: 1,
        previousTag: 'v0.9.0',
      }),
    ).toEqual({ ok: true });
  });

  test('passes when there is no previous release tag yet', () => {
    expect(
      checkVersionCodeMonotonicity({
        currentVersionCode: 1,
        previousVersionCode: null,
        previousTag: null,
      }),
    ).toEqual({ ok: true });
  });

  test('blocks equal or lower androidVersionCode', () => {
    const equal = checkVersionCodeMonotonicity({
      currentVersionCode: 1,
      previousVersionCode: 1,
      previousTag: 'v0.9.0',
    });
    expect(equal.ok).toBe(false);
    expect(equal.reason).toContain('v0.9.0');

    const lower = checkVersionCodeMonotonicity({
      currentVersionCode: 1,
      previousVersionCode: 3,
      previousTag: 'v0.9.2',
    });
    expect(lower.ok).toBe(false);
  });

  test('blocks non-positive or non-integer androidVersionCode', () => {
    expect(
      checkVersionCodeMonotonicity({
        currentVersionCode: 0,
        previousVersionCode: null,
        previousTag: null,
      }).ok,
    ).toBe(false);

    expect(
      checkVersionCodeMonotonicity({
        currentVersionCode: '2',
        previousVersionCode: 1,
        previousTag: 'v0.9.0',
      }).ok,
    ).toBe(false);
  });
});
