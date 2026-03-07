import { synchronize, type SyncLog } from '@nozbe/watermelondb/sync'
import { Q } from '@nozbe/watermelondb'
import { database } from '@/db'
import { pullChanges } from './pull'
import { pushChanges, applyPushMappings, type PushResults } from './push'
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
 * Safe to call from multiple places — skips if already syncing.
 */
export async function runSync(): Promise<void> {
  const syncStore = useSyncStore.getState()
  const authStore = useAuthStore.getState()

  // Guard: skip if already syncing or not authenticated
  if (syncStore.isSyncing) return
  if (!authStore.isAuthenticated) return

  if (!authStore.store?.id) {
    throw new Error('No store selected. Cannot sync.')
  }

  const storeId = authStore.store.id

  try {
    syncStore.setSyncing('pulling')

    // Accumulate push results to apply AFTER synchronize() completes.
    // Applying inside pushChanges conflicts with WDB's markLocalChangesAsSynced.
    let pendingMappings: PushResults = {}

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
        const c = changes as any
        if (__DEV__) {
          console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
          console.log('[sync] WDB changeset (raw from synchronize):')
          for (const [table, tc] of Object.entries(c) as any) {
            const created = tc.created?.length || 0
            const updated = tc.updated?.length || 0
            const deleted = tc.deleted?.length || 0
            if (created + updated + deleted > 0) {
              console.log(`  ${table}: created=${created} updated=${updated} deleted=${deleted}`)
            }
          }
          console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━')
        }
        pendingMappings = await pushChanges(storeId, changes)
      },
      log,
    })

    if (__DEV__) {
      console.log('[sync] Done — remote:', log.remoteChangeCount, 'local:', log.localChangeCount)
    }

    // Apply server ID mappings after sync completes
    if (__DEV__) {
      console.log('[sync] pendingMappings:', JSON.stringify(pendingMappings, null, 2))
    }
    await applyPushMappings(pendingMappings)

    // With sendCreatedAsUpdated, the server may not return success entries
    // for new records (they arrive as "updated"). Mark all is_local records
    // as synced now that synchronize() completed successfully.
    await markLocalRecordsSynced()

    const timestamp = Math.floor(Date.now() / 1000)
    syncStore.setSyncSuccess(timestamp)
  } catch (error: any) {
    syncStore.setSyncError(error.message || 'Sync failed')
    throw error
  }
}

/**
 * After a successful sync, mark all records with is_local=true as synced.
 * This is needed because sendCreatedAsUpdated causes new records to be sent
 * as "updated", so the server may not return success entries for them.
 */
async function markLocalRecordsSynced(): Promise<void> {
  const tables = ['clients', 'invoices', 'quotes'] as const
  const updates: any[] = []

  for (const table of tables) {
    const staleRecords = await database.get(table)
      .query(Q.where('is_local', true))
      .fetch()

    if (__DEV__ && staleRecords.length > 0) {
      console.log(`[sync] Found ${staleRecords.length} is_local=true records in ${table}:`,
        staleRecords.map((r: any) => ({ id: r.id, serverId: r.serverId })))
    }

    for (const record of staleRecords) {
      // Skip invoices that have sync errors — they need user attention
      if (table === 'invoices' && (record as any).syncErrorJson) {
        if (__DEV__) console.log(`[sync] Skipping invoice ${record.id} — has sync errors`)
        continue
      }
      updates.push(
        record.prepareUpdate((r: any) => {
          r.isLocal = false
        })
      )
    }
  }

  if (updates.length > 0) {
    if (__DEV__) console.log('[sync] Marking', updates.length, 'local records as synced')
    await database.write(async () => {
      await database.batch(...updates)
    })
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
