import { useEffect } from 'react'
import { View, ActivityIndicator, StyleSheet, Text } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useAuth } from '@/hooks/useAuth'
import { useAuthStore } from '@/stores/auth'

/**
 * Deep link handler for hondukash://qr-login?domain=X&token=Y
 *
 * When a user scans the QR with their phone's default camera,
 * the tenant website redirects to this scheme URL, which opens the app
 * and lands on this route.
 */
export default function QRLoginDeepLink() {
  const { domain, token } = useLocalSearchParams<{ domain: string; token: string }>()
  const { loginWithQR, loginError } = useAuth()
  const { isAuthenticated } = useAuthStore()
  const router = useRouter()

  useEffect(() => {
    if (!domain || !token) {
      router.replace('/(auth)/qr-scan')
      return
    }

    loginWithQR({ domain, token }).then((success) => {
      if (!success) {
        router.replace('/(auth)/qr-scan')
      }
      // On success, _layout.tsx redirect handles navigation to /(tabs)
    })
  }, [domain, token])

  useEffect(() => {
    if (isAuthenticated) {
      router.replace('/(tabs)')
    }
  }, [isAuthenticated])

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color="#1e40af" />
      {loginError && <Text style={styles.error}>{loginError}</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
  },
  error: {
    marginTop: 16,
    color: '#ef4444',
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 24,
  },
})
