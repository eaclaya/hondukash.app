import { create } from 'zustand'
import * as SecureStore from '@/lib/storage'
import type { SyncStatus } from '@/shared/types'

const LAST_SYNC_KEY = 'last_sync_at'

interface SyncState {
  status: SyncStatus
  lastSyncAt: number | null
  error: string | null
  isSyncing: boolean
  /** Whether loadLastSync() has completed (prevents flash of sync overlay on re-login) */
  hasLoadedLastSync: boolean

  // Progress tracking
  totalRecords: number | null
  pulledRecords: number
  currentEntity: string | null

  // Actions
  setSyncing: (status: SyncStatus) => void
  setSyncSuccess: (timestamp: number) => void
  setSyncError: (error: string) => void
  setTotalRecords: (total: number) => void
  addPulledRecords: (count: number, entity: string) => void
  loadLastSync: () => Promise<void>
  reset: (keepSyncing?: boolean) => void
}

export const useSyncStore = create<SyncState>((set) => ({
  status: 'idle',
  lastSyncAt: null,
  error: null,
  isSyncing: false,
  hasLoadedLastSync: false,
  totalRecords: null,
  pulledRecords: 0,
  currentEntity: null,

  setSyncing: (status) => {
    set({
      status,
      isSyncing: status === 'pulling' || status === 'pushing',
      error: status === 'error' ? undefined : null,
      // Reset progress when starting a new pull
      ...(status === 'pulling' ? { totalRecords: null, pulledRecords: 0, currentEntity: null } : {}),
    })
  },

  setSyncSuccess: (timestamp) => {
    set({
      status: 'success',
      lastSyncAt: timestamp,
      isSyncing: false,
      error: null,
      totalRecords: null,
      pulledRecords: 0,
      currentEntity: null,
    })
    SecureStore.setItemAsync(LAST_SYNC_KEY, String(timestamp)).catch(() => {})
  },

  setSyncError: (error) => {
    set({
      status: 'error',
      isSyncing: false,
      error,
      totalRecords: null,
      pulledRecords: 0,
      currentEntity: null,
    })
  },

  setTotalRecords: (total) => {
    set({ totalRecords: total })
  },

  addPulledRecords: (count, entity) => {
    set((state) => ({
      pulledRecords: state.pulledRecords + count,
      currentEntity: entity,
    }))
  },

  loadLastSync: async () => {
    try {
      const stored = await SecureStore.getItemAsync(LAST_SYNC_KEY)
      if (stored) {
        set({ lastSyncAt: Number(stored), hasLoadedLastSync: true })
      } else {
        set({ hasLoadedLastSync: true })
      }
    } catch {
      set({ hasLoadedLastSync: true })
    }
  },

  reset: (keepSyncing?: boolean) => {
    set({
      status: keepSyncing ? 'pulling' : 'idle',
      lastSyncAt: null,
      error: null,
      isSyncing: keepSyncing ?? false,
      totalRecords: null,
      pulledRecords: 0,
      currentEntity: null,
    })
    SecureStore.deleteItemAsync(LAST_SYNC_KEY).catch(() => {})
  },
}))
