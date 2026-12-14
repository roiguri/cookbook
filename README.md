# My Cook Book

A Hebrew (RTL) family recipe application built to preserve, organize, and share culinary traditions across **Web (PWA)**, **Android**, and **iOS**.

> **Project Context:**
> This project started as a deep dive into full-stack web fundamentals using **Vanilla JavaScript** and **Web Components** (custom History API router, Shadow DOM components, zero frontend framework), and later expanded into a cross-platform monorepo with a native **Expo / React Native** mobile app sharing core domain logic and design tokens.

---

## Key Features

- **Family Recipe Collection:** Browse, filter, and search Hebrew (RTL) recipes with categories, tags, difficulty, cooking times, and custom hand-drawn category illustrations for no-photo recipes.
- **Personal Library (`הספרייה שלי`) & Sharing:** Keep private recipes, mark dishes "to try", share private recipes with family members, and manage favorites.
- **Meal Planner (`הארוחה שלי`):** Build multi-recipe meals with an auto-generated, grouped shopping checklist.
- **AI Recipe Import & Enhancement:** Import recipes from photos, URLs, or YouTube videos (including background imports with push notifications when ready) via Gemini Cloud Functions.
- **Notifications v2:** Per-category notification preferences across Web and Mobile, Android notification channels, and a Manager Announcement composer with `{{name}}` personalization.
- **Android Home Screen Widgets:** Quick Search, Search & Shortcuts, My Pinned Recipes, and Daily "What to Cook Today?" widgets.
- **Role-Based Access:** `user` (browse, favorites, propose edits), `approved` (private library, AI import, direct/submitted publishing), and `manager` (moderation dashboard, announcements, direct edits).

---

## Repository Structure

```text
.
├── src/                      # Web SPA (Vanilla JS, Web Components, CSS tokens)
├── public/                   # Static Web assets, manifest, service worker, placeholders
├── netlify/                  # Netlify Edge/Serverless functions (link previews, etc.)
├── apps/mobile/              # Native Android & iOS app (Expo SDK 53, Expo Router, React Native)
├── packages/
│   ├── cookbook-core/        # Shared domain logic (recipe model, utils, notification prefs)
│   └── cookbook-tokens/      # Single source of truth for design tokens (Web CSS + Mobile TS)
├── functions/                # Firebase Cloud Functions (Gemini AI, notifications, recipe API)
├── factory/                  # Local zero-EAS Android build/release & validation scripts
├── tests/                    # Jest unit/rules/functions suites + Playwright visual/E2E tests
└── docs/                     # Architecture guides, release runbook, and lessons learned
```

---

## Tech Stack

- **Web:** Vanilla ES6+, Web Components (Shadow DOM), custom History API SPA router, Vite, Netlify.
- **Mobile:** Expo SDK 53, React Native 0.79, Expo Router, TrueSheet (`ModalSheet`), native Android widgets via Expo config plugins.
- **Backend:** Firebase Auth (Email/Password & Google Sign-In), Cloud Firestore, Cloud Storage, Cloud Functions (Node 22), FCM Push Notifications.
- **Quality & CI:** GitHub Actions PR CI (`.github/workflows/ci.yml`), Jest, Firebase Emulator rules/functions suites, Playwright, and gated macOS iOS Simulator validation (`factory-ios-validate.yml`).

---

## Quick Start

```bash
# Web development
npm install
npm run dev                  # http://localhost:5173
npm run dev:emulators        # Web + local Firebase Auth/Firestore/Storage/Functions emulators

# Testing & checks
npm test                     # Jest unit tests + mobile architecture guard
npm run lint                 # ESLint (Web & shared JS)
npm run check:tokens         # Verify @cookbook/tokens sync
npm --prefix apps/mobile run typecheck
npm run test:rules           # Firestore & Storage rules tests (requires Java 21+)
npm run test:functions       # Cloud Functions emulator tests (requires Java 21+)

# Mobile (Android local build)
npm --prefix apps/mobile install
npm run mobile:build:android -- --variant=staging
```

---

## Documentation

- [`CLAUDE.md`](./CLAUDE.md): Developer and agent guide (commands, conventions, architecture guards, git workflow).
- [`docs/RELEASING.md`](./docs/RELEASING.md): 3-stage multi-platform dev and release cycle (`development -> staging -> main`) for Web, Firebase, Android, and iOS.
- [`docs/architecture/`](./docs/architecture/):
  - [SPA Core](./docs/architecture/spa-core.md)
  - [Web Components](./docs/architecture/components.md)
  - [Services & Firebase Layer](./docs/architecture/services.md)
  - [Mobile App (`apps/mobile`)](./docs/architecture/mobile.md)
  - [Notifications v2](./docs/architecture/notifications.md)
  - [Design System](./docs/architecture/design-system.md)
  - [Recipe API](./docs/architecture/recipe-api.md)
  - [Avatars](./docs/architecture/avatars.md)
  - [Observability (Sentry)](./docs/architecture/observability.md)
- [`docs/lessons/`](./docs/lessons/): Patterns and pitfalls for [performance](./docs/lessons/performance.md), [accessibility](./docs/lessons/accessibility.md), and [security](./docs/lessons/security.md).

---

## Live App

- **Production Web:** [https://cookbook.roiguri.com](https://cookbook.roiguri.com)

---

_Built by [Roi Guri](https://github.com/roiguri)_
