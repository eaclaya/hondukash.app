import { useEffect, useMemo } from 'react'
import { Tabs, useRouter } from 'expo-router'
import { StyleSheet, View } from 'react-native'
import { CommonActions, getFocusedRouteNameFromRoute, type RouteProp, type ParamListBase } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { HomeIcon, InvoicesIcon, ClientsIcon, ProductsIcon, SettingsIcon } from '@/components/TabIcons'
import InitialSyncOverlay from '@/components/InitialSyncOverlay'
import { useTranslation } from '@/i18n'
import { useTheme } from '@/theme'
import { useConfig } from '@/hooks/useConfig'
import { useErrorIndicators } from '@/hooks/useErrorIndicators'
import { useFeatureAccess } from '@/hooks/useFeatureAccess'
import { useSync } from '@/hooks/useSync'
import { useSyncStore } from '@/stores/sync'
import type { Colors } from '@/theme'

export default function TabLayout() {
  const router = useRouter()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  useConfig()
  const { invoiceErrors } = useErrorIndicators()
  const { canViewInvoices, canViewQuotes } = useFeatureAccess()
  const invoicesTabTitle = !canViewInvoices && canViewQuotes ? t('tabs.quotes') : t('tabs.invoices')
  const styles = useMemo(() => createStyles(colors), [colors])
  const tabBarStyle = useMemo(
    () => [styles.tabBar, { paddingBottom: Math.max(insets.bottom, 4) }],
    [styles, insets.bottom],
  )

  // The tab bar belongs to browse screens only (each stack's `index`). Detail,
  // create, edit and selection screens hide it so their primary action has the
  // bottom of the screen to itself.
  const tabBarFor = (route: RouteProp<ParamListBase, string>) => {
    const nested = getFocusedRouteNameFromRoute(route)
    return nested && nested !== 'index' ? { display: 'none' as const } : tabBarStyle
  }

  const { sync } = useSync()
  const isSyncing = useSyncStore((s) => s.isSyncing)
  const lastSyncAt = useSyncStore((s) => s.lastSyncAt)
  const hasLoadedLastSync = useSyncStore((s) => s.hasLoadedLastSync)
  const isInitialSync = hasLoadedLastSync && lastSyncAt === null

  // Auto-trigger initial sync when the tabs mount for the first time
  useEffect(() => {
    if (isInitialSync && !isSyncing) {
      sync()
    }
  }, [isInitialSync])

  // Wait for persisted sync state to load before deciding what to show
  if (!hasLoadedLastSync) return null

  // Show full-screen sync progress until the first sync completes
  if (isInitialSync) {
    return <InitialSyncOverlay />
  }

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.placeholder,
        tabBarLabelStyle: styles.tabLabel,
        tabBarStyle,
        headerStyle: styles.header,
        headerTitleStyle: styles.headerTitle,
        headerTintColor: colors.text,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.home'),
          tabBarIcon: ({ color, focused }) => <HomeIcon color={color} active={focused} />,
          headerTitle: 'HonduKash',
        }}
      />
      <Tabs.Screen
        name="invoices"
        options={({ route }) => ({
          tabBarStyle: tabBarFor(route),
          title: invoicesTabTitle,
          tabBarIcon: ({ color, focused }) => (
            <View>
              <InvoicesIcon color={color} active={focused} />
              {invoiceErrors > 0 && <View style={styles.errorDot} />}
            </View>
          ),
          headerShown: false,
        })}
        listeners={({ navigation }) => ({
          tabPress: (e) => {
            if (navigation.isFocused()) {
              const state = navigation.getState()
              const route = state?.routes?.[state?.index]
              const nestedState = route?.state
              if (nestedState) {
                const activeRouteName = nestedState.routes[nestedState.index].name
                if (activeRouteName !== 'index' && route?.name) {
                  e.preventDefault()
                  const routes = state.routes.map((r: any, idx: number) => {
                    if (idx === state.index) {
                      return {
                        ...r,
                        state: {
                          index: 0,
                          routes: [{ name: 'index' }],
                        },
                      }
                    }
                    return r
                  })
                  navigation.dispatch(
                    CommonActions.reset({
                      ...state,
                      routes,
                    })
                  )
                }
              }
            }
          },
        })}
      />
      <Tabs.Screen
        name="clients"
        options={({ route }) => ({
          tabBarStyle: tabBarFor(route),
          title: t('tabs.clients'),
          tabBarIcon: ({ color, focused }) => <ClientsIcon color={color} active={focused} />,
          headerShown: false,
        })}
        listeners={({ navigation }) => ({
          tabPress: (e) => {
            if (navigation.isFocused()) {
              const state = navigation.getState()
              const route = state?.routes?.[state?.index]
              const nestedState = route?.state
              if (nestedState) {
                const activeRouteName = nestedState.routes[nestedState.index].name
                if (activeRouteName !== 'index' && route?.name) {
                  e.preventDefault()
                  const routes = state.routes.map((r: any, idx: number) => {
                    if (idx === state.index) {
                      return {
                        ...r,
                        state: {
                          index: 0,
                          routes: [{ name: 'index' }],
                        },
                      }
                    }
                    return r
                  })
                  navigation.dispatch(
                    CommonActions.reset({
                      ...state,
                      routes,
                    })
                  )
                }
              }
            }
          },
        })}
      />
      <Tabs.Screen
        name="products"
        options={({ route }) => ({
          tabBarStyle: tabBarFor(route),
          title: t('tabs.products'),
          tabBarIcon: ({ color, focused }) => <ProductsIcon color={color} active={focused} />,
          headerShown: false,
        })}
        listeners={({ navigation }) => ({
          tabPress: (e) => {
            if (navigation.isFocused()) {
              const state = navigation.getState()
              const route = state?.routes?.[state?.index]
              const nestedState = route?.state
              if (nestedState) {
                const activeRouteName = nestedState.routes[nestedState.index].name
                if (activeRouteName !== 'index' && route?.name) {
                  e.preventDefault()
                  const routes = state.routes.map((r: any, idx: number) => {
                    if (idx === state.index) {
                      return {
                        ...r,
                        state: {
                          index: 0,
                          routes: [{ name: 'index' }],
                        },
                      }
                    }
                    return r
                  })
                  navigation.dispatch(
                    CommonActions.reset({
                      ...state,
                      routes,
                    })
                  )
                }
              }
            }
          },
        })}
      />
      <Tabs.Screen
        name="settings"
        options={({ route }) => ({
          tabBarStyle: tabBarFor(route),
          title: t('tabs.settings'),
          tabBarIcon: ({ color, focused }) => <SettingsIcon color={color} active={focused} />,
          headerShown: false,
        })}
      />
    </Tabs>
  )
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    tabBar: {
      backgroundColor: c.bg,
      borderTopWidth: 1,
      borderTopColor: c.border,
      paddingTop: 4,
    },
    tabLabel: {
      fontSize: 10,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      letterSpacing: 0.02,
    },
    header: {
      backgroundColor: c.bg,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    headerTitle: {
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      fontSize: 18,
      color: c.text,
      letterSpacing: -0.72,
    },
    errorDot: {
      position: 'absolute',
      top: -2,
      right: -4,
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: '#E53935',
    },
  })
