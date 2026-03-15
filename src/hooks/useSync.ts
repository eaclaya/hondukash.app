import { useCallback, useEffect, useRef } from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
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
  // runSync() handles deduplication internally (waits for in-progress sync).
  const sync = useCallback(async () => {
    const authState = useAuthStore.getState();
    if (!authState.isAuthenticated) return;

    try {
      const syncState = useSyncStore.getState();
      if (!syncState.lastSyncAt) {
        await runBootstrapSync();
      } else {
        await runSync();
      }
    } catch (e: any) {
      console.warn('[sync] sync failed:', e.message);
    }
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
    if (Platform.OS === 'web') {
      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          const authState = useAuthStore.getState();
          if (isConnected && authState.isAuthenticated) {
            sync();
          }
        }
      };
      document.addEventListener('visibilitychange', handleVisibilityChange);
      return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }

    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'active') {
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
