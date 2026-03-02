import { useEffect, useMemo } from 'react'
import { View, ActivityIndicator, StyleSheet, Text } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { useAuth } from '@/hooks/useAuth'
import { useAuthStore } from '@/stores/auth'
import { useTheme } from '@/theme'
import type { Colors } from '@/theme'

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
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])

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
      <ActivityIndicator size="large" color={colors.primary} />
      {loginError && <Text style={styles.error}>{loginError}</Text>}
    </View>
  )
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: c.bgSecondary,
    },
    error: {
      marginTop: 16,
      color: c.danger,
      fontSize: 14,
      textAlign: 'center',
      paddingHorizontal: 24,
    },
  })
