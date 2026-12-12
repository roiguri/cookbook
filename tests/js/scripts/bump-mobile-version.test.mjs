import { bumpVersionData } from '../../../scripts/bump-mobile-version.mjs';

describe('bumpVersionData', () => {
  const base = { version: '1.0.0', androidVersionCode: 1, iosBuildNumber: 1 };

  test('bumps build numbers only for build kind', () => {
    expect(bumpVersionData(base, 'build')).toEqual({
      version: '1.0.0',
      androidVersionCode: 2,
      iosBuildNumber: 2,
    });
  });

  test('bumps patch version and build numbers', () => {
    expect(bumpVersionData(base, 'patch')).toEqual({
      version: '1.0.1',
      androidVersionCode: 2,
      iosBuildNumber: 2,
    });
  });

  test('bumps minor version, resets patch, and increments build numbers', () => {
    expect(
      bumpVersionData({ version: '1.2.4', androidVersionCode: 7, iosBuildNumber: 7 }, 'minor'),
    ).toEqual({
      version: '1.3.0',
      androidVersionCode: 8,
      iosBuildNumber: 8,
    });
  });

  test('bumps major version, resets minor/patch, and increments build numbers', () => {
    expect(
      bumpVersionData({ version: '1.2.4', androidVersionCode: 7, iosBuildNumber: 7 }, 'major'),
    ).toEqual({
      version: '2.0.0',
      androidVersionCode: 8,
      iosBuildNumber: 8,
    });
  });

  test('rejects unknown bump kinds and invalid semver', () => {
    expect(() => bumpVersionData(base, 'invalid')).toThrow(/Invalid bump kind/);
    expect(() =>
      bumpVersionData({ version: '1.0', androidVersionCode: 1, iosBuildNumber: 1 }, 'patch'),
    ).toThrow(/Invalid semver/);
  });
});
