# CLAUDE.md

This file provides guidance to coding agents and contributors working in this repository.

## Agent Execution Rules

Full workflow specification: [`docs/WORKFLOW.md`](docs/WORKFLOW.md). Every coding agent MUST follow these rules on every task:

- **Definition of Ready (DoR):** Before coding, confirm target platform(s), explicit parity decision (Web + Mobile vs. platform-only), priority, and concrete acceptance criteria.
- **Shared-First & Parity:** Domain logic, validation, notification prefs, and tokens live in `packages/cookbook-core` or `packages/cookbook-tokens`. Web is an active surface; ship shared/core features on both Web and Mobile unless explicitly scoped as platform-only.
- **Backend Expand-Then-Contract:** Firestore rules, schema changes, and Cloud Functions must be additive and deployed **before** shipping mobile builds.
- **Emulator-First Mobile Validation:** Validate Mobile UI PRs on the Android Emulator first (`npm run mobile:smoke:android` + `screencap` + `adb logcat` crash check) before touching a physical device or asking for human review.
- **Concise PR Verification Proof:** Fill `## Platforms Touched` and `## Verification & Proof` using a scannable `Case | Platform | Result / Evidence` table covering happy path, key edge/error cases, and affected platforms. Attach targeted screenshots for UI changes; never dump verbose raw logs into the PR body.
- **Constraint-Raising Policy:** When adding a new static check, scan the repo first, fix clear low-risk violations immediately, and review any remaining legacy violations case-by-case with the owner before deciding fix vs. allowlist (never silently allowlist).
- **Guardrails:** Never bypass `scripts/hooks/pre-commit` or `scripts/hooks/commit-msg` with `--no-verify`. No raw hex colors outside theme tokens, no raw app-level `z-index > 10`, no direct `firebase/*` imports outside `services/`, **no em dashes** in Hebrew copy/docs/templates, and every `TODO` comment in code must reference an open GitHub issue as `TODO(#N): ...`.
- **Privacy & Security:** Treat this repository as public. Never commit secrets, API keys, personal emails, local `/home/<user>` paths, or `*.ts.net` tailnet hostnames.
- **Phase Boundaries:** Stop at the end of each major implementation phase for testing and human confirmation before proceeding.

---

## Commands

```bash
# Web & Shared
npm run dev                  # Vite dev server (http://localhost:5173)
npm run dev:emulators        # Dev server against local Auth/Firestore/Storage/Functions emulators
netlify dev                  # Dev server with Netlify redirects & edge functions
npm run build                # Production Web build (dist/)
npm run serve                # Preview production Web build
npm test                     # Jest unit tests + mobile architecture guard
npm test -- tests/js/router.test.js   # Run a single test file
npm run test:rules           # Firestore + Storage rules tests on emulator (needs Java 21+)
npm run test:functions       # Cloud Functions integration tests on emulator (needs Java 21+)
npm run lint                 # ESLint check (Web & shared JS)
npm run lint:fix             # ESLint auto-fix
npm run format               # Prettier formatting (enforced by pre-commit hook)
npm run check:tokens         # Verify shared @cookbook/tokens sync between Web and Mobile
npm run sync:shared          # Copy src/js/shared/* into functions/shared/ after editing

# Mobile (apps/mobile)
npm --prefix apps/mobile run typecheck
npm run mobile:build:android -- --variant=staging
npm run mobile:smoke:android
npm run mobile:bump -- patch|minor|build
npm run mobile:release:production -- --dry-run
npm run mobile:release:production -- --skip-build --notes="..."
```

**Tracked pre-commit hook** (`scripts/hooks/pre-commit`, auto-wired via `npm install` `prepare` -> `core.hooksPath`) runs Prettier (staged files), ESLint, conditional Mobile `tsc --noEmit` (when `apps/mobile/` or `packages/` is staged), Jest, optional Playwright (when Cookbook is running on port 5173), and `vite build`. Never bypass it with `--no-verify`.

**GitHub Actions PR CI** (`.github/workflows/ci.yml`) runs on every PR to `development`, `staging`, and `main`: PR metadata contract, `check:tokens`, `sync-shared --check`, `lint`, `npm test` (including Web & Mobile architecture guards), mobile `tsc --noEmit`, `vite build`, plus conditional Firebase Emulator tests (`test:rules` + `test:functions`) and conditional 5-route Web Playwright smoke (`tests/visuals/e2e/smoke.spec.js`).

---

## Architecture Overview

This repo is a monorepo with four main parts:

1. **Web SPA (`src/`, `public/`, `netlify/`)**: Vanilla JS + Web Components + Vite.
2. **Mobile App (`apps/mobile/`)**: Expo SDK 53 / React Native 0.79 / Expo Router.
3. **Shared Packages (`packages/cookbook-core`, `packages/cookbook-tokens`)**: Pure domain logic, notification preferences, and design tokens shared across Web, Mobile, and Cloud Functions.
4. **Firebase Backend (`functions/`, `firestore.rules`, `storage.rules`)**: Gemini AI extraction/enhancement, Notifications v2 triggers & callables, and the Recipe HTTP API.

---

## Web SPA Architecture (`src/`)

### SPA Core

Vanilla JS SPA (no framework). The shell lives in `index.html` with a persistent `<header>`, `<main id="spa-content">`, and `<footer>`. Only `#spa-content` is replaced on navigation.

- **`src/app.js`**: Entry point. Initializes Firebase, registers routes with dynamic imports (code splitting), and preloads supplemental components.
- **`src/app/core/router.js`**: Custom `AppRouter` using the History API. Supports parameterized routes (e.g. `/recipe/:id`), navigation guards, and query parameters.
- **`src/app/core/page-manager.js`**: Manages the page lifecycle (`unloadCurrentPage` -> `showLoadingState` -> `render` -> `renderPageContent` -> `showLoadingState` -> `mount` -> `hideLoadingState`).

### Page Module Contract

Every page is a plain object exported from `src/app/pages/`. Use `_template.js` as a starting point. Required method: `render(params)` returning an HTML string. Optional: `mount(container, params)`, `unmount()`, `getTitle(params)`, `getMeta(params)`, `handleRouteChange(params)`.

HTML templates are fetched via `fetch(new URL('./page-name.html', import.meta.url))`.

### Component System

UI components are custom Web Components in `src/lib/` (most using Shadow DOM). Import them dynamically inside `mount()`. Components fire custom events (e.g. `recipe-card-open`) that page modules listen for to trigger navigation or state updates.

### Services / Firebase Layer

Pages and lib components consume **domain services** under `src/js/services/<domain>/`, never raw Firebase SDKs and never `_firebase/*` directly. ESLint enforces this with zero exemptions. See [`docs/architecture/services.md`](docs/architecture/services.md).

### Web Routing Reference

| Route               | Page module                        |
| ------------------- | ---------------------------------- |
| `/home`             | `home-page.js`                     |
| `/categories`       | `categories-page.js`               |
| `/recipe/:id`       | `recipe-detail-page.js`            |
| `/propose-recipe`   | `propose-recipe-page.js`           |
| `/grandmas-cooking` | `documents-page.js`                |
| `/dashboard`        | `manager-dashboard-page.js`        |
| `/my-recipes`       | `my-recipes-page.js` (הספרייה שלי) |
| `/my-meal`          | `my-meal-page.js`                  |
| `/games`            | `games-page.js`                    |

`/games` is an easter egg unlocked by tapping the header logo **7 times within 2 seconds** (see `src/lib/easter-egg/games-unlock.js`).

### User Roles

Three roles stored in `users/{uid}.role`: `user`, `approved`, `manager`. On Web, auth state is managed by `src/lib/auth/auth-controller.js` (`auth-state-changed` event).

---

## Mobile App Architecture (`apps/mobile/`)

Full reference: [`docs/architecture/mobile.md`](docs/architecture/mobile.md).

- **Routing & Boot:** Expo Router (`apps/mobile/app/`). Cold-start RTL is forced before first render. `expo-splash-screen` is held in `app/_layout.tsx` until fonts, `SessionContext` (with `cookbook:cached_profile_v1:<uid>` AsyncStorage hydration), and `OnboardingContext` settle (3s failsafe).
- **Strict Architecture Guards** (enforced by `tests/js/shared/orchestrator.test.mjs`):
  - **No raw hex colors** outside `src/theme/`, `src/games-host/`, and `avatar-builder`. Always import tokens from `@/theme`.
  - **No direct `_firebase/*` imports** outside `src/services/`.
- **Bottom Sheets:** Always use the shared `ModalSheet` (`src/components/ui/ModalSheet.tsx`, backed by `@lodev09/react-native-true-sheet`) rather than raw React Native `<Modal>` sheets.
- **Native Android Capabilities:** Config plugins under `apps/mobile/plugins/` (`withAndroidWidgets.js`, `withShareReceiver.js`) generate Android Home Screen Widgets and the OS Share target. `factory/scripts/build-android-local.mjs` hashes `plugins/*.js` in its native fingerprint and skips `--clean` for fast JS-only incremental builds.
- **Versioning:** Single source of truth in `apps/mobile/version.json` (read by `app.config.ts`). Always bump via `npm run mobile:bump -- patch|minor|build`.

---

## Cloud Functions & Notifications

`functions/index.js` and `functions/notifications.js` handle:

- Gemini AI recipe extraction (images/URLs/YouTube) and background import jobs.
- AI image enhancement and edit-suggestion file promotion.
- **Notifications v2** (see [`docs/architecture/notifications.md`](docs/architecture/notifications.md)): 10 Firestore/callable triggers respecting the 6 shared preference categories in `packages/cookbook-core/notification-prefs.js`, `sendAnnouncementNotification` (`{{name}}` signal, `testOnly`), and automatic pruning of dead/mismatched FCM tokens.
- **Recipe HTTP API** (`functions/api/`, see [`docs/architecture/recipe-api.md`](docs/architecture/recipe-api.md)).

---

## Design System & Icons (Web)

Tokens live in `src/styles/tokens.css` (synced with `packages/cookbook-tokens`). Key variables:

- **Colors:** `--primary` (`#6a994e`), `--secondary` (`#bc4749`), surface ladder `--surface-0/1/2`, ink ladder `--ink/2/3/4`.
- **Typography:** `--font-display`, `--font-ui`, `--font-ui-he`, fluid scale `--step--1` through `--step-6`.
- **Radii & Motion:** `--r-xs` through `--r-pill`, `--shadow-1/2/3`, `--dur-1/2/3`, `--ease`, `--ease-out`.
- **Z-Index:** `--z-elevated` (10) -> `--z-sticky` (100) -> `--z-page-overlay` (200) -> `--z-nav` (1000) -> `--z-backdrop` (1010) -> `--z-drawer` (1020) -> `--z-modal` (2000) -> `--z-toast` (3000) -> `--z-fullscreen` (10000) -> `--z-spinner` (10010). Always use a token for application-level stacking contexts; raw numbers are only for local internal component layering.
- **Pressed (`:active`) states:** Tap highlight is off app-wide, so every clickable needs an `:active` rule (`scale(var(--press-scale))`, `scale(var(--press-scale-icon))`, `scale(var(--press-scale-card))`, or tint on full-width rows). Inside Shadow DOM, include fallbacks like `var(--press-scale, 0.97)`.
- **Hebrew RTL:** Use `dir="rtl"` on Hebrew containers. Avoid em dashes in Hebrew copy and docs.
- **Icons (Web):** Inline SVGs from `src/js/icons.js` (Font Awesome CDN is not loaded).

---

## Git Workflow & Releases

Full runbook: [`docs/RELEASING.md`](docs/RELEASING.md).

```text
feat/* --(many PRs)--> development --(1 RC PR)--> staging --(1 release PR)--> main
```

- Branch from `development` for features/fixes and open PRs into `development`. Batch multiple PRs on `development` with zero Netlify deploy cost.
- Promote `development -> staging` once per release candidate to verify Web (Netlify Staging), Firebase Staging (`cook-book-test-479e8`), Android Staging APK, and gated iOS Simulator validation (`factory-ios-validate.yml`).
- Promote `staging -> main` for Production (`cookbook.roiguri.com`, `my-cook-book-67fde`, Firebase App Distribution `family` group).
- `netlify.toml` `[build] ignore` automatically skips Web builds on `staging` and `main` when only `apps/mobile/`, `factory/`, or `docs/` changed.
- Commit messages follow Conventional Commits: `feat(scope): ...`, `fix(scope): ...`, `chore(scope): ...`.

---

## Further Reading

- [`docs/WORKFLOW.md`](docs/WORKFLOW.md): Software Factory operating system (DoR/DoD, 4-tier gate pipeline, emulator-first validation, PR proof, constraint policy).
- [`docs/RELEASING.md`](docs/RELEASING.md): 3-stage release cycle, versioning, and deployment order.
- [`docs/architecture/mobile.md`](docs/architecture/mobile.md): Mobile app architecture, splash/auth hydration, `ModalSheet`, and Android widgets.
- [`docs/architecture/notifications.md`](docs/architecture/notifications.md): Notifications v2 preferences, triggers, Android channels, and token pruning.
- [`docs/architecture/spa-core.md`](docs/architecture/spa-core.md): Web router, page manager, and page module contract.
- [`docs/architecture/components.md`](docs/architecture/components.md): Web Components conventions and custom events.
- [`docs/architecture/services.md`](docs/architecture/services.md): Firebase service wrappers, caching, and role enforcement.
- [`docs/architecture/design-system.md`](docs/architecture/design-system.md): Canonical token reference and pressed states.
- [`docs/architecture/recipe-api.md`](docs/architecture/recipe-api.md): External Recipe HTTP API and token management.
- [`docs/architecture/avatars.md`](docs/architecture/avatars.md): Chef avatar builder catalogue and rules.
- [`docs/architecture/observability.md`](docs/architecture/observability.md): Sentry setup, privacy, and source-map safety.
- [`docs/firebase-image-optimization.md`](docs/firebase-image-optimization.md): Image pipeline configuration.
