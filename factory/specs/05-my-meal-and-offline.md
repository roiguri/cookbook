# NLSpec 05 — My Meal (הארוחה שלי) & Offline Kitchen Resilience

- **Wave:** 2 (Parallel Core)
- **Depends On:** Slice `01`
- **Web Semport Oracles:** `src/app/pages/my-meal-page.js`, `src/app/pages/my-meal-page.html`, `src/js/services/meals/active-meal-service.js`, `packages/cookbook-core/recipe-utils/recipe-ingredients-utils.js`, `packages/cookbook-core/recipe-utils/recipe-text.js`, `firestore.rules`

## 1. User Intent

While planning a Shabbat dinner or cooking multiple dishes simultaneously, signed-in users keep a live multi-recipe workspace (**הארוחה שלי**) synced to `active_meals/{uid}` with full Web↔Mobile real-time schema compatibility. They switch effortlessly between recipe tabs, scale servings and track cooking step progress per dish, open a combined or per-recipe ingredients/shopping list drawer (`רשימת מצרכים`), check/uncheck items individually or in bulk, copy or share the list, and continue cooking even when kitchen Wi-Fi drops (airplane mode), syncing automatically on reconnect.

## 2. Behavioral Contract

1. **Real-Time Subscription & Exact Web-Compatible Schema (`ActiveMealService`):**
   - Subscribes via Firestore `onSnapshot` to `active_meals/{uid}` matching Web `active-meal-service.js` verbatim:
     ```ts
     {
       recipeIds: string[],
       activeRecipeId: string | null,
       recipeStates: Record<
         string,
         {
           servings: number;
           currentStepIndex?: number;
           unselectedIngredients: string[]; // exact keys: `${recipeId}-${sectionIndex}-${itemIndex}`
         }
       >,
       lastUpdated: Timestamp,
     }
     ```
   - **Exact Method Semantics (matching `active-meal-service.js`):**
     - `addToMeal(uid, recipeId)`: appends `recipeId` to `recipeIds` if not present; returns `{ success: false, reason: 'duplicate' }` as a no-op if already present (never duplicates IDs!).
     - `removeFromMeal(uid, recipeId)`: removes from `recipeIds`, updates `activeRecipeId` (falling back to previous tab `index - 1`, then next, else `null`), and deletes `recipeStates.${recipeId}` via `deleteField()`.
     - `switchRecipe(uid, recipeId)`: updates `activeRecipeId` and `lastUpdated`.
     - `updateRecipeState(uid, recipeId, partialState)`: patches via **dot-notation** (`recipeStates.${recipeId}.${key}`) + `lastUpdated` so concurrent edits to different recipes never clobber each other.
     - `clearMeal(uid)`: deletes `active_meals/{uid}` after confirmation (`האם לנקות את כל הארוחה? פעולה זו תסיר את כל המתכונים.`).
   - Empty meal (`!meal || recipeIds.length === 0`) renders Hebrew empty state: heading **`אין ארוחה פעילה`**, subtitle **`התחל להוסיף מתכונים לארוחה שלך כדי לראות אותם כאן`**, CTA **`חפש מתכונים`** (`/categories`).
2. **Multi-Recipe Kitchen Switcher (`app/my-meal.tsx`):**
   - Pushed root-stack screen with `<StackHeader>` hosting `shopping-list-open-btn` (`מצרכים`) and `meal-menu-btn` (`⋮`, opening `meal-options-sheet` containing `"פתח עמוד מתכון מלא"` and destructive `meal-clear-btn`).
   - Horizontal RTL pill tabs (`MealTabsBar` using `HorizontalFadeScroll` + `useHorizontalAutoCenter`) for every recipe in `recipeIds`; the `×` remove button (`meal-tab-remove-<recipeId>`, with confirmation dialog `האם להסיר את המתכון מהארוחה?`) appears on the **active** tab only to prevent accidental removals while switching recipes.
   - Switching tabs updates `activeRecipeId` and renders the active recipe through the shared `RecipeContent` component (editorial header, 3-column metadata strip, `ImageCarousel`, fullscreen media, inline servings stepper `meal-servings-*`, AsyncStorage-persisted cooking checkoffs, instructions preserving `currentStepIndex`, and `CookModePanel` `meal-cook-mode-toggle`) without rebuilding tabs on checkoffs.
3. **Ingredients / Shopping List Bottom Sheet (`רשימת מצרכים` on expandable `ModalSheet`):**
   - Trigger button (`testID="shopping-list-open-btn"` in `<StackHeader>`) opens an expandable native `ModalSheet` (`initialHeightRatio={0.72}`, content-capped pull-up expand detent) with:
     - Two view pills (hidden when the meal contains only 1 recipe): **`כל המצרכים`** (`all`: combines scaled ingredients across every recipe grouped by recipe + `ingredientSections` subheaders with per-recipe tri-state header checkbox) and **`מתכון נוכחי`** (`current`: scaled ingredients for the active recipe only).
     - Bulk controls: **`בחר הכל`** (`shopping-select-all-btn`) and **`בטל הכל`** (`shopping-deselect-all-btn`).
     - Checking/unchecking an ingredient toggles its exact key **`${recipeId}-${sectionIndex}-${itemIndex}`** (`sectionIndex = 0` for flat `ingredients[]`) in `recipeStates[recipeId].unselectedIngredients` via dot-notation update.
     - **Pinned Footer Copy (`העתק ללוח`, `shopping-copy-btn`) & Share (`שתף`, `shopping-share-btn`):** Single set on the pinned sheet footer (disabled when `0` items are selected), formatting remaining selected scaled ingredients via `@cookbook/core` `ingredientLine` matching Web `my-meal-page.js` (`רשימת מצרכים:\n\n`, recipe header + `---`, section headers, `- <line>` items).
4. **Offline Kitchen Mode Resilience:**
   - Native `@react-native-firebase/firestore` SQLite persistence serves cached `active_meals/{uid}` and previously viewed `recipes/{id}` immediately when offline (airplane mode).
   - Non-blocking offline indicator banner (`testID="offline-banner"`, `מצב לא מקוון — השינויים יישמרו כשתחזרו לרשת`) appears via `@react-native-community/netinfo` when disconnected.
   - Checking off ingredients and adjusting servings while offline updates UI immediately via local cache and syncs automatically to Firestore upon reconnection with zero crash and zero lost state.

## 3. Required `testID` Contracts

- `my-meal-screen`, `meal-empty-state`, `meal-menu-btn`, `meal-options-sheet`, `meal-clear-btn`, `meal-tab-<recipeId>`, `meal-tab-remove-<recipeId>`, `meal-cook-mode-toggle`
- `meal-servings-value`, `meal-servings-inc-btn`, `meal-servings-dec-btn`
- `shopping-list-open-btn`, `shopping-list-sheet`, `shopping-view-all-btn`, `shopping-view-current-btn`, `shopping-select-all-btn`, `shopping-deselect-all-btn`, `shopping-item-<idx>`, `shopping-copy-btn`, `shopping-share-btn`, `shopping-list-close-btn`
- `offline-banner`

## 4. Acceptance & Edge Cases

- **P0:** Only the authenticated owner (`isOwner(uid)`) can read/write `active_meals/{uid}`.
- Adding the same recipe twice is an idempotent duplicate no-op (never duplicates ID in `recipeIds`).
- `active_meals/{uid}` writes `lastUpdated` (NOT `updatedAt`) and exact `${recipeId}-${sectionIndex}-${itemIndex}` keys so Web and Mobile stay 100% live-compatible.
- Airplane mode toggle mid-session: browsing cached recipes, switching My Meal tabs, and checking off shopping items works with zero errors, and reconnecting persists exact `unselectedIngredients` to Firestore.
