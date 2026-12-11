import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, fontStyles } from '@/theme';
import { useImportJobs } from '@/context/ImportJobsContext';
import { useNavBadges } from '@/context/NavBadgesContext';
import { useSession } from '@/context/SessionContext';

export default function TabsLayout() {
  const { isAuthenticated, isManager } = useSession();
  const { activeMealCount, pendingReviewCount } = useNavBadges();
  const { readyCount } = useImportJobs();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 8);

  const moreBadgeCount =
    isManager && pendingReviewCount > 0
      ? pendingReviewCount
      : isAuthenticated && activeMealCount > 0
        ? activeMealCount
        : undefined;

  return (
    <View style={styles.container}>
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.surface0 },
          tabBarActiveTintColor: colors.primaryDark,
          tabBarInactiveTintColor: colors.ink3,
          tabBarAllowFontScaling: false,
          tabBarStyle: {
            backgroundColor: colors.surface1,
            borderTopColor: colors.hairline,
            borderTopWidth: 1,
            height: 58 + bottomInset,
            paddingBottom: bottomInset,
            paddingTop: 6,
          },
          tabBarItemStyle: {
            paddingHorizontal: 2,
          },
          tabBarLabelStyle: {
            fontSize: 11,
            ...fontStyles.bodyMedium,
            width: '100%',
            textAlign: 'center',
          },
        }}
      >
        <Tabs.Screen
          name="home"
          options={{
            title: 'דף הבית',
            tabBarButtonTestID: 'tab-home',
            tabBarIcon: ({ focused, color, size }) => (
              <Ionicons name={focused ? 'home' : 'home-outline'} size={size - 2} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="categories"
          options={{
            title: 'מתכונים',
            tabBarButtonTestID: 'tab-categories',
            tabBarIcon: ({ focused, color, size }) => (
              <Ionicons name={focused ? 'grid' : 'grid-outline'} size={size - 2} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="my-recipes"
          options={{
            title: 'הספרייה שלי',
            href: isAuthenticated ? '/(tabs)/my-recipes' : null,
            tabBarButtonTestID: 'tab-my-recipes',
            tabBarBadge: readyCount > 0 ? readyCount : undefined,
            tabBarBadgeStyle: {
              backgroundColor: colors.primary,
              color: colors.buttonColor,
              fontSize: 10,
              ...fontStyles.bodyBold,
            },
            tabBarIcon: ({ focused, color, size }) => (
              <Ionicons
                name={focused ? 'bookmarks' : 'bookmarks-outline'}
                size={size - 2}
                color={color}
              />
            ),
          }}
        />
        <Tabs.Screen
          name="more"
          options={{
            title: isAuthenticated ? 'פרופיל' : 'התחברות',
            tabBarButtonTestID: 'tab-more',
            tabBarBadge: moreBadgeCount,
            tabBarBadgeStyle: {
              backgroundColor:
                isManager && pendingReviewCount > 0 ? colors.secondary : colors.primary,
              color: colors.buttonColor,
              fontSize: 10,
              ...fontStyles.bodyBold,
            },
            tabBarIcon: ({ focused, color, size }) => (
              <Ionicons
                name={focused ? 'person' : 'person-outline'}
                size={size - 2}
                color={color}
              />
            ),
          }}
        />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.surface0,
  },
});
