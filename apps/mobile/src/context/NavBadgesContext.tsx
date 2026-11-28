import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useSession } from '@/context/SessionContext';
import { ActiveMealService } from '@/services/meals/active-meal-service';
import { RecipeEditSuggestionService } from '@/services/recipes/recipe-edit-suggestion-service';
import { RecipeSubmissionService } from '@/services/recipes/recipe-submission-service';

interface NavBadgesContextValue {
  activeMealCount: number;
  activeMealRecipeIds: string[];
  pendingSubmissionsCount: number;
  pendingSuggestionsCount: number;
  pendingReviewCount: number;
  refreshManagerCounts: () => Promise<void>;
}

const NavBadgesContext = createContext<NavBadgesContextValue>({
  activeMealCount: 0,
  activeMealRecipeIds: [],
  pendingSubmissionsCount: 0,
  pendingSuggestionsCount: 0,
  pendingReviewCount: 0,
  refreshManagerCounts: async () => {},
});

/**
 * Provides live navigation counts for the Active Meal and Manager Review queues.
 * Strictly gates manager Firestore queries to authenticated `manager` sessions.
 */
export function NavBadgesProvider({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isManager, loading: sessionLoading } = useSession();

  const [activeMealRecipeIds, setActiveMealRecipeIds] = useState<string[]>([]);
  const [pendingSubmissionsCount, setPendingSubmissionsCount] = useState(0);
  const [pendingSuggestionsCount, setPendingSuggestionsCount] = useState(0);

  const uid = user?.uid || null;
  const canQueryManager = !sessionLoading && isManager && Boolean(uid);

  const mountedRef = useRef(true);
  const canQueryManagerRef = useRef(canQueryManager);
  canQueryManagerRef.current = canQueryManager;
  const managerSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !uid) {
      setActiveMealRecipeIds([]);
      return;
    }

    const unsubscribe = ActiveMealService.subscribe(uid, (meal) => {
      if (!mountedRef.current) return;
      setActiveMealRecipeIds(Array.isArray(meal?.recipeIds) ? meal.recipeIds : []);
    });

    return () => {
      unsubscribe();
    };
  }, [isAuthenticated, uid]);

  const refreshManagerCounts = useCallback(async () => {
    if (!canQueryManagerRef.current) {
      setPendingSubmissionsCount(0);
      setPendingSuggestionsCount(0);
      return;
    }

    const seq = ++managerSeqRef.current;
    try {
      const [submissionsRes, suggestionsRes] = await Promise.allSettled([
        RecipeSubmissionService.listPending(),
        RecipeEditSuggestionService.listPending(),
      ]);

      if (!mountedRef.current || !canQueryManagerRef.current || seq !== managerSeqRef.current) {
        return;
      }

      if (submissionsRes.status === 'fulfilled') {
        setPendingSubmissionsCount(submissionsRes.value.length);
      }
      if (suggestionsRes.status === 'fulfilled') {
        setPendingSuggestionsCount(suggestionsRes.value.length);
      }
    } catch {
      // Non-blocking badge refresh
    }
  }, []);

  useEffect(() => {
    if (!canQueryManager) {
      managerSeqRef.current += 1;
      setPendingSubmissionsCount(0);
      setPendingSuggestionsCount(0);
      return;
    }

    void refreshManagerCounts();
  }, [canQueryManager, refreshManagerCounts]);

  const activeMealCount = activeMealRecipeIds.length;
  const pendingReviewCount = pendingSubmissionsCount + pendingSuggestionsCount;

  const value = useMemo<NavBadgesContextValue>(
    () => ({
      activeMealCount,
      activeMealRecipeIds,
      pendingSubmissionsCount,
      pendingSuggestionsCount,
      pendingReviewCount,
      refreshManagerCounts,
    }),
    [
      activeMealCount,
      activeMealRecipeIds,
      pendingSubmissionsCount,
      pendingSuggestionsCount,
      pendingReviewCount,
      refreshManagerCounts,
    ],
  );

  return <NavBadgesContext.Provider value={value}>{children}</NavBadgesContext.Provider>;
}

export function useNavBadges() {
  return useContext(NavBadgesContext);
}
