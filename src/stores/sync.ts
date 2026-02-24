import { create } from 'zustand'
import * as SecureStore from 'expo-secure-store'
import type { SyncStatus } from '@/shared/types'

const LAST_SYNC_KEY = 'last_sync_at'

interface SyncState {
  status: SyncStatus
  lastSyncAt: number | null
  error: string | null
  isSyncing: boolean

  // Actions
  setSyncing: (status: SyncStatus) => void
  setSyncSuccess: (timestamp: number) => void
  setSyncError: (error: string) => void
  loadLastSync: () => Promise<void>
  reset: () => void
}

export const useSyncStore = create<SyncState>((set) => ({
  status: 'idle',
  lastSyncAt: null,
  error: null,
  isSyncing: false,

  setSyncing: (status) => {
    set({
      status,
      isSyncing: status === 'pulling' || status === 'pushing',
      error: status === 'error' ? undefined : null,
    })
  },

  setSyncSuccess: (timestamp) => {
    set({
      status: 'success',
      lastSyncAt: timestamp,
      isSyncing: false,
      error: null,
    })
    SecureStore.setItemAsync(LAST_SYNC_KEY, String(timestamp)).catch(() => {})
  },

  setSyncError: (error) => {
    set({
      status: 'error',
      isSyncing: false,
      error,
    })
  },

  loadLastSync: async () => {
    try {
      const stored = await SecureStore.getItemAsync(LAST_SYNC_KEY)
      if (stored) {
        set({ lastSyncAt: Number(stored) })
      }
    } catch {
      // Ignore
    }
  },

  reset: () => {
    set({
      status: 'idle',
      lastSyncAt: null,
      error: null,
      isSyncing: false,
    })
    SecureStore.deleteItemAsync(LAST_SYNC_KEY).catch(() => {})
  },
}))
