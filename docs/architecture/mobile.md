# Mobile App Architecture (`apps/mobile`)

Cookbook's native mobile app is built with **Expo SDK 53**, **React Native 0.79 (New Architecture)**, and **Expo Router**, sharing domain logic (`@cookbook/core`) and design tokens (`@cookbook/tokens`) with the Web SPA and Cloud Functions.

---

## 1. Directory Layout

```text
apps/mobile/
├── app/                     # Expo Router screens & layouts
│   ├── _layout.tsx          # Root providers, RTL lock, splash gate, deep links
│   ├── index.tsx            # Entry redirect (deep-link buffer or /(tabs)/home)
│   ├── (tabs)/              # Bottom tab navigator: home, categories, my-recipes, more
│   ├── recipe/[id].tsx      # Recipe detail screen
│   ├── propose-recipe.tsx   # Create/edit recipe + AI import + OS share handoff
│   ├── my-meal.tsx          # Active meal planner & shopping list
│   ├── dashboard.tsx        # Manager moderation dashboard & announcements
│   ├── widget-config.tsx    # Android "My Recipes" widget recipe picker
│   ├── random-recipe.tsx    # "Surprise Me" random recipe redirector
│   └── auth.tsx, games.tsx, grandmas-cooking.tsx
├── src/
│   ├── components/          # Feature & shared UI components (ModalSheet, RecipeForm, onboarding, etc.)
│   ├── context/             # SessionContext, OnboardingContext, ImportJobsContext, NavBadgesContext
│   ├── hooks/               # useDeepLinks, usePushNotifications, useShareIntent, useKeyboardVisible
│   ├── services/            # Domain services + _firebase/ adapters + native/ bridges
│   ├── theme/               # Design tokens mapped from @cookbook/tokens
│   └── utils/               # Category images, image picker helpers, formatting
├── plugins/                 # Expo Config Plugins (Android Widgets, OS Share Receiver)
├── assets/                  # Icons per variant (dev/staging/prod), onboarding art, placeholders, fonts
├── config/                  # Variant Firebase configs (e2e, staging, production)
├── app.config.ts            # Dynamic Expo config driven by APP_VARIANT & version.json
└── version.json             # Single source of truth for version, androidVersionCode, iosBuildNumber
```

---

## 2. App Variants & Environment Isolation

`apps/mobile/app.config.ts` builds three isolated variants controlled by `APP_VARIANT`:

| Variant      | App Name           | Android Package                | URL Scheme         | Firebase Project            |
| ------------ | ------------------ | ------------------------------ | ------------------ | --------------------------- |
| `e2e`        | Cookbook (E2E)     | `com.roiguri.cookbook.e2e`     | `cookbook-e2e`     | Local DTU (`demo-cookbook`) |
| `staging`    | Cookbook (Staging) | `com.roiguri.cookbook.staging` | `cookbook-staging` | `cook-book-test-479e8`      |
| `production` | Cookbook           | `com.roiguri.cookbook`         | `cookbook`         | `my-cook-book-67fde`        |

`app.config.ts` throws at config-evaluation time if `e2e` or `staging` ever attempts to load `my-cook-book-67fde`.

---

## 3. Boot Sequence, Auth Hydration & Onboarding

1. **Cold-start Hebrew RTL lock:** `I18nManager.allowRTL(true)` and `I18nManager.forceRTL(true)` execute at module top level in `app/_layout.tsx` before first render.
2. **Splash screen gate (`expo-splash-screen`):** `SplashScreen.preventAutoHideAsync()` is called at module load in `app/_layout.tsx`. `AppLifecycleBridge` holds the native splash screen until bundled fonts, `SessionContext.loading`, and `OnboardingContext.ready` settle (capped by a 3s failsafe timer so offline/slow connections never stall).
3. **Fast cached profile hydration (`SessionContext.tsx`):**
   - Stores a lightweight copy of the user's profile (`id`, `fullName`, `email`, `role`, `avatarUrl`, `avatarConfig`) in AsyncStorage under `cookbook:cached_profile_v1:<uid>`.
   - On cold start, as soon as Firebase Auth restores the persisted user, `SessionProvider` hydrates immediately from AsyncStorage and clears `loading` while `subscribeUserProfile` refreshes live from Firestore in the background.
   - Prevents the guest-to-authenticated jump on both Home and Onboarding Slide 1, even offline.
4. **First-launch Onboarding (`OnboardingContext.tsx` & `OnboardingModal.tsx`):**
   - Waits for both `AsyncStorage` (`cookbook:onboarding_completed_v1`) and `!sessionLoading` before opening.
   - Deep-link friendly: if launched directly into a recipe or share link, onboarding waits until the user lands on Home.
   - Seeds `cookbook:last_seen_app_version` on completion so fresh installs do not immediately see a "What's New" modal.
   - Replayable anytime from **Profile -> סיור היכרות**.

---

## 4. Architecture Guards (Enforced in Tests)

`tests/js/shared/orchestrator.test.mjs` runs automated static checks on `apps/mobile/src/`:

- **No raw hex colors** outside `src/theme/`, `src/games-host/`, and `avatar-builder`. Always import from `@/theme` (`colors`, `statusColors`, etc.).
- **No direct `_firebase/*` imports** outside `src/services/`. Screens, contexts, and components must talk only to domain services (`RecipeService`, `NotificationService`, `AuthService`, etc.).

---

## 5. Shared UI Patterns

### Bottom Sheets (`ModalSheet`)

All bottom sheets use `src/components/ui/ModalSheet.tsx` (wrapping `@lodev09/react-native-true-sheet`).

- Standard presets: `size="compact" | "medium" | "tall" | "full" | "auto"`.
- Full-height form sheets (such as `SuggestEditModal` and `AllRecipesSection`'s recipe editor) use `size="full"`, `expandable`, `initialHeightRatio={0.92}`, `scrollable={false}`, `bodyPadding={false}`, `swipeToDismiss={!dirty && !submitting}`, and pass pinned bottom bars via the `footer` prop (`footerTone="surface1"`).
- Confirmation dialogs (`ConfirmDialog`) are rendered as siblings outside `<ModalSheet>` so they layer cleanly above the sheet.

### Deep Links & OS Share Target

- `src/hooks/useDeepLinks.ts` parses custom schemes (`cookbook://`, `cookbook-staging://`) and HTTPS App Links (`https://cookbook.roiguri.com/...`, `https://our-kitchen-chronicles.netlify.app/...`), buffering initial deep links during boot so `app/index.tsx` does not overwrite them with `/(tabs)/home`.
- `apps/mobile/plugins/withShareReceiver.js` injects Android `ACTION_SEND` intent handling in `MainActivity.kt`, normalizing shared URLs/text/images into `propose-recipe` deep links for AI recipe import.

---

## 6. Android Home Screen Widgets

Generated natively at prebuild time by `apps/mobile/plugins/withAndroidWidgets.js` and bridged to JS via `src/services/native/widget-bridge.ts` and `src/services/native/widget-sync.ts`:

1. **חיפוש מהיר (Quick Search):** `3x1` / `4x1` pill with monochrome wooden-spoon mark, opens `/categories?focusSearch=1`.
2. **חיפוש וקיצורי דרך (Search & Shortcuts):** Responsive 1-row compact (`34dp` tiles) / 2-row regular (`42dp` tiles) layout with 5 icon shortcuts: Home (`/home`), New Recipe (`/propose-recipe`), Saved/Library (`/my-recipes` with ready-import badge), My Meal (`/my-meal`), and Surprise Me (`/random-recipe`).
3. **המתכונים שלי (Pinned Recipes):** User-selected recipes configured via `/widget-config`, rendered as full-photo cards with crisp `16dp` rounded corners (`android:clipToOutline="true"`).
4. **מה נבשל היום? (Daily Suggestion):** Full-bleed `24dp` rounded photo card rotating deterministically through published recipes with photos, plus an instant on-widget shuffle button.

`WidgetBridge.requestPinWidget(key)` supports Android 8+ one-tap pinning (used on Onboarding Slide 4).

---

## 7. Local Android Builds

`factory/scripts/build-android-local.mjs` computes a native fingerprint across `package.json`, `app.config.ts`, `plugins/*.js`, and variant Firebase config:

- **JS-only changes on the same variant:** skips `expo prebuild --clean` and reuses cached Gradle/CMake artifacts (~1 to 1.5 min).
- **Native/plugin/variant changes:** runs `expo prebuild --platform android --no-install --clean` and builds a fresh APK (~8 min).
- See [`docs/RELEASING.md`](../RELEASING.md) for staging and production release commands.
