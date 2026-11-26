import 'react-native-get-random-values'
import { useEffect, useRef, useMemo } from 'react'
import { Slot, useRouter, useSegments } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useAuthStore } from '@/stores/auth'
import { useSyncStore } from '@/stores/sync'
import { useLocaleStore, useTranslation } from '@/i18n'
import { useTheme, useThemeStore } from '@/theme'
import { View, ActivityIndicator, StyleSheet, Platform } from 'react-native'
import Toast, { showToast } from '@/components/Toast'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { useFonts, DMSans_400Regular, DMSans_500Medium, DMSans_600SemiBold, DMSans_700Bold, DMSans_800ExtraBold } from '@expo-google-fonts/dm-sans'
import type { Colors } from '@/theme'
import { installQaBridge } from '@/lib/qa_bridge'

installQaBridge()

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    DMSans_800ExtraBold,
  })
  const { isAuthenticated, isLoading, loadPersistedAuth } = useAuthStore()
  const { loadLastSync } = useSyncStore()
  const { loadPersistedLocale } = useLocaleStore()
  const { loadPersistedTheme } = useThemeStore()
  const { colors, isDark } = useTheme()
  const segments = useSegments()
  const router = useRouter()
  const styles = useMemo(() => createStyles(colors), [colors])

  const { isConnected } = useNetworkStatus()
  const { t } = useTranslation()
  const prevConnected = useRef<boolean | null>(null)

  // Show toast on connectivity changes (skip initial resolution)
  useEffect(() => {
    if (prevConnected.current === null) {
      // First value from NetInfo — store it, don't toast
      if (isConnected !== null) prevConnected.current = isConnected
      return
    }
    if (isConnected !== null && isConnected !== prevConnected.current) {
      prevConnected.current = isConnected
      if (isConnected) {
        showToast(t('common.online'), 'success')
      } else {
        showToast(t('common.offline'), 'warning')
      }
    }
  }, [isConnected, t])

  // Load persisted state on mount
  useEffect(() => {
    loadPersistedAuth()
    loadLastSync()
    loadPersistedLocale()
    loadPersistedTheme()
  }, [])

  // Redirect based on auth state
  useEffect(() => {
    if (isLoading) return

    const inAuthGroup = segments[0] === '(auth)'

    if (!isAuthenticated && !inAuthGroup) {
      router.replace(Platform.OS === 'web' ? '/(auth)/tenant-select' : '/(auth)/qr-scan')
    } else if (isAuthenticated && inAuthGroup) {
      router.replace('/(tabs)')
    }
  }, [isAuthenticated, isLoading, segments])

  if (isLoading || !fontsLoaded) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.primary} />
        <StatusBar style={isDark ? 'light' : 'dark'} />
      </View>
    )
  }

  return (
    <>
      <Slot />
      <Toast />
      <StatusBar style={isDark ? 'light' : 'dark'} />
    </>
  )
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    loading: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: c.bg,
    },
  })
