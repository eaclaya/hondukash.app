import 'react-native-get-random-values'
import { useEffect } from 'react'
import { Slot, useRouter, useSegments } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useAuthStore } from '@/stores/auth'
import { useSyncStore } from '@/stores/sync'
import { useLocaleStore } from '@/i18n'
import { View, ActivityIndicator, StyleSheet } from 'react-native'

export default function RootLayout() {
  const { isAuthenticated, isLoading, loadPersistedAuth } = useAuthStore()
  const { loadLastSync } = useSyncStore()
  const { loadPersistedLocale } = useLocaleStore()
  const segments = useSegments()
  const router = useRouter()

  // Load persisted state on mount
  useEffect(() => {
    loadPersistedAuth()
    loadLastSync()
    loadPersistedLocale()
  }, [])

  // Redirect based on auth state
  useEffect(() => {
    if (isLoading) return

    const inAuthGroup = segments[0] === '(auth)'

    if (!isAuthenticated && !inAuthGroup) {
      router.replace('/(auth)/tenant-select')
    } else if (isAuthenticated && inAuthGroup) {
      router.replace('/(tabs)')
    }
  }, [isAuthenticated, isLoading, segments])

  if (isLoading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#1e40af" />
        <StatusBar style="dark" />
      </View>
    )
  }

  return (
    <>
      <Slot />
      <StatusBar style="auto" />
    </>
  )
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#ffffff',
  },
})
