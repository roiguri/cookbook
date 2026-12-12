import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewToken,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles, radii, spacing, statusColors, typeScale } from '@/theme';
import { Button, ModalSheet, useToast } from '@/components/ui';
import { AuthFormCard, type AuthViewMode } from '@/components/auth/AuthFormCard';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { useOnboarding } from '@/context/OnboardingContext';
import { useSession } from '@/context/SessionContext';
import { AuthService } from '@/services/auth/auth-service';
import {
  NotificationService,
  type PushPermissionStatus,
} from '@/services/users/notification-service';
import { WidgetBridge } from '@/services/native/widget-bridge';
import { DiscoverMiniCard, MealMiniCard, ShareImportMiniCard } from './OnboardingMiniCards';
import { WidgetPreviewCard, type PreviewableWidgetKey } from './WidgetPreviewCard';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const WELCOME_ART = require('../../../assets/onboarding/welcome.jpg');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const NOTIFICATIONS_ART = require('../../../assets/onboarding/notifications.jpg');

type SlideId = 'welcome' | 'meal' | 'roleFeature' | 'widgets' | 'notifications';

const WIDGET_CHOICES: ReadonlyArray<{ key: PreviewableWidgetKey; label: string }> = [
  { key: 'shortcuts', label: 'חיפוש וקיצורי דרך' },
  { key: 'daily', label: 'מה נבשל היום?' },
  { key: 'search', label: 'חיפוש מהיר' },
];

function extractFirstName(fullName?: string | null): string {
  const trimmed = String(fullName || '').trim();
  if (!trimmed) return '';
  return trimmed.split(/\s+/)[0] || '';
}

export function OnboardingModal() {
  const { visible, isReplay, completeOnboarding } = useOnboarding();
  const { user, profile, role, isAuthenticated, isApproved } = useSession();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();

  const listRef = useRef<FlatList<SlideId>>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pushStatus, setPushStatus] = useState<PushPermissionStatus | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [authView, setAuthView] = useState<AuthViewMode>('login');
  const [selectedWidget, setSelectedWidget] = useState<PreviewableWidgetKey>('shortcuts');
  const [pinningWidget, setPinningWidget] = useState(false);
  const [pinnedWidgets, setPinnedWidgets] = useState<PreviewableWidgetKey[]>([]);
  const [widgetFeedback, setWidgetFeedback] = useState<string | null>(null);
  const [enablingPush, setEnablingPush] = useState(false);

  // Reset to first slide whenever opened
  useEffect(() => {
    if (visible) {
      setActiveIndex(0);
      setEmailModalOpen(false);
      setAuthView('login');
      setWidgetFeedback(null);
      requestAnimationFrame(() => {
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
      });
    }
  }, [visible]);

  // Check push status while onboarding is visible so Slide 5 knows whether to show
  useEffect(() => {
    if (!visible || !user?.uid) {
      setPushStatus(null);
      return;
    }
    let active = true;
    void NotificationService.getStatus(user.uid).then((st) => {
      if (active) setPushStatus(st);
    });
    return () => {
      active = false;
    };
  }, [visible, user?.uid]);

  const slides = useMemo<SlideId[]>(() => {
    const out: SlideId[] = ['welcome', 'meal', 'roleFeature'];
    if (Platform.OS === 'android') {
      out.push('widgets');
    }
    const canOfferPush =
      isAuthenticated &&
      Boolean(user?.uid) &&
      (isReplay || pushStatus === 'default' || pushStatus === 'granted-unregistered');
    if (canOfferPush) {
      out.push('notifications');
    }
    return out;
  }, [isAuthenticated, user?.uid, isReplay, pushStatus]);

  const isLastSlide = activeIndex >= slides.length - 1;
  const firstName = useMemo(
    () => extractFirstName(profile?.fullName || user?.displayName),
    [profile?.fullName, user?.displayName],
  );

  const goToIndex = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(slides.length - 1, nextIndex));
      setActiveIndex(clamped);
      listRef.current?.scrollToIndex({ index: clamped, animated: true });
    },
    [slides.length],
  );

  const handleNext = useCallback(() => {
    if (activeIndex < slides.length - 1) {
      goToIndex(activeIndex + 1);
    } else {
      void completeOnboarding();
    }
  }, [activeIndex, slides.length, goToIndex, completeOnboarding]);

  const viewabilityConfigRef = useRef({ viewAreaCoveragePercentThreshold: 55 });
  const onViewableItemsChangedRef = useRef(
    ({ viewableItems }: { viewableItems: Array<ViewToken> }) => {
      const first = viewableItems[0];
      if (first && typeof first.index === 'number') {
        setActiveIndex(first.index);
      }
    },
  );

  const handleGoogleSignIn = useCallback(async () => {
    if (googleBusy) return;
    setGoogleBusy(true);
    try {
      const signedIn = await AuthService.signInWithGoogle();
      if (signedIn) {
        goToIndex(1);
      }
    } catch (err: any) {
      showToast(err?.message || 'ההתחברות עם Google נכשלה.', 'error');
    } finally {
      setGoogleBusy(false);
    }
  }, [googleBusy, goToIndex, showToast]);

  const handlePinWidget = useCallback(async () => {
    if (pinningWidget) return;
    setPinningWidget(true);
    setWidgetFeedback(null);
    try {
      const ok = await WidgetBridge.requestPinWidget(selectedWidget);
      if (ok) {
        setPinnedWidgets((prev) =>
          prev.includes(selectedWidget) ? prev : [...prev, selectedWidget],
        );
        const label = WIDGET_CHOICES.find((c) => c.key === selectedWidget)?.label || 'הווידג׳ט';
        setWidgetFeedback(`נשלח להוספה למסך הבית: ${label}`);
      } else {
        setWidgetFeedback('ניתן להוסיף ווידג׳טים בלחיצה ארוכה על מסך הבית');
      }
    } finally {
      setPinningWidget(false);
    }
  }, [pinningWidget, selectedWidget]);

  const handleEnablePush = useCallback(async () => {
    if (!user?.uid || enablingPush) return;
    setEnablingPush(true);
    try {
      const res = await NotificationService.enable(user.uid, role);
      if (res.ok) {
        showToast('התראות הופעלו בהצלחה', 'success', 2400);
      } else if (res.reason === 'denied') {
        showToast('המכשיר חסם התראות. ניתן לאפשר בהגדרות המכשיר.', 'info', 3400);
      }
      await completeOnboarding();
    } finally {
      setEnablingPush(false);
    }
  }, [user?.uid, role, enablingPush, showToast, completeOnboarding]);

  const renderSlide = useCallback(
    ({ item }: { item: SlideId }) => {
      if (item === 'welcome') {
        const heading =
          isAuthenticated && firstName
            ? `שלום ${firstName}, ברוכים הבאים לספר המשפחתי`
            : 'ברוכים הבאים לספר המשפחתי';
        const body = isAuthenticated
          ? 'כל המתכונים המשפחתיים, הארוחות המתוכננות והספרייה האישית שלכם במקום אחד.'
          : 'שמרו את המתכונים שאתם אוהבים, תכננו ארוחות בקלות ושתפו מתכונים עם המשפחה.';

        return (
          <View style={[styles.slide, { width: screenWidth }]}>
            <View style={styles.visualArea}>
              <Image source={WELCOME_ART} style={styles.artImage} resizeMode="contain" />
            </View>

            <View style={styles.copyArea}>
              <Text style={styles.heading}>{heading}</Text>
              <Text style={styles.body}>{body}</Text>
            </View>

            <View style={styles.ctaArea}>
              {isAuthenticated ? (
                <Button
                  testID="onboarding-start-btn"
                  label="התחל"
                  variant="primary"
                  size="lg"
                  fullWidth
                  onPress={handleNext}
                />
              ) : (
                <>
                  <GoogleSignInButton
                    testID="onboarding-google-btn"
                    label={googleBusy ? 'מתחבר...' : 'המשך עם Google'}
                    disabled={googleBusy}
                    onPress={() => {
                      void handleGoogleSignIn();
                    }}
                  />
                  <View style={styles.secondaryLinksRow}>
                    <Pressable
                      testID="onboarding-email-btn"
                      onPress={() => {
                        setAuthView('login');
                        setEmailModalOpen(true);
                      }}
                      hitSlop={8}
                    >
                      <Text style={styles.secondaryLinkText}>התחברות עם אימייל</Text>
                    </Pressable>
                    <Text style={styles.secondaryDot}>·</Text>
                    <Pressable testID="onboarding-guest-btn" onPress={handleNext} hitSlop={8}>
                      <Text style={styles.secondaryLinkMuted}>המשך כאורח</Text>
                    </Pressable>
                  </View>
                </>
              )}
            </View>
          </View>
        );
      }

      if (item === 'meal') {
        return (
          <View style={[styles.slide, { width: screenWidth }]}>
            <View style={styles.visualArea}>
              <MealMiniCard />
            </View>

            <View style={styles.copyArea}>
              <Text style={styles.heading}>שומרים, מתכננים ומבשלים בראש שקט</Text>
              <Text style={styles.body}>
                אספו מתכונים לספרייה האישית, צרפו אותם לארוחה וקבלו רשימת מצרכים מסודרת אוטומטית.
              </Text>
            </View>

            <View style={styles.ctaArea}>
              <Button label="הבא" variant="primary" size="lg" fullWidth onPress={handleNext} />
            </View>
          </View>
        );
      }

      if (item === 'roleFeature') {
        const heading = isApproved
          ? 'ייבוא מתכונים מכל מקום בלחיצה'
          : 'גלו מתכונים חדשים ושתפו עם המשפחה';
        const body = isApproved
          ? 'לחצו שיתוף מכל אתר, יוטיוב או צילום מסך ובחרו Cookbook. המתכון יחולץ ברקע ויחכה לכם מוכן בספרייה.'
          : 'חפשו לפי מרכיב, קטגוריה או זמן הכנה, שמרו מועדפים והציעו מתכונים חדשים לספר המשפחתי.';

        return (
          <View style={[styles.slide, { width: screenWidth }]}>
            <View style={styles.visualArea}>
              {isApproved ? <ShareImportMiniCard /> : <DiscoverMiniCard />}
            </View>

            <View style={styles.copyArea}>
              <Text style={styles.heading}>{heading}</Text>
              <Text style={styles.body}>{body}</Text>
            </View>

            <View style={styles.ctaArea}>
              <Button label="הבא" variant="primary" size="lg" fullWidth onPress={handleNext} />
            </View>
          </View>
        );
      }

      if (item === 'widgets') {
        const isAlreadyPinned = pinnedWidgets.includes(selectedWidget);
        return (
          <View style={[styles.slide, { width: screenWidth }]}>
            <View style={styles.visualArea}>
              <WidgetPreviewCard selected={selectedWidget} />
              <View style={styles.widgetSelectorRow}>
                {WIDGET_CHOICES.map((choice) => {
                  const active = selectedWidget === choice.key;
                  const pinned = pinnedWidgets.includes(choice.key);
                  return (
                    <Pressable
                      key={choice.key}
                      onPress={() => {
                        setSelectedWidget(choice.key);
                        setWidgetFeedback(null);
                      }}
                      style={[styles.widgetPill, active && styles.widgetPillActive]}
                    >
                      <Text style={[styles.widgetPillText, active && styles.widgetPillTextActive]}>
                        {pinned ? `✓ ${choice.label}` : choice.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {widgetFeedback ? (
                <View style={styles.inlineFeedbackPill}>
                  <Ionicons name="checkmark-circle" size={16} color={colors.primaryDark} />
                  <Text style={styles.inlineFeedbackText}>{widgetFeedback}</Text>
                </View>
              ) : null}
            </View>

            <View style={styles.copyArea}>
              <Text style={styles.heading}>המתכונים במרחק נגיעה ממסך הבית</Text>
              <Text style={styles.body}>
                הוסיפו ווידג׳ט לחיפוש מהיר, הצעת מתכון יומית או קיצורי דרך למתכונים שאתם מכינים הכי
                הרבה.
              </Text>
            </View>

            <View style={styles.ctaArea}>
              <Button
                testID="onboarding-pin-widget-btn"
                label={
                  pinningWidget
                    ? 'מוסיף...'
                    : isAlreadyPinned
                      ? 'הוסף שוב למסך הבית'
                      : 'הוסף ווידג׳ט למסך הבית'
                }
                variant={isAlreadyPinned ? 'secondary' : 'primary'}
                size="lg"
                fullWidth
                loading={pinningWidget}
                onPress={() => {
                  void handlePinWidget();
                }}
              />
              <Pressable onPress={handleNext} hitSlop={8} style={styles.skipActionWrap}>
                <Text style={styles.secondaryLinkMuted}>
                  {isLastSlide ? 'סיום' : isAlreadyPinned ? 'המשך' : 'אולי אחר כך'}
                </Text>
              </Pressable>
            </View>
          </View>
        );
      }

      // Slide 5: Notifications
      return (
        <View style={[styles.slide, { width: screenWidth }]}>
          <View style={styles.visualArea}>
            <Image source={NOTIFICATIONS_ART} style={styles.artImage} resizeMode="contain" />
          </View>

          <View style={styles.copyArea}>
            <Text style={styles.heading}>נעדכן רק כשצריך</Text>
            <Text style={styles.body}>
              נשלח התראה קצרה כשמתכון שייבאתם ברקע מוכן בספרייה, כשמישהו מהמשפחה משתף איתכם מתכון או
              כשמתכון ששלחתם מאושר.
            </Text>
          </View>

          <View style={styles.ctaArea}>
            <Button
              testID="onboarding-enable-push-btn"
              label={enablingPush ? 'מפעיל...' : 'הפעל התראות'}
              variant="primary"
              size="lg"
              fullWidth
              loading={enablingPush}
              onPress={() => {
                void handleEnablePush();
              }}
            />
            <Pressable
              testID="onboarding-skip-push-btn"
              onPress={() => {
                void completeOnboarding();
              }}
              hitSlop={8}
              style={styles.skipActionWrap}
            >
              <Text style={styles.secondaryLinkMuted}>לא עכשיו</Text>
            </Pressable>
          </View>
        </View>
      );
    },
    [
      screenWidth,
      isAuthenticated,
      firstName,
      googleBusy,
      isApproved,
      selectedWidget,
      pinningWidget,
      pinnedWidgets,
      widgetFeedback,
      enablingPush,
      isLastSlide,
      handleNext,
      handleGoogleSignIn,
      handlePinWidget,
      handleEnablePush,
      completeOnboarding,
    ],
  );

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        void completeOnboarding();
      }}
    >
      <View
        testID="onboarding-modal"
        style={[
          styles.container,
          {
            paddingTop: Math.max(insets.top, spacing.md) + spacing.xs,
            paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.sm,
          },
        ]}
      >
        {/* Top bar with minimal Skip */}
        <View style={styles.topBar}>
          <View style={styles.topBarSpacer} />
          {!isLastSlide ? (
            <Pressable
              testID="onboarding-skip-btn"
              onPress={() => {
                void completeOnboarding();
              }}
              hitSlop={10}
              style={styles.skipBtn}
            >
              <Text style={styles.skipBtnText}>דלג</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Swipeable Slides */}
        <FlatList
          ref={listRef}
          data={slides}
          keyExtractor={(id) => id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          bounces={false}
          renderItem={renderSlide}
          viewabilityConfig={viewabilityConfigRef.current}
          onViewableItemsChanged={onViewableItemsChangedRef.current}
          getItemLayout={(_, index) => ({
            length: screenWidth,
            offset: screenWidth * index,
            index,
          })}
          style={styles.pager}
        />

        {/* Progress dots */}
        <View style={styles.dotsRow}>
          {slides.map((id, idx) => {
            const active = idx === activeIndex;
            return (
              <Pressable
                key={id}
                onPress={() => goToIndex(idx)}
                hitSlop={6}
                style={[styles.dot, active && styles.dotActive]}
              />
            );
          })}
        </View>

        {/* Inline Email Login/Signup Sheet over Slide 1 */}
        <ModalSheet
          visible={emailModalOpen}
          title={authView === 'forgot' ? 'איפוס סיסמה' : 'התחברות עם אימייל'}
          onClose={() => setEmailModalOpen(false)}
        >
          <ScrollView
            contentContainerStyle={styles.emailSheetBody}
            keyboardShouldPersistTaps="handled"
          >
            <AuthFormCard
              authView={authView}
              onChangeAuthView={setAuthView}
              onSuccess={() => {
                setEmailModalOpen(false);
                goToIndex(1);
              }}
            />
          </ScrollView>
        </ModalSheet>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    minHeight: 36,
  },
  topBarSpacer: {
    width: 44,
  },
  skipBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  skipBtnText: {
    ...fontStyles.bodyMedium,
    fontSize: typeScale.stepMinus1,
    color: colors.ink3,
  },
  pager: {
    flex: 1,
  },
  slide: {
    flex: 1,
    paddingHorizontal: spacing.xl,
    justifyContent: 'space-between',
    paddingBottom: spacing.md,
  },
  visualArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    minHeight: 200,
  },
  artImage: {
    width: '100%',
    maxWidth: 360,
    aspectRatio: 4 / 3,
  },
  copyArea: {
    gap: spacing.sm,
    paddingVertical: spacing.md,
  },
  heading: {
    ...fontStyles.heading,
    fontSize: typeScale.step2,
    color: colors.ink,
    textAlign: 'center',
    lineHeight: 32,
  },
  body: {
    ...fontStyles.body,
    fontSize: typeScale.step0,
    color: colors.ink2,
    textAlign: 'center',
    lineHeight: 23,
  },
  ctaArea: {
    gap: spacing.sm + 2,
    paddingTop: spacing.xs,
  },
  secondaryLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  secondaryLinkText: {
    ...fontStyles.bodyMedium,
    fontSize: typeScale.stepMinus1,
    color: colors.primaryDark,
  },
  secondaryLinkMuted: {
    ...fontStyles.bodyMedium,
    fontSize: typeScale.stepMinus1,
    color: colors.ink3,
  },
  secondaryDot: {
    color: colors.ink4,
    fontSize: typeScale.step0,
  },
  skipActionWrap: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  widgetSelectorRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  widgetPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.hairlineStrong,
  },
  widgetPillActive: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  widgetPillText: {
    ...fontStyles.bodyMedium,
    fontSize: 12,
    color: colors.ink2,
  },
  widgetPillTextActive: {
    color: colors.buttonColor,
  },
  inlineFeedbackPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radii.pill,
    backgroundColor: statusColors.approvedBg,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  inlineFeedbackText: {
    ...fontStyles.bodyMedium,
    fontSize: 12.5,
    color: colors.primaryDark,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.hairlineStrong,
  },
  dotActive: {
    width: 24,
    backgroundColor: colors.primaryDark,
  },
  emailSheetBody: {
    padding: spacing.md,
  },
});
