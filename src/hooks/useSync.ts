import { useCallback, useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { runSync, runBootstrapSync, forceFullResync } from '@/sync/engine';
import { useSyncStore } from '@/stores/sync';
import { useAuthStore } from '@/stores/auth';
import { useNetworkStatus } from './useNetworkStatus';

const SYNC_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

export function useSync() {
  // Use selectors so re-renders only happen when these specific values change
  const status = useSyncStore((s) => s.status);
  const lastSyncAt = useSyncStore((s) => s.lastSyncAt);
  const isSyncing = useSyncStore((s) => s.isSyncing);
  const error = useSyncStore((s) => s.error);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const { isConnected } = useNetworkStatus();
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const previouslyOffline = useRef(false);

  // Stable sync function — reads store state at call time, not render time.
  // This prevents cascading re-renders when sync status changes.
  const sync = useCallback(async () => {
    const syncState = useSyncStore.getState();
    const authState = useAuthStore.getState();

    if (syncState.isSyncing) {
      return;
    }
    if (!authState.isAuthenticated) {
      return;
    }

    try {
      if (!syncState.lastSyncAt) {
        await runBootstrapSync();
      } else {
        await runSync();
      }
    } catch (e) {}
  }, []);

  // Sync on reconnect
  useEffect(() => {
    if (isConnected && previouslyOffline.current && isAuthenticated) {
      sync();
    }
    previouslyOffline.current = !isConnected;
  }, [isConnected, isAuthenticated, sync]);

  // Periodic sync
  useEffect(() => {
    if (!isAuthenticated || !isConnected) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    intervalRef.current = setInterval(sync, SYNC_INTERVAL_MS);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [isAuthenticated, isConnected, sync]);

  // Sync on app foreground
  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'active') {
        // Read fresh state at event time, not stale closure values
        const authState = useAuthStore.getState();
        if (isConnected && authState.isAuthenticated) {
          sync();
        }
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription.remove();
  }, [isConnected, sync]);

  return {
    sync,
    bootstrap: runBootstrapSync,
    forceFullResync,
    status,
    lastSyncAt,
    isSyncing,
    error
  };
}
