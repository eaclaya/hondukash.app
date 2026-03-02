import { useState } from 'react'
import { useAuthStore } from '@/stores/auth'
import { useConfigStore } from '@/stores/config'
import { login as apiLogin, logout as apiLogout, qrLogin as apiQrLogin } from '@/api/auth'
import { getConfig } from '@/api/config'
import { setTenantDomain, setAuthToken, clearCredentials } from '@/api/client'
import { useSyncStore } from '@/stores/sync'
import { useTranslation } from '@/i18n'
import { Platform } from 'react-native'
import type { QRLoginData } from '@/shared/types'

export function useAuth() {
  const [isLoggingIn, setIsLoggingIn] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  const auth = useAuthStore()
  const syncStore = useSyncStore()
  const configStore = useConfigStore()
  const { t } = useTranslation()

  const fetchConfigAfterLogin = async () => {
    try {
      const cfg = await getConfig()
      configStore.setConfig(cfg)
    } catch {
      // Config fetch failure is non-fatal at login time
    }
  }

  const loginWithQR = async (qrData: QRLoginData) => {
    setIsLoggingIn(true)
    setLoginError(null)

    try {
      // Set tenant domain so the API client targets the right server
      await setTenantDomain(qrData.domain)

      // Exchange QR token for full auth session
      const deviceName = `${Platform.OS}-${Platform.Version}`
      const response = await apiQrLogin(qrData.token, deviceName)

      // Store auth token
      await setAuthToken(response.token)

      // Update auth state
      auth.setTenantCode(qrData.domain.split('.')[0])
      auth.setAuth({
        user: response.user,
        store: response.store,
        stores: response.stores,
        tenant: response.tenant,
      })

      // Fetch config after login
      await fetchConfigAfterLogin()

      return true
    } catch (error: any) {
      if (__DEV__) {
        console.log('=== QR LOGIN ERROR ===')
        console.log('Status:', error.response?.status)
        console.log('URL:', error.config?.baseURL + error.config?.url)
        console.log('Data:', JSON.stringify(error.response?.data, null, 2))
        console.log('===================')
      }
      const serverMsg = error.response?.data?.message
      const status = error.response?.status
      const detail = __DEV__ && status ? ` (${status}: ${serverMsg || error.message})` : ''
      setLoginError((serverMsg || t('qrScan.scanFailed')) + detail)
      return false
    } finally {
      setIsLoggingIn(false)
    }
  }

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

      // Fetch config after login
      await fetchConfigAfterLogin()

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
      configStore.clearConfig()
      syncStore.reset()
    }
  }

  return {
    login,
    loginWithQR,
    logout,
    isLoggingIn,
    loginError,
    setLoginError,
  }
}
