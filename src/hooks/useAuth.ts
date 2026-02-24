import { useState } from 'react'
import { useAuthStore } from '@/stores/auth'
import { login as apiLogin, logout as apiLogout } from '@/api/auth'
import { setTenantDomain, setAuthToken, clearCredentials } from '@/api/client'
import { useSyncStore } from '@/stores/sync'
import { useTranslation } from '@/i18n'
import { Platform } from 'react-native'

export function useAuth() {
  const [isLoggingIn, setIsLoggingIn] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  const auth = useAuthStore()
  const syncStore = useSyncStore()
  const { t } = useTranslation()

  const login = async (email: string, password: string) => {
    if (!auth.tenantCode) {
      setLoginError(t('auth.businessCodeMissing'))
      return false
    }

    setIsLoggingIn(true)
    setLoginError(null)

    try {
      // Set tenant domain for API calls
      const domain = `${auth.tenantCode}.hondukash.com`
      await setTenantDomain(domain)

      const deviceName = `${Platform.OS}-${Platform.Version}`
      const response = await apiLogin(email, password, deviceName)

      // Store auth token
      await setAuthToken(response.token)

      // Update auth state
      auth.setAuth({
        user: response.user,
        store: response.store,
        stores: response.stores,
        tenant: response.tenant,
      })

      return true
    } catch (error: any) {
      if (__DEV__) {
        console.log('=== LOGIN ERROR ===')
        console.log('Status:', error.response?.status)
        console.log('URL:', error.config?.baseURL + error.config?.url)
        console.log('Data:', JSON.stringify(error.response?.data, null, 2))
        console.log('===================')
      }
      const message =
        error.response?.data?.message ||
        error.response?.data?.errors?.email?.[0] ||
        t('auth.loginFailed')
      setLoginError(message)
      return false
    } finally {
      setIsLoggingIn(false)
    }
  }

  const logout = async () => {
    try {
      await apiLogout()
    } catch {
      // Ignore network errors on logout
    } finally {
      await clearCredentials()
      auth.clearAuth()
      syncStore.reset()
    }
  }

  return {
    login,
    logout,
    isLoggingIn,
    loginError,
    setLoginError,
  }
}
