import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios'
import * as SecureStore from 'expo-secure-store'
import { useLocaleStore } from '@/i18n'

const TENANT_DOMAIN_KEY = 'tenant_domain'
const AUTH_TOKEN_KEY = 'auth_token'

/**
 * Axios instance configured for the mobile API.
 * Token and tenant domain are injected via interceptors.
 */
const apiClient = axios.create({
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
})

// Request interceptor: inject base URL and auth token
apiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const domain = await SecureStore.getItemAsync(TENANT_DOMAIN_KEY)
    if (domain) {
      config.baseURL = domain.startsWith('http') ? domain : `https://${domain}`
    }

    const token = await SecureStore.getItemAsync(AUTH_TOKEN_KEY)
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }

    config.headers['X-Locale'] = useLocaleStore.getState().locale

    if (__DEV__) {
      console.log(`[API] ${config.method?.toUpperCase()} ${config.baseURL}${config.url}`)
    }

    return config
  },
  (error) => Promise.reject(error)
)

// Response interceptor: handle 401 (token expired)
apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    if (error.response?.status === 401) {
      // Token expired — clear stored credentials
      await SecureStore.deleteItemAsync(AUTH_TOKEN_KEY)
      // The auth store will detect the missing token and redirect to login
    }
    return Promise.reject(error)
  }
)

/**
 * Store the tenant domain for all future requests.
 */
export async function setTenantDomain(domain: string): Promise<void> {
  await SecureStore.setItemAsync(TENANT_DOMAIN_KEY, domain)
}

/**
 * Store the auth token for all future requests.
 */
export async function setAuthToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(AUTH_TOKEN_KEY, token)
}

/**
 * Clear all stored credentials.
 */
export async function clearCredentials(): Promise<void> {
  await SecureStore.deleteItemAsync(AUTH_TOKEN_KEY)
  await SecureStore.deleteItemAsync(TENANT_DOMAIN_KEY)
}

/**
 * Get the stored auth token.
 */
export async function getAuthToken(): Promise<string | null> {
  return SecureStore.getItemAsync(AUTH_TOKEN_KEY)
}

/**
 * Get the stored tenant domain.
 */
export async function getTenantDomain(): Promise<string | null> {
  return SecureStore.getItemAsync(TENANT_DOMAIN_KEY)
}

export default apiClient
