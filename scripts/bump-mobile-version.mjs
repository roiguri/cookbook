/**
 * Mobile version bumper — single source of truth for Android & iOS releases.
 *
 * Updates `apps/mobile/version.json` and `apps/mobile/package.json`:
 *   npm run mobile:bump -- build   # 1.0.0 (1) -> 1.0.0 (2)
 *   npm run mobile:bump -- patch   # 1.0.0 (1) -> 1.0.1 (2)
 *   npm run mobile:bump -- minor   # 1.0.0 (1) -> 1.1.0 (2)
 *   npm run mobile:bump -- major   # 1.0.0 (1) -> 2.0.0 (2)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VALID_KINDS = new Set(['build', 'patch', 'minor', 'major']);

export function bumpVersionData(current, kind = 'build') {
  if (!VALID_KINDS.has(kind)) {
    throw new Error(`Invalid bump kind "${kind}". Use build, patch, minor, or major.`);
  }
  const match = String(current?.version || '1.0.0').match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) {
    throw new Error(`Invalid semver version "${current?.version}". Expected X.Y.Z.`);
  }
  let major = Number(match[1]);
  let minor = Number(match[2]);
  let patch = Number(match[3]);

  if (kind === 'major') {
    major += 1;
    minor = 0;
    patch = 0;
  } else if (kind === 'minor') {
    minor += 1;
    patch = 0;
  } else if (kind === 'patch') {
    patch += 1;
  }

  const nextAndroid = Math.max(1, Number(current?.androidVersionCode || 0) + 1);
  const nextIos = Math.max(1, Number(current?.iosBuildNumber || 0) + 1);

  return {
    version: `${major}.${minor}.${patch}`,
    androidVersionCode: nextAndroid,
    iosBuildNumber: nextIos,
  };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const versionPath = path.join(ROOT, 'apps/mobile/version.json');
  const mobilePkgPath = path.join(ROOT, 'apps/mobile/package.json');
  const kind = (process.argv[2] || 'build').trim().toLowerCase();

  const current = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
  const next = bumpVersionData(current, kind);

  fs.writeFileSync(versionPath, `${JSON.stringify(next, null, 2)}\n`, 'utf8');

  if (fs.existsSync(mobilePkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(mobilePkgPath, 'utf8'));
    pkg.version = next.version;
    fs.writeFileSync(mobilePkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
  }

  console.log(
    `Bumped mobile version (${kind}): ${current.version} (${current.androidVersionCode}) -> ${next.version} (${next.androidVersionCode})`,
  );
}
