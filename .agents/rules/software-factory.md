---
trigger: always_on
description: Cookbook Software Factory operating rules (DoR/DoD, platform parity, emulator-first validation, concise PR proof, and coding guardrails)
---

# Cookbook Software Factory Rules

Follow [`docs/WORKFLOW.md`](../../docs/WORKFLOW.md) and [`CLAUDE.md`](../../CLAUDE.md) on every task in this repository:

1. **Definition of Ready (DoR):** Before coding, verify target platform(s), explicit parity decision (Web + Mobile vs. platform-only), priority, and concrete acceptance criteria.
2. **Shared-First & Platform Parity:** Put shared domain logic, validation, notification preferences, and design tokens in `packages/cookbook-core` or `packages/cookbook-tokens`. Web is still an active surface; ship shared/core features on both Web and Mobile unless explicitly scoped as single-platform.
3. **Backend Expand-Then-Contract:** Keep Firestore rules, schema changes, and Cloud Functions additive, and deploy backend changes before shipping mobile builds.
4. **Emulator-First Mobile Validation:** Always verify Mobile UI changes on the Android Emulator first (`npm run mobile:smoke:android`, `screencap`, and `adb logcat` crash check) before installing on a physical device or asking the user to review.
5. **Concise PR Verification Proof:** Every feature/fix PR must check the applicable boxes under `## Platforms Touched` and include a concise, scannable `Case | Platform | Result / Evidence` proof table under `## Verification & Proof` covering happy path, edge/error cases, and affected platforms. Attach targeted screenshots for UI changes and 1-line pass summaries for logic/backend changes; never dump verbose raw logs into the PR body.
6. **Constraint-Raising Policy:** Whenever enabling a new static check, scan the repo first, fix clear low-risk violations immediately, and discuss any remaining legacy violations case-by-case with the user before allowlisting (never silently allowlist).
7. **Guardrails:** Never bypass `scripts/hooks/pre-commit` or `scripts/hooks/commit-msg` with `--no-verify`. Enforce zero raw app-level `z-index > 10`, zero un-tokenized CSS hex colors (outside approved allowlist/exemptions), zero direct `firebase/*` imports outside `services/`, **zero em dashes** in Hebrew copy, docs, or templates, and require every `TODO` comment in code to reference an issue as `TODO(#N): ...`.
8. **Privacy & Security:** Treat this repository as public. Never commit secrets, tokens, personal emails, local `/home/<user>` paths, or `*.ts.net` tailnet hostnames.
9. **Branching & Releases:** Branch from `development` and open PRs into `development`. Batch PRs on `development`, cut 1 RC PR to `staging`, then 1 release PR to `main`. Never bump `apps/mobile/version.json` more than once per mobile release, and never upload to Firebase App Distribution without explicit user confirmation.
10. **Phase Boundaries:** Stop at the end of each major implementation phase for testing and user confirmation before proceeding to the next phase.
