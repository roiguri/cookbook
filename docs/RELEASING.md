# Release & Versioning Runbook

This document describes the end-to-end release cycle across **Web (Netlify)**, **Firebase Backend**, **Android**, and **iOS**.

---

## 1. Branching Flow

```text
feat/<topic>  ──▶  development  ──▶  staging (verify)  ──▶  main (production)
```

- Never commit feature work directly to `main`.
- Always verify changes on `staging` (Staging Web + Staging Firebase `cook-book-test-479e8` + Staging Android APK) before promoting to `main`.

---

## 2. Mobile Versioning (Single Source of Truth)

Mobile app version and build numbers live in [`apps/mobile/version.json`](../apps/mobile/version.json):

```json
{
  "version": "1.0.0",
  "androidVersionCode": 1,
  "iosBuildNumber": 1
}
```

`apps/mobile/app.config.ts` reads `version`, `android.versionCode`, and `ios.buildNumber` directly from this file, and displays `v<version>` on Production (or `v<version> (<build>) · Staging` on Staging) at the bottom of the Profile (`פרופיל`) tab.

Use the helper script to bump versions cleanly:

```bash
npm run mobile:bump -- build   # 1.0.0 (1) -> 1.0.0 (2) — hotfix / internal rebuild
npm run mobile:bump -- patch   # 1.0.0 (1) -> 1.0.1 (2) — bug-fix release
npm run mobile:bump -- minor   # 1.0.0 (1) -> 1.1.0 (2) — new feature release
```

> **Android update rule:** Every Android release distributed to devices **must** have a strictly higher `androidVersionCode` and be signed with the exact same `production.keystore` (`~/.config/cookbook-factory/production.keystore`).

---

## 3. Staging Verification Checklist

1. Merge feature branch → `development` → `staging` and push (`git push origin development staging`).
   - Netlify automatically deploys the Staging Web preview.
2. **Firebase Staging (`cook-book-test-479e8`)** — if `firestore.rules`, `storage.rules`, or `functions/` changed:
   ```bash
   npm run test:rules
   firebase deploy --project staging --only firestore:rules,storage,functions
   ```
3. **Android Staging**:
   ```bash
   npm run mobile:build:android -- --variant=staging
   adb install -r apps/mobile/android/app/build/outputs/apk/release/app-release.apk
   ```
4. **iOS (when mobile UI/native changed)**: Run the `factory-ios-validate.yml` workflow on GitHub Actions.

---

## 4. Production Release Checklist

Always follow this exact order so older mobile builds never hit missing backend endpoints or rules:

1. **Promote to `main`**:
   ```bash
   git checkout main && git merge --ff-only staging && git push origin main
   ```
   - Netlify automatically deploys Production Web (`https://cookbook.roiguri.com`).
2. **Firebase Production (`my-cook-book-67fde`)** — if rules or functions changed (deploy **before** shipping mobile builds):
   ```bash
   firebase deploy --project production --only firestore:rules,functions:<changed-functions>
   ```
   > **Backward compatibility rule:** Always expand-then-contract. Family phones may stay 1–2 builds behind for a few days, so keep backend changes additive.
3. **Bump & Tag Mobile Release (when shipping a new mobile build)**:
   ```bash
   npm run mobile:bump -- patch   # or build / minor
   git add apps/mobile/version.json apps/mobile/package.json
   git commit -m "chore(mobile): bump version to vX.Y.Z (N)"
   git tag vX.Y.Z
   git push origin main --tags
   ```
   _(Sync `development` and `staging` to `main` after tagging so version numbers stay aligned.)_
4. **Build & Distribute Production Android (`com.roiguri.cookbook`)**:
   - Local test first (does not upload):
     ```bash
     npm run mobile:release:production -- --dry-run
     ```
   - Distribute to the `family` tester group on Firebase App Distribution (requires clean `main` working tree):
     ```bash
     npm run mobile:release:production -- --notes="Short Hebrew/English release notes"
     ```
5. **iOS Production (once Apple Developer account is enabled)**:
   - Uses the exact same `apps/mobile/version.json` (`version` + `iosBuildNumber`) and git tag for TestFlight / App Store uploads.
