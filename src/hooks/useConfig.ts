import { useEffect, useCallback } from 'react';
import { useConfigStore } from '@/stores/config';
import { useAuthStore } from '@/stores/auth';
import { refreshAppConfig, refreshTokenIfDue } from '@/api/session';

/**
 * Hook to manage app config lifecycle.
 * Fetches config on mount (when authenticated) and provides a manual refresh.
 */
export function useConfig() {
  const { config, isLoading, loadPersistedConfig, clearConfig } = useConfigStore();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  const fetchConfig = useCallback(async () => {
    try {
      await refreshAppConfig();
    } catch (error) {}
    refreshTokenIfDue().catch(() => {});
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      loadPersistedConfig().then(() => fetchConfig());
    } else {
      clearConfig();
    }
  }, [isAuthenticated, loadPersistedConfig, fetchConfig, clearConfig]);

  return { config, isLoading, refreshConfig: fetchConfig };
}
