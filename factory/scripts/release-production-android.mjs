/**
 * Local Zero-EAS Production Android Release Pipeline (Family-Private Distribution).
 *
 * 1. Verifies `apps/mobile/config/production/google-services.json` targets
 *    Production Firebase (`my-cook-book-67fde`, package `com.roiguri.cookbook`).
 * 2. Builds & signs `com.roiguri.cookbook` APK locally via Gradle using
 *    `PROD_KEYSTORE_PATH` from `~/.config/cookbook-factory/env`.
 * 3. Verifies APK signature via Android SDK `apksigner`.
 * 4. Distributes privately via `firebase appdistribution:distribute` to the
 *    `family` tester group on `my-cook-book-67fde` (skipped when `--dry-run` is passed).
 *
 * Usage:
 *   node factory/scripts/release-production-android.mjs [--notes="..."] [--groups=family] [--dry-run] [--skip-build] [--out-apk=<path>]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PROD_PROJECT = 'my-cook-book-67fde';
const STAGING_PROJECT = 'cook-book-test-479e8';
const PROD_GOOGLE_SERVICES = path.join(ROOT, 'apps/mobile/config/production/google-services.json');

function loadFactoryEnv() {
  const envFile = path.join(os.homedir(), '.config/cookbook-factory/env');
  const out = {};
  if (fs.existsSync(envFile)) {
    const res = spawnSync('bash', ['-lc', `set -a; source "${envFile}" >/dev/null 2>&1; env -0`], {
      encoding: 'utf8',
      maxBuffer: 4 * 1024 * 1024,
    });
    if (res.status === 0 && res.stdout) {
      for (const entry of res.stdout.split('\0')) {
        const eq = entry.indexOf('=');
        if (eq > 0) out[entry.slice(0, eq)] = entry.slice(eq + 1);
      }
    }
  }
  return { ...out, ...process.env };
}

function findApksigner(androidSdk) {
  const buildToolsDir = path.join(androidSdk, 'build-tools');
  if (!fs.existsSync(buildToolsDir)) return null;
  const versions = fs.readdirSync(buildToolsDir).sort().reverse();
  for (const v of versions) {
    const candidate = path.join(buildToolsDir, v, 'apksigner');
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function main() {
  const env = loadFactoryEnv();
  const dryRun = process.argv.includes('--dry-run');
  const skipBuild = process.argv.includes('--skip-build');
  const notes =
    process.argv.find((a) => a.startsWith('--notes='))?.slice('--notes='.length) ||
    'Cookbook Android production release';
  const groups =
    process.argv.find((a) => a.startsWith('--groups='))?.slice('--groups='.length) || 'family';
  const outApk =
    process.argv.find((a) => a.startsWith('--out-apk='))?.slice('--out-apk='.length) ||
    path.join(ROOT, 'factory/runs/latest-production/cookbook-production.apk');

  // Guard: Real production distribution must come from a clean `main` commit
  if (!dryRun) {
    const branch = (
      spawnSync('git', ['branch', '--show-current'], { cwd: ROOT, encoding: 'utf8' }).stdout || ''
    ).trim();
    if (branch !== 'main') {
      console.error(
        `[release-production] Refusing to distribute from branch "${branch}". Switch to clean "main" first (or pass --dry-run).`,
      );
      process.exit(1);
    }
    const dirty = (
      spawnSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).stdout || ''
    ).trim();
    if (dirty) {
      console.error(
        '[release-production] Working tree has uncommitted changes. Commit or stash before distributing (or pass --dry-run).',
      );
      process.exit(1);
    }
  }

  if (!fs.existsSync(PROD_GOOGLE_SERVICES)) {
    console.error(`[release-production] Missing ${PROD_GOOGLE_SERVICES}`);
    process.exit(1);
  }
  const gsRaw = fs.readFileSync(PROD_GOOGLE_SERVICES, 'utf8');
  if (!gsRaw.includes(PROD_PROJECT) || gsRaw.includes(STAGING_PROJECT)) {
    console.error(
      `[release-production] Production google-services.json must target ${PROD_PROJECT} and never ${STAGING_PROJECT}.`,
    );
    process.exit(1);
  }

  if (skipBuild) {
    if (!fs.existsSync(outApk)) {
      console.error(`[release-production] --skip-build specified but APK not found at ${outApk}`);
      process.exit(1);
    }
    console.log(`[release-production] --skip-build enabled: reusing existing APK at ${outApk}`);
  } else {
    console.log('[release-production] Building locally signed production Android APK...');
    const buildRes = spawnSync(
      'node',
      ['factory/scripts/build-android-local.mjs', '--variant=production', `--out-apk=${outApk}`],
      { cwd: ROOT, env, stdio: 'inherit' },
    );
    if (buildRes.status !== 0) process.exit(buildRes.status || 1);
  }

  const androidSdk =
    env.ANDROID_HOME || env.ANDROID_SDK_ROOT || path.join(os.homedir(), 'Android/Sdk');
  const apksigner = findApksigner(androidSdk);
  if (apksigner) {
    console.log('[release-production] Verifying APK signing certificate...');
    const verify = spawnSync(apksigner, ['verify', '--print-certs', outApk], {
      cwd: ROOT,
      env,
      encoding: 'utf8',
    });
    if (verify.status !== 0) {
      console.error('[release-production] APK signature verification failed:', verify.stderr);
      process.exit(1);
    }
    const shaLine = (verify.stdout || '')
      .split('\n')
      .find((l) => l.includes('SHA-256 digest'))
      ?.trim();
    console.log(`[release-production] Signature verified: ${shaLine || 'OK'}`);
  }

  // Verify embedded assets/app.config points strictly to production Firebase
  const cfgCheck = spawnSync('unzip', ['-p', outApk, 'assets/app.config'], {
    cwd: ROOT,
    env,
    encoding: 'utf8',
  });
  if (
    cfgCheck.status !== 0 ||
    !cfgCheck.stdout.includes(`"projectId":"${PROD_PROJECT}"`) ||
    !cfgCheck.stdout.includes('"appVariant":"production"') ||
    !cfgCheck.stdout.includes('"useDtu":false')
  ) {
    console.error(
      `[release-production] Embedded assets/app.config does not target ${PROD_PROJECT} production!`,
    );
    process.exit(1);
  }
  console.log(`[release-production] Embedded app.config verified (${PROD_PROJECT}, useDtu=false).`);

  if (dryRun) {
    console.log(
      `[release-production] --dry-run enabled: verified signed production APK at ${outApk} (${(fs.statSync(outApk).size / (1024 * 1024)).toFixed(1)} MB) without uploading.`,
    );
    return;
  }

  const appId = env.PROD_FIREBASE_ANDROID_APP_ID || '';
  if (!appId) {
    console.error(
      '[release-production] PROD_FIREBASE_ANDROID_APP_ID is required in ~/.config/cookbook-factory/env.',
    );
    process.exit(1);
  }

  console.log(
    `[release-production] Distributing ${outApk} to Firebase App Distribution (${PROD_PROJECT}, groups=${groups})...`,
  );
  const distRes = spawnSync(
    'firebase',
    [
      'appdistribution:distribute',
      outApk,
      '--app',
      appId,
      '--project',
      PROD_PROJECT,
      '--groups',
      groups,
      '--release-notes',
      notes,
    ],
    { cwd: ROOT, env, stdio: 'inherit' },
  );
  if (distRes.status !== 0) process.exit(distRes.status || 1);

  console.log(
    `[release-production] Production Android APK successfully built, signed, verified, and distributed to "${groups}" on ${PROD_PROJECT}.`,
  );
}

main();
