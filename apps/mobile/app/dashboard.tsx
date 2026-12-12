import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, shadows, spacing, statusColors, typeScale } from '@/theme';
import { PressableScale, StackHeader, useToast } from '@/components/ui';
import {
  AiEnhancerSection,
  AllRecipesSection,
  AnnouncementModal,
  FailedUrlsSection,
  PushBanner,
  SubmissionsSection,
  SuggestionsSection,
  UsersAndTokensSection,
} from '@/components/dashboard';
import { useNavBadges } from '@/context/NavBadgesContext';
import { useSession } from '@/context/SessionContext';
import {
  API_TOKEN_DEFAULT_MAX_PER_USER,
  ApiTokenService,
  type ApiTokenRecord,
} from '@/services/admin/api-token-service';
import {
  FailedUrlExtractionService,
  type FailedUrlExtractionDoc,
} from '@/services/admin/failed-url-extraction-service';
import { captureError } from '@/services/logger';
import {
  RecipeEditSuggestionService,
  type RecipeEditSuggestionDoc,
} from '@/services/recipes/recipe-edit-suggestion-service';
import { RecipeService, type RecipeDoc } from '@/services/recipes/recipe-service';
import {
  RecipeSubmissionService,
  type PendingSubmissionRow,
} from '@/services/recipes/recipe-submission-service';
import { UserService, type UserProfileDoc } from '@/services/users/user-service';

export default function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const { user, profile, isManager, loading: sessionLoading } = useSession();
  const { refreshManagerCounts } = useNavBadges();
  const { showToast } = useToast();
  const [announcementOpen, setAnnouncementOpen] = useState(false);

  const canAccess = !sessionLoading && isManager && Boolean(user?.uid);
  const canAccessRef = useRef(canAccess);
  canAccessRef.current = canAccess;

  // Section data states
  const [submissions, setSubmissions] = useState<PendingSubmissionRow[]>([]);
  const [suggestions, setSuggestions] = useState<RecipeEditSuggestionDoc[]>([]);
  const [publishedRecipes, setPublishedRecipes] = useState<RecipeDoc[]>([]);
  const [users, setUsers] = useState<UserProfileDoc[]>([]);
  const [apiTokens, setApiTokens] = useState<ApiTokenRecord[]>([]);
  const [maxTokensPerUser, setMaxTokensPerUser] = useState<number>(API_TOKEN_DEFAULT_MAX_PER_USER);
  const [tokensLoadError, setTokensLoadError] = useState(false);
  const [failedUrls, setFailedUrls] = useState<FailedUrlExtractionDoc[]>([]);

  // Initial & refresh states
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [refreshingTokens, setRefreshingTokens] = useState(false);

  const hasLoadedOnceRef = useRef(false);

  // Strict P0 Manager Gate: immediately redirect guests, user, and approved to /(tabs)/home
  useEffect(() => {
    if (!sessionLoading && !isManager) {
      hasLoadedOnceRef.current = false;
      router.replace('/(tabs)/home');
    }
  }, [sessionLoading, isManager]);

  const loadSubmissions = useCallback(async () => {
    if (!canAccessRef.current) return;
    try {
      const list = await RecipeSubmissionService.listPending();
      if (canAccessRef.current) {
        setSubmissions(list);
      }
    } catch (err) {
      captureError(err, { service: 'dashboard', op: 'loadSubmissions' });
    }
  }, []);

  const loadSuggestions = useCallback(async () => {
    if (!canAccessRef.current) return;
    try {
      const list = await RecipeEditSuggestionService.listPending();
      if (canAccessRef.current) {
        setSuggestions(list);
      }
    } catch (err) {
      captureError(err, { service: 'dashboard', op: 'loadSuggestions' });
    }
  }, []);

  const loadPublishedRecipes = useCallback(async () => {
    if (!canAccessRef.current) return;
    try {
      const list = await RecipeService.listPublished();
      if (canAccessRef.current) {
        setPublishedRecipes(list);
      }
    } catch (err) {
      captureError(err, { service: 'dashboard', op: 'loadPublishedRecipes' });
    }
  }, []);

  const loadUsers = useCallback(async () => {
    if (!canAccessRef.current) return;
    try {
      const list = await UserService.listAll();
      if (canAccessRef.current) {
        setUsers(list);
      }
    } catch (err) {
      captureError(err, { service: 'dashboard', op: 'loadUsers' });
    }
  }, []);

  const loadApiTokens = useCallback(async () => {
    if (!canAccessRef.current) return;
    setRefreshingTokens(true);
    try {
      const result = await ApiTokenService.listTokens();
      if (canAccessRef.current) {
        setApiTokens(result.tokens);
        setMaxTokensPerUser(result.maxPerUser || API_TOKEN_DEFAULT_MAX_PER_USER);
        setTokensLoadError(false);
      }
    } catch {
      // Service already captured error; surface non-blocking retry state in API tokens panel
      if (canAccessRef.current) {
        setTokensLoadError(true);
      }
    } finally {
      if (canAccessRef.current) setRefreshingTokens(false);
    }
  }, []);

  const loadFailedUrls = useCallback(async () => {
    if (!canAccessRef.current) return;
    try {
      const list = await FailedUrlExtractionService.list();
      if (canAccessRef.current) {
        setFailedUrls(list);
      }
    } catch (err) {
      captureError(err, { service: 'dashboard', op: 'loadFailedUrls' });
    }
  }, []);

  const refreshAll = useCallback(
    async ({ notify = false }: { notify?: boolean } = {}) => {
      if (!canAccessRef.current) return;
      setRefreshingAll(true);
      try {
        await Promise.allSettled([
          loadSubmissions(),
          loadSuggestions(),
          loadPublishedRecipes(),
          loadUsers(),
          loadApiTokens(),
          loadFailedUrls(),
        ]);
        if (canAccessRef.current) {
          setInitialLoaded(true);
          void refreshManagerCounts();
          if (notify) {
            showToast('הנתונים עודכנו', 'info', 1800);
          }
        }
      } finally {
        if (canAccessRef.current) setRefreshingAll(false);
      }
    },
    [
      loadSubmissions,
      loadSuggestions,
      loadPublishedRecipes,
      loadUsers,
      loadApiTokens,
      loadFailedUrls,
      refreshManagerCounts,
      showToast,
    ],
  );

  // Fire manager queries ONLY once strictly authorized as manager
  useFocusEffect(
    useCallback(() => {
      if (!canAccess) return;
      if (!hasLoadedOnceRef.current) {
        hasLoadedOnceRef.current = true;
        void refreshAll();
      } else {
        // Silently refresh actionable queues when returning to dashboard
        void Promise.allSettled([loadSubmissions(), loadSuggestions(), loadFailedUrls()]);
      }
    }, [canAccess, refreshAll, loadSubmissions, loadSuggestions, loadFailedUrls]),
  );

  const usersById = useMemo(() => {
    const map: Record<string, UserProfileDoc> = {};
    for (const u of users) {
      map[u.id] = u;
    }
    return map;
  }, [users]);

  const allRecipesById = useMemo(() => {
    const map: Record<string, RecipeDoc> = {};
    for (const r of publishedRecipes) {
      map[r.id] = r;
    }
    return map;
  }, [publishedRecipes]);

  const handleUserRoleUpdated = useCallback(
    (uid: string, nextRole: 'user' | 'approved' | 'manager') => {
      setUsers((prev) => prev.map((u) => (u.id === uid ? { ...u, role: nextRole } : u)));
    },
    [],
  );

  const handleRecipesAndQueueMutated = useCallback(async () => {
    await Promise.allSettled([loadSubmissions(), loadPublishedRecipes(), refreshManagerCounts()]);
  }, [loadSubmissions, loadPublishedRecipes, refreshManagerCounts]);

  const handleSuggestionApproved = useCallback(async () => {
    await Promise.allSettled([loadSuggestions(), loadPublishedRecipes(), refreshManagerCounts()]);
  }, [loadSuggestions, loadPublishedRecipes, refreshManagerCounts]);

  const handleSuggestionRejected = useCallback(async () => {
    await Promise.allSettled([loadSuggestions(), refreshManagerCounts()]);
  }, [loadSuggestions, refreshManagerCounts]);

  const handleImageEnhancedSaved = useCallback(async () => {
    await loadPublishedRecipes();
  }, [loadPublishedRecipes]);

  // Strict P0 gate: never render dashboard content or trigger queries when unauthorized
  if (!sessionLoading && (!isManager || !user?.uid)) {
    return <Redirect href="/(tabs)/home" />;
  }
  if (!canAccess || !user?.uid) {
    return <View style={styles.screen} />;
  }

  const managerUid = user.uid;
  const isInitialLoading = !initialLoaded;

  return (
    <View testID="dashboard-screen" collapsable={false} style={styles.screen}>
      <StackHeader
        title="ממשק ניהול"
        endAction={
          <PressableScale
            testID="dashboard-refresh-btn"
            variant="icon"
            disabled={refreshingAll}
            onPress={() => {
              void refreshAll({ notify: true });
            }}
            accessibilityRole="button"
            accessibilityLabel="רענן הכל"
            style={styles.masterRefreshBtn}
          >
            {refreshingAll ? (
              <ActivityIndicator size="small" color={colors.primaryDark} />
            ) : (
              <Ionicons name="refresh" size={20} color={colors.primaryDark} />
            )}
          </PressableScale>
        }
      />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, spacing.xl) + spacing.md },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshingAll && initialLoaded}
            onRefresh={() => {
              void refreshAll();
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* Manager Push Notification Opt-In Banner */}
        <PushBanner uid={managerUid} />

        {/* Manager Announcement Composer Trigger */}
        <PressableScale
          testID="dashboard-announcement-btn"
          accessibilityRole="button"
          accessibilityLabel="שליחת הודעה למשתמשים"
          onPress={() => setAnnouncementOpen(true)}
          style={styles.announcementRow}
        >
          <View style={styles.announcementIconWrap}>
            <Ionicons name="megaphone-outline" size={18} color={colors.primaryDark} />
          </View>
          <View style={styles.announcementTextCol}>
            <Text style={styles.announcementTitle}>שליחת הודעה למשתמשים</Text>
            <Text style={styles.announcementSubtitle}>
              עדכוני גרסה, פיצ׳רים חדשים או הודעה למשפחה
            </Text>
          </View>
          <Ionicons name="chevron-back" size={18} color={colors.ink3} />
        </PressableScale>

        {/* All Dashboard Sections (Pending queues auto-expand when non-empty) */}
        <SubmissionsSection
          items={submissions}
          usersById={usersById}
          allRecipesById={allRecipesById}
          loading={isInitialLoading}
          managerUid={managerUid}
          onMutated={handleRecipesAndQueueMutated}
        />

        <SuggestionsSection
          suggestions={suggestions}
          allRecipesById={allRecipesById}
          loading={isInitialLoading}
          managerUid={managerUid}
          onApproved={handleSuggestionApproved}
          onRejected={handleSuggestionRejected}
        />

        <AllRecipesSection
          recipes={publishedRecipes}
          loading={isInitialLoading}
          managerUid={managerUid}
          onMutated={handleRecipesAndQueueMutated}
        />

        <UsersAndTokensSection
          mode="both"
          users={users}
          tokens={apiTokens}
          maxTokensPerUser={maxTokensPerUser}
          tokensLoadError={tokensLoadError}
          loadingUsers={isInitialLoading}
          refreshingTokens={refreshingTokens}
          currentManagerUid={managerUid}
          onRefreshTokens={loadApiTokens}
          onUserRoleUpdated={handleUserRoleUpdated}
          onTokensChanged={setApiTokens}
        />

        <AiEnhancerSection
          recipes={publishedRecipes}
          loading={isInitialLoading}
          managerUid={managerUid}
          onImageSaved={handleImageEnhancedSaved}
        />

        <FailedUrlsSection
          items={failedUrls}
          loading={isInitialLoading}
          onDeleted={loadFailedUrls}
        />
      </ScrollView>

      <AnnouncementModal
        visible={announcementOpen}
        managerName={profile?.fullName || user.displayName}
        onClose={() => setAnnouncementOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  masterRefreshBtn: {
    width: 38,
    height: 38,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: spacing['2xl'],
    gap: spacing.sm,
  },
  announcementRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface1,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    ...shadows.level1,
  },
  announcementIconWrap: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  announcementTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  announcementTitle: {
    ...fontStyles.bodyBold,
    fontSize: typeScale.step0,
    color: colors.ink,
    textAlign: 'left',
  },
  announcementSubtitle: {
    ...fontStyles.body,
    fontSize: 12.5,
    color: colors.ink3,
    textAlign: 'left',
  },
});
