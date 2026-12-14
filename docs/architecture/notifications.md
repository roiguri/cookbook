# Notifications v2 Architecture

Cookbook delivers multi-platform push notifications (Android, iOS, and Web PWA) through Firebase Cloud Messaging (FCM) with per-user category preferences, per-category Android channels, foreground banners, and manager announcements.

---

## 1. Shared Preference Categories

Single source of truth: `packages/cookbook-core/notification-prefs.js` (consumed by Web, Mobile, Cloud Functions, and validated by `firestore.rules`).

Stored on `users/{uid}.notificationPrefs`:

| Category Key    | Hebrew Label            | Default | Role Visibility       | Description                                        |
| --------------- | ----------------------- | ------- | --------------------- | -------------------------------------------------- |
| `imports`       | ייבוא מתכונים ברקע      | `true`  | `approved`, `manager` | Background AI recipe import completed or failed    |
| `sharing`       | מתכונים ששותפו איתי     | `true`  | `approved`, `manager` | A family member shared a private recipe            |
| `reviews`       | אישורים והצעות עריכה    | `true`  | All signed-in users   | Submission or edit suggestion approved/rejected    |
| `newRecipes`    | מתכונים חדשים בספר      | `false` | All signed-in users   | Opt-in broadcast when a new recipe is published    |
| `announcements` | עדכוני אפליקציה והודעות | `true`  | All signed-in users   | Manager announcements and version update notices   |
| `manager`       | התראות ניהול            | `true`  | `manager`             | New pending recipe submissions or edit suggestions |

Missing keys fall back to `DEFAULT_NOTIFICATION_PREFS` in both clients and Cloud Functions, keeping existing user documents backward-compatible.

---

## 2. Cloud Functions Dispatch (`functions/notifications.js`)

All push delivery routes through `sendNotificationToUsers(uids, payload)` and `sendNotificationToRole(role, payload)`:

1. **Preference filtering:** When `payload.category` is set, recipients with `notificationPrefs[category] === false` (or `default === false` when unset) are skipped before reading device tokens.
2. **Device token storage:** Each registered device lives under `users/{uid}/devices/{deviceId}` with `{ token, platform: 'android' | 'ios' | 'web', updatedAt }`.
3. **Platform-specific payloads:**
   - **Android:** sets `channelId` (`cookbook_<category>`), `notification-icon` color, and deep-link `url` in `data`.
   - **iOS (APNs):** sets `aps.alert`, `aps.sound`, and `data.url`.
   - **Web:** sets `webpush.notification` and `webpush.fcmOptions.link`.
4. **Automatic token pruning & diagnostics:**
   - Failed sends log `[notifications] send failed for <uid>/<deviceId>: code=<code> prune=<bool>` (never logging token values).
   - `PERMANENT_TOKEN_ERRORS` automatically deletes stale device docs for:
     - `messaging/registration-token-not-registered`
     - `messaging/invalid-registration-token`
     - `messaging/invalid-argument`
     - `messaging/mismatched-credential`
   - Transient errors (such as `messaging/internal-error`) are logged without deleting the device doc.

### Triggers & Callables

- `onRecipeSubmitted`: notifies `manager` (`category: 'manager'`).
- `onSubmissionReviewed`: notifies recipe author on approve/reject (`category: 'reviews'`).
- `onRecipeShared`: notifies target family member when a private recipe is shared (`category: 'sharing'`).
- `onEditSuggestionCreated`: notifies `manager` when a user proposes an edit (`category: 'manager'`).
- `onEditSuggestionReviewed`: notifies proposer when an edit suggestion is approved/rejected (`category: 'reviews'`).
- `onRecipePublished`: notifies opted-in users (`category: 'newRecipes'`, excluding the author).
- `onImportJobCompleted` / failed: notifies the importing user (`category: 'imports'`).
- `sendAnnouncementNotification` (callable, `manager` only):
  - Supports `title`, `body`, `url` (deep link path), and `testOnly: true` (sends only to the calling manager's devices).
  - Supports the `{{name}}` personalization signal, replaced per recipient with their first name (falling back to `חבר/ה`).

---

## 3. Mobile Client Behavior (`apps/mobile`)

- **Android Notification Channels:** `ensureAndroidNotificationChannel(role)` creates per-category channels (`cookbook_imports`, `cookbook_sharing`, `cookbook_reviews`, `cookbook_new_recipes`, `cookbook_announcements`, `cookbook_manager`, plus `cookbook_default`) and prunes channels that do not apply to the user's current role.
- **No duplicate foreground alerts:** `src/services/_firebase/messaging-adapter.ts` sets `shouldShowBanner: false` and `shouldShowList: false` while the app is in the foreground, rendering a single in-app `PushForegroundBanner` instead of both an OS notification and an in-app banner.
- **Profile UI (`ProfilePushRow.tsx`):** Switch toggle with a fixed `52px` width slot (prevents layout shift while loading), expandable `52dp` category preference rows, and a direct **הגדרות צליל והתראות במכשיר** shortcut to Android's system notification settings.
- **Contextual opt-in:** Offered on Onboarding Slide 5 (if signed in and not yet enabled) and as a one-time contextual prompt the first time a user taps **המשך ברקע** during AI recipe import.

---

## 4. Web Client Behavior (`src/`)

- **Profile toggles:** `src/lib/auth/components/user-profile.js` mirrors the same 6 role-filtered preference categories and browser push permission toggle.
- **Manager Announcement Composer:** Available on both Mobile (`apps/mobile/src/components/dashboard/AnnouncementModal.tsx`) and Web (`src/app/pages/manager-dashboard-page.html/.js`, `src/js/services/admin/announcement-service.js`), including live `{{name}}` preview and **שלח בדיקה אליי** (`testOnly: true`).
