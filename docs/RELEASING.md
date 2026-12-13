# Release & Versioning Runbook

This document describes the end-to-end 3-stage development and release cycle across **Web (Netlify)**, **Firebase Backend**, **Android**, and **iOS**.

---

## 1. 3-Stage Branching & Gate Flow

```text
feat/* ──(many PRs)──▶ development ──(1 RC PR)──▶ staging ──(1 release PR)──▶ main
```

- **Never commit feature work directly to `main`.**
- **`development` is the batching branch**: merge multiple feature/fix PRs here with zero Netlify deploy cost and zero macOS CI cost.
- **`staging` is the release-candidate (RC) gate**: promote `development` → `staging` once per batch to verify Web, Firebase Staging (`cook-book-test-479e8`), Android Staging APK, and iOS Simulator smoke before touching `main`.
- **`main` is Production**: promotes `staging` → `main`, deploys Production Web + Firebase (`my-cook-book-67fde`), and distributes signed Production Android builds to the `family` group.

---

## 2. Automated & Manual Gates by Stage

| Stage                                | Automated Gates                                                                                                                                                                                                                                                      | Manual / Conditional Gates                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **PR → `development`**               | **GitHub Actions CI** (`.github/workflows/ci.yml`): `check:tokens`, `lint`, `npm test` (Jest + mobile architecture guard), `apps/mobile` `tsc --noEmit`, Vite build.<br>**Local pre-commit**: Prettier, ESLint, conditional mobile `tsc --noEmit`, Jest, Vite build. | If `firestore.rules` / `storage.rules` / `functions/` changed: run `npm run test:rules` and/or `npm run test:functions`.<br>Fast local verification on Web (`npm run dev`) or Staging APK.                                                                                                                                                                                                   |
| **RC PR: `development` → `staging`** | GitHub Actions CI + **Netlify Staging Web deploy** (auto-skipped by `netlify.toml` `[build] ignore` when only `apps/mobile/`, `factory/`, or `docs/` changed).                                                                                                       | 1. **Firebase Staging (`cook-book-test-479e8`)**: deploy rules/functions if changed.<br>2. **Android Staging**: `npm run mobile:build:android -- --variant=staging` + verify on Pixel (and `npm run mobile:smoke:android` for larger changes).<br>3. **iOS**: trigger GitHub Actions **`factory-ios-validate.yml`** (`suite: smoke`) once per RC when `apps/mobile/` or `packages/` changed. |
| **Promotion PR: `staging` → `main`** | GitHub Actions CI + **Netlify Production Web deploy** (auto-skipped if mobile-only) + `auto-close-on-main.yml`.                                                                                                                                                      | Follow the exact **Production Release Order** below.                                                                                                                                                                                                                                                                                                                                         |

---

## 3. Mobile Versioning (Single Source of Truth)

Mobile app version and build numbers live in [`apps/mobile/version.json`](../apps/mobile/version.json):

```json
{
  "version": "0.9.0",
  "androidVersionCode": 1,
  "iosBuildNumber": 1
}
```

`apps/mobile/app.config.ts` reads `version`, `android.versionCode`, and `ios.buildNumber` directly from this file, and displays `v<version>` on Production (or `v<version> (<build>) · Staging` on Staging) at the bottom of the Profile (`פרופיל`) tab.

Use the helper script to bump versions cleanly:

```bash
npm run mobile:bump -- build   # 0.9.0 (1) -> 0.9.0 (2) — hotfix / internal rebuild
npm run mobile:bump -- patch   # 0.9.0 (1) -> 0.9.1 (2) — bug-fix release
npm run mobile:bump -- minor   # 0.9.0 (1) -> 0.10.0 (2) — new feature release
```

> **Android update rule:** Every Android release distributed to devices **must** have a strictly higher `androidVersionCode` and be signed with the exact same `production.keystore` (`~/.config/cookbook-factory/production.keystore`).

---

## 4. Production Release Order

Always follow this exact order so older mobile builds never hit missing backend endpoints or rules:

1. **Promote to `main`**:
   - Merge the `staging` → `main` PR (or fast-forward `main` to `staging` and push).
   - Netlify automatically deploys Production Web (`https://cookbook.roiguri.com`) if Web files changed.
2. **Firebase Production (`my-cook-book-67fde`)** — if rules or functions changed (deploy **before** shipping mobile builds):
   ```bash
   npm run test:rules
   firebase deploy --project production --only firestore:rules,functions:<changed-functions>
   ```
   > **Backward compatibility rule:** Always expand-then-contract. Family phones may stay 1–2 builds behind for a few days, so keep Firestore schema and Cloud Functions changes additive.
3. **Bump & Tag Mobile Release (when shipping a new mobile build)**:
   ```bash
   npm run mobile:bump -- patch   # or build / minor
   git add apps/mobile/version.json apps/mobile/package.json
   git commit -m "chore(mobile): bump version to vX.Y.Z (N)"
   git tag -a vX.Y.Z -m "Cookbook vX.Y.Z"
   git push origin main --tags
   ```
   _(Sync `staging` and `development` to `main` after tagging so version numbers stay aligned.)_
4. **Build, Verify & Distribute Production Android (`com.roiguri.cookbook`)**:
   - Local signed build + verification first (does not upload):
     ```bash
     npm run mobile:release:production -- --dry-run
     adb install -r factory/runs/latest-production/cookbook-production.apk
     ```
   - Once verified on Pixel, distribute that exact verified APK to the `family` group on Firebase App Distribution (requires clean `main` working tree):
     ```bash
     npm run mobile:release:production -- --skip-build --notes="Cookbook vX.Y.Z — ..."
     ```
     _(Omit `--skip-build` to build and distribute in one step.)_
5. **Announce to Family**:
   - Send an optional push via **Manager Dashboard → שליחת הודעה למשתמשים** (using **שלח בדיקה אליי** first!).
