import 'react-native-get-random-values'
import { useEffect, useMemo } from 'react'
import { Slot, useRouter, useSegments } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useAuthStore } from '@/stores/auth'
import { useSyncStore } from '@/stores/sync'
import { useLocaleStore } from '@/i18n'
import { useTheme, useThemeStore } from '@/theme'
import { View, ActivityIndicator, StyleSheet } from 'react-native'
import Toast from '@/components/Toast'
import type { Colors } from '@/theme'

export default function RootLayout() {
  const { isAuthenticated, isLoading, loadPersistedAuth } = useAuthStore()
  const { loadLastSync } = useSyncStore()
  const { loadPersistedLocale } = useLocaleStore()
  const { loadPersistedTheme } = useThemeStore()
  const { colors, isDark } = useTheme()
  const segments = useSegments()
  const router = useRouter()
  const styles = useMemo(() => createStyles(colors), [colors])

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
      router.replace('/(auth)/qr-scan')
    } else if (isAuthenticated && inAuthGroup) {
      router.replace('/(tabs)')
    }
  }, [isAuthenticated, isLoading, segments])

  if (isLoading) {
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
