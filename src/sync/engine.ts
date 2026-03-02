import { synchronize, type SyncLog } from '@nozbe/watermelondb/sync'
import { database } from '@/db'
import { pullChanges } from './pull'
import { pushChanges } from './push'
import { useSyncStore } from '@/stores/sync'
import { useAuthStore } from '@/stores/auth'
import { getAuthToken } from '@/api/client'

/**
 * Force a full re-sync by resetting WDB and sync state, then bootstrapping.
 */
export async function forceFullResync(): Promise<void> {
  useSyncStore.getState().reset()

  await database.write(async () => {
    await database.unsafeResetDatabase()
  })

  await runBootstrapSync()
}

/**
 * Run a full sync cycle using WatermelonDB's synchronize().
 * Pull-then-push model: fetch server changes first, then push local changes.
 */
export async function runSync(): Promise<void> {
  const syncStore = useSyncStore.getState()
  const authStore = useAuthStore.getState()

  if (!authStore.store?.id) {
    throw new Error('No store selected. Cannot sync.')
  }

  const storeId = authStore.store.id

  try {
    syncStore.setSyncing('pulling')

    const log: SyncLog = {}
    await synchronize({
      database,
      sendCreatedAsUpdated: true,
      pullChanges: async ({ lastPulledAt }) => {
        if (__DEV__) console.log('[sync] pullChanges lastPulledAt:', lastPulledAt)
        return pullChanges(storeId, lastPulledAt ?? null)
      },
      pushChanges: async ({ changes }) => {
        syncStore.setSyncing('pushing')
        await pushChanges(storeId, changes)
      },
      log,
    })

    if (__DEV__) {
      console.log('[sync] Done — remote:', log.remoteChangeCount, 'local:', log.localChangeCount)
    }

    const timestamp = Math.floor(Date.now() / 1000)
    syncStore.setSyncSuccess(timestamp)
  } catch (error: any) {
    syncStore.setSyncError(error.message || 'Sync failed')
    throw error
  }
}

/**
 * Run the initial bootstrap sync (full data download).
 */
export async function runBootstrapSync(): Promise<void> {
  const syncStore = useSyncStore.getState()
  const authStore = useAuthStore.getState()

  if (!authStore.store?.id) {
    throw new Error('No store selected. Cannot bootstrap.')
  }

  const storeId = authStore.store.id

  try {
    syncStore.setSyncing('pulling')

    const log: SyncLog = {}
    await synchronize({
      database,
      sendCreatedAsUpdated: true,
      pullChanges: async () => {
        if (__DEV__) console.log('[sync:bootstrap] pullChanges (fresh, since=null)')
        return pullChanges(storeId, null)
      },
      pushChanges: async () => {
        // No push on bootstrap
      },
      log,
    })

    if (__DEV__) {
      console.log('[sync:bootstrap] Done — remote:', log.remoteChangeCount)
    }

    const timestamp = Math.floor(Date.now() / 1000)
    syncStore.setSyncSuccess(timestamp)
  } catch (error: any) {
    syncStore.setSyncError(error.message || 'Bootstrap sync failed')
    throw error
  }
}
