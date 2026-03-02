import { useEffect, useCallback } from 'react'
import { useConfigStore } from '@/stores/config'
import { useAuthStore } from '@/stores/auth'
import { getConfig } from '@/api/config'

/**
 * Hook to manage app config lifecycle.
 * Fetches config on mount (when authenticated) and provides a manual refresh.
 */
export function useConfig() {
  const { config, isLoading, setConfig, loadPersistedConfig, clearConfig } = useConfigStore()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)

  const fetchConfig = useCallback(async () => {
    try {
      const cfg = await getConfig()
      setConfig(cfg)
    } catch (error) {
      if (__DEV__) {
        console.log('[Config] Failed to fetch config:', error)
      }
    }
  }, [setConfig])

  useEffect(() => {
    if (isAuthenticated) {
      loadPersistedConfig().then(() => fetchConfig())
    } else {
      clearConfig()
    }
  }, [isAuthenticated, loadPersistedConfig, fetchConfig, clearConfig])

  return { config, isLoading, refreshConfig: fetchConfig }
}
