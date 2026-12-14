# Cookbook Software Factory Workflow

This document defines the multi-platform engineering rules, 4-tier gate pipeline, and validation loop used across **Web (Vite/Netlify)**, **Android**, **iOS**, and **Firebase**.

---

## 1. Multi-Platform & Engineering Rules

- **Shared-First:** Domain models, validation, notification preferences, and design tokens MUST live in `packages/cookbook-core` or `packages/cookbook-tokens` (never duplicated across Web and Mobile).
- **Explicit Platform Parity Policy** (decided on every issue before coding):
  - _Shared / Core features_ (auth, data model, notifications, sharing): Ship on **both** Web and Mobile (same PR or linked paired issues).
  - _Native-only features_ (Android widgets, OS share target, mobile onboarding): Labeled `platform:mobile`, zero Web build tax (Netlify skips builds via `netlify.toml` `ignore`).
  - _Web-only polish_ (SPA router, service worker, print/PDF): Labeled `platform:web`, zero Mobile rebuild tax.
- **Backend Expand-Then-Contract:** Family phones may stay 1-2 releases behind. Firestore rules, schema changes, and Cloud Functions must always be additive and deployed **before** shipping mobile builds.
- **Design & Copy Guardrails:**
  - No raw hex colors outside theme tokens (`src/styles/tokens.css`, `apps/mobile/src/theme/`).
  - No direct `_firebase/*` imports outside `services/`.
  - RTL-first Hebrew copy and docs, **no em dashes**.

---

## 2. Agent Execution Contract

### Definition of Ready (DoR)

Do not start coding until the issue clearly specifies:

1. Target platform(s) and explicit parity decision.
2. Priority/severity (`priority:p0`, `p1`, or `p2`).
3. Concrete acceptance criteria.

### Definition of Done (DoD)

A PR is ready for review only when all of the following are true:

1. Implementation is complete and scoped to the linked issue.
2. Regression unit tests cover the change (for bug fixes and logic changes).
3. Live platform validation passes (headless Chromium for Web; **Android Emulator first** for Mobile, before touching a physical Pixel).
4. **Concise PR Verification Proof** is attached directly in the PR description so human review can skip manual device/browser testing whenever the proof is sufficient:
   - **Scannable, not raw logs:** Present a short checklist or compact table (`Case | Result | Evidence`) covering the relevant cases (happy path, edge/error cases, and affected platforms). Never dump verbose raw test or build logs into the PR body (if a longer snippet is ever needed, collapse it in `<details>`).
   - **UI changes:** Include targeted before/after or key-state screenshots (Playwright Desktop/Mobile for Web; Android Emulator `screencap` for Mobile) plus a 1-line console/`logcat` error count (`0 errors`).
   - **Backend / Logic changes:** List the verified cases and 1-line test/emulator pass summary (e.g. `12/12 passed in recipe-service.test.js`).
5. GitHub Actions PR CI is green.
6. Execution stops at major phase boundaries for human confirmation.

---

## 3. The 4-Tier Gate Pipeline

```text
feat/* --(many PRs)--> development --(1 RC PR)--> staging --(1 release PR)--> main
```

| Gate                                        | Trigger                                                              | Layer 1: Deterministic Automated Checks                                                                                                                                                                                    | Layer 2: Visual / Device / Human Verification                                                                                                                                                                                                                                                                        |
| ------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Gate 0: Local Commit**                    | Every `git commit` (`scripts/hooks/pre-commit` via `core.hooksPath`) | Prettier (staged), ESLint, conditional Mobile `tsc --noEmit`, Jest + architecture guards, Vite build                                                                                                                       | Fast local feedback                                                                                                                                                                                                                                                                                                  |
| **Gate 1: PR -> `development`**             | Every feature/fix PR                                                 | `.github/workflows/ci.yml`: `check:tokens`, `sync-shared --check`, `lint`, Jest, Mobile `tsc`, Vite build, PR metadata check, conditional Firebase emulator rules/functions tests, conditional Playwright functional smoke | **Web:** Headless Chromium Desktop + Mobile check (0 console/page errors) + screenshots attached in PR.<br>**Mobile:** Android Emulator first (smoke + `screencap` proof attached in PR + `logcat` crash check).<br>**Human:** Review PR proof first; skip manual Pixel/Tailscale testing if PR proof is sufficient. |
| **Gate 2: RC (`development` -> `staging`)** | 1 batched PR per milestone                                           | Full PR CI + single Netlify Staging deploy (auto-skipped if mobile/docs-only)                                                                                                                                              | Firebase Staging deploy (if backend changed), Pixel Staging APK sanity check (if Mobile changed), 1 `factory-ios-validate.yml` (`suite: smoke`) run on macOS CI (if Mobile/packages changed), local Playwright visual snapshots (if Web UI changed).                                                                 |
| **Gate 3: Prod (`staging` -> `main`)**      | 1 promotion PR                                                       | Full PR CI + Production Web deploy + auto-close linked issues                                                                                                                                                              | Firebase Production deploy -> `mobile:bump` + tag -> `--dry-run` signed APK sanity check on Pixel -> `--skip-build` distribute to Firebase App Distribution (`family`).                                                                                                                                              |

---

## 4. Closed Validation Loop

```text
[Issue Spec (DoR)] -> [Implement + Unit Test] -> [Layer 1: Deterministic Gate]
                                                        | (fail -> auto-fix)
                                                        v (pass)
[Human Sign-Off] <- [Layer 2: Emulator / Browser / PR Proof] <-+
     | (feedback)               | (fail -> diagnose & auto-fix)
     +----------> loop ---------+
```

- **Constraint-Raising Remediation Policy:** Whenever a new static constraint is enabled, scan the repo first, fix clear low-risk violations immediately, and review any remaining legacy violations case-by-case with the repo owner before deciding whether to fix or allowlist (never silently allowlist).

---

## 5. Intentional Releases

Full step-by-step commands live in [`docs/RELEASING.md`](./RELEASING.md). Every mobile release follows this checklist:

1. Bump `apps/mobile/version.json` intentionally once per release (`npm run mobile:bump -- patch|minor|build`).
2. Add release highlights for "What's New" (once #450 is built) and update docs (`CLAUDE.md`, `docs/architecture/*.md`) if architecture changed.
3. Deploy Production Firebase rules & functions **before** shipping mobile.
4. Tag `vX.Y.Z` on `main`, fast-forward `staging` and `development` to match, verify signed APK (`--dry-run`), and distribute (`--skip-build`) to `family`.
