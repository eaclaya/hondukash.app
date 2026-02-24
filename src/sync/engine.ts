import { synchronize } from '@nozbe/watermelondb/sync'
import { database } from '@/db'
import { pullChanges } from './pull'
import { pushChanges } from './push'
import { useSyncStore } from '@/stores/sync'
import { useAuthStore } from '@/stores/auth'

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

    await synchronize({
      database,
      pullChanges: async ({ lastPulledAt }) => {
        return pullChanges(storeId, lastPulledAt)
      },
      pushChanges: async ({ changes, lastPulledAt }) => {
        syncStore.setSyncing('pushing')
        await pushChanges(storeId, changes, lastPulledAt)
      },
      migrationsEnabledAtVersion: 1,
    })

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

    await synchronize({
      database,
      pullChanges: async () => {
        // For bootstrap, pass lastPulledAt = null to get all data
        return pullChanges(storeId, null)
      },
      pushChanges: async () => {
        // No push on bootstrap
      },
      migrationsEnabledAtVersion: 1,
    })

    const timestamp = Math.floor(Date.now() / 1000)
    syncStore.setSyncSuccess(timestamp)
  } catch (error: any) {
    syncStore.setSyncError(error.message || 'Bootstrap sync failed')
    throw error
  }
}
