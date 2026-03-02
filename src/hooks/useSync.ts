import { useCallback, useEffect, useRef } from 'react'
import { AppState, AppStateStatus } from 'react-native'
import { runSync, runBootstrapSync, forceFullResync } from '@/sync/engine'
import { useSyncStore } from '@/stores/sync'
import { useAuthStore } from '@/stores/auth'
import { useNetworkStatus } from './useNetworkStatus'

const SYNC_INTERVAL_MS = 15 * 60 * 1000 // 15 minutes

export function useSync() {
  const syncStore = useSyncStore()
  const authStore = useAuthStore()
  const { isConnected } = useNetworkStatus()
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const previouslyOffline = useRef(false)

  const sync = useCallback(async () => {
    if (syncStore.isSyncing || !authStore.isAuthenticated) return

    try {
      if (!syncStore.lastSyncAt) {
        await runBootstrapSync()
      } else {
        await runSync()
      }
    } catch {
      // Error already handled in sync engine
    }
  }, [syncStore.isSyncing, syncStore.lastSyncAt, authStore.isAuthenticated])

  // Sync on reconnect
  useEffect(() => {
    if (isConnected && previouslyOffline.current && authStore.isAuthenticated) {
      sync()
    }
    previouslyOffline.current = !isConnected
  }, [isConnected, authStore.isAuthenticated, sync])

  // Periodic sync
  useEffect(() => {
    if (!authStore.isAuthenticated || !isConnected) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
      return
    }

    intervalRef.current = setInterval(sync, SYNC_INTERVAL_MS)

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }
  }, [authStore.isAuthenticated, isConnected, sync])

  // Sync on app foreground
  useEffect(() => {
    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (nextState === 'active' && isConnected && authStore.isAuthenticated) {
        sync()
      }
    }

    const subscription = AppState.addEventListener('change', handleAppStateChange)
    return () => subscription.remove()
  }, [isConnected, authStore.isAuthenticated, sync])

  return {
    sync,
    bootstrap: runBootstrapSync,
    forceFullResync,
    status: syncStore.status,
    lastSyncAt: syncStore.lastSyncAt,
    isSyncing: syncStore.isSyncing,
    error: syncStore.error,
  }
}
