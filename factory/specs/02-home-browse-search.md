# NLSpec 02 — Home, Browse Categories, Unified Search, Filters & Favorites

- **Wave:** 2 (Parallel Core)
- **Depends On:** Slice `01`
- **Web Semport Oracles:** `src/app/pages/home-page.js`, `src/app/pages/home-page.html`, `src/app/pages/categories-page.js`, `src/app/pages/categories-page.html`, `src/js/services/recipes/recipe-service.js`, `src/js/services/recipes/recipe-image-service.js`, `src/js/services/recipes/recipe-search-service.js`, `src/js/services/users/favorites-service.js`, `src/lib/search/header-search-bar/header-search-bar.js`, `src/lib/recipes/recipe-card/recipe-card.js`, `src/lib/recipes/recipe_strip/recipe_strip.js`, `src/lib/collections/unified-recipe-filter/unified-recipe-filter.js`, `src/lib/collections/recipe-list/recipe-list-controller.js`, `src/lib/modals/filter_modal/filter_modal.js`, `packages/cookbook-core/recipe-model.js`, `packages/cookbook-core/filter-utils.js`

## 1. User Intent

Users land on a warm, welcoming Hebrew Home screen featuring quick category tiles, newest published recipes, and (for approved family & managers) a personal "הבא בתור במטבח" (to-try recipes) strip. From Categories/Browse, users explore all 10 categories, run unified live search (merging their own private recipes first when approved/manager), combine multi-facet filters, paginate smoothly, add recipes to My Meal (`+`), and favorite/unfavorite recipes.

## 2. Behavioral Contract

1. **Home Screen (`app/(tabs)/home.tsx`):**
   - Compact scrolling top header: wooden-spoon `brand-logo` (7-tap Easter egg) + `Karantina Bold` personalized greeting (`שלום <firstName>!` or `מה נבשל היום?`) + guest `auth-open-btn` pill (`כניסה / הרשמה`).
   - Slim search pill (`home-hero-search`) navigating into `/categories` focused on search, followed (for signed-in users) by a fixed-height `HorizontalFadeScroll` quick-actions pill strip (`home-active-meal-banner`, `home-grandma-card`, `home-manager-pending-banner`).
   - **Horizontal RTL Category Strip (`HorizontalFadeScroll`):** All 10 categories from `CATEGORY_IDS` / `CATEGORY_MAP` (`מנות ראשונות`, `מנות עיקריות`, `תוספות`, `מרקים ותבשילים`, `סלטים`, `קינוחים`, `ארוחות בוקר`, `לחמים ומאפים`, `חטיפים`, `משקאות`). Tapping a category navigates to `/categories?category=<id>`.
   - **Featured / Newest Published Strip (`מתכונים חדשים`):** Queries `RecipeService.listPublished({ orderBy: ['creationTime', 'desc'], limit: 4 })` with a `כל המתכונים` link to `/categories`. Tapping any card opens `/recipe/[id]`.
   - **Personal "Next in the Kitchen" Strip (`הבא בתור במטבח`):** Hidden for guests and plain `user` accounts. For `approved` & `manager`, loads `RecipeService.listMine(uid, { stage: 'to-try' })` newest first (hiding redundant `לנסות` badge, switching to compact no-image cards when none have images); displays up to 4 cards + a `מתכון חדש` add tile when fewer than 4 items exist (full-width alone when empty), and a `הכל` link to `/my-recipes?view=to-try` when > 2 items exist.
   - Thumb-reachable bottom `+` FAB (`header-add-recipe-btn`) for signed-in users; pull-to-refresh reloads strips smoothly without focus skeleton flicker.
2. **Browse & Unified Search Screen (`app/(tabs)/categories.tsx`):**
   - Supports URL/route params `?category=<id>&q=<query>&favorites=true` (resetting `favorites` automatically on sign-out).
   - **Slim Top Controls:** Shared `SearchFilterBar` (search input + compact icon-only `filter-open-btn` with active count badge), `HorizontalFadeScroll` + `useHorizontalAutoCenter` RTL category chips (`כל הקטגוריות` + all 10 `CATEGORY_IDS`), and shared `ActiveFilterChipsBar`.
   - **Unified Search Input (`FilterUtils` from `@cookbook/core/filter-utils`):**
     - Uses `FilterUtils.searchRecipes(recipes, query)` (AND-matching space-separated tokens against `name`, `category`, and `tags`) and `FilterUtils.applyFilters(recipes, filters, favoriteIds)` verbatim.
     - Guests & plain `user`: searches **published** recipes ONLY.
     - `approved` & `manager`: when search query is non-empty, merges caller's own private recipes **FIRST** (with full status badges from `RecipeSubmissionService.listMineWithStatus`: `לנסות`/`פרטי`/`ממתין`/`נדחה`) ahead of published matches.
   - **Multi-Facet Filter Bottom Sheet (`סינון מתכונים` on native `ModalSheet`):**
     - Uses `FilterUtils.extractFilterOptions` (lazily skipped while `visible === false` for snappy tab/category switching) for dynamic `mainIngredient` and `tags` options (multi-tag filter uses AND semantics).
     - `difficulty` (`קלה` / `בינונית` / `קשה`), `cookingTime` exact 3 buckets (`'0-30'` `0-30 דקות`, `'31-60'` `31-60 דקות`, `'61'` `מעל שעה`), `רק מתכונים ששמרתי` (favorites-only toggle, signed-in only).
     - Shows live debounced match count directly inside the primary CTA (`הצג {count} מתכונים` / `הצג מתכון אחד`, `filter-apply-btn`) and draft-only `אפס הכל` (`filter-clear-btn`).
   - **Race-Condition Safety & Grid Rendering:** Rapidly switching categories, search text, or filters uses a monotonic request counter. Virtualized 2-column `FlatList` (`keyboardDismissMode="on-drag"`, `RecipeCard` memoized, `RecipePhoto` `cachePolicy="memory-disk"` + `recyclingKey`) displays `_400x400.webp` thumbnails with fallback to original URL and quick `+` Add-to-Meal button (`card-add-meal-<recipeId>`), plus bottom `+` FAB for signed-in users.
3. **Favorites (`FavoritesService`):**
   - Heart icon button on recipe cards (`testID="fav-btn-<recipeId>"`) toggles membership in `users/{uid}.favorites` via `UserService` with optimistic UI + rollback on error.
   - Mobile enhancement for guests: tapping heart prompts a friendly Hebrew login modal (`התחברו כדי לשמור מתכונים מועדפים`).
   - Broadcasts favorite change event so Home, Categories, and My Recipes stay synchronized immediately.

## 3. Required `testID` Contracts

- `home-screen`, `home-hero`, `home-category-tile-<catId>`, `home-featured-strip`, `home-next-section`, `home-next-add-tile`
- `categories-screen`, `categories-search-input`, `categories-search-clear`, `category-chip-all`, `category-chip-<catId>`, `filter-open-btn`, `filter-sheet`, `filter-difficulty-<diff>`, `filter-time-<bucket>`, `filter-favorites-toggle`, `filter-apply-btn`, `filter-clear-btn`, `recipe-list`, `recipe-card-<recipeId>`, `fav-btn-<recipeId>`, `card-add-meal-<recipeId>`, `categories-empty-state`

## 4. Acceptance & Edge Cases

- **P0:** Guest search NEVER returns private recipes (`dtu-priv-totry`, `dtu-priv-shared`).
- Approved user search for `'טחינה'` surfaces their own private `'עוגיות טחינה סודיות'` first with status badge alongside matching published recipes.
- All 10 categories render with exact Hebrew labels from `@cookbook/core/recipe-model` `CATEGORY_MAP`.
- Empty search results show clean Hebrew empty state (`לא נמצאו מתכונים` + `נסה לשנות את הקריטריונים או החיפוש`) with `אפס הכל` button.
