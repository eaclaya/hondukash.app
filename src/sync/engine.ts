import { synchronize, type SyncLog } from '@nozbe/watermelondb/sync';
import { Q } from '@nozbe/watermelondb';
import { database } from '@/db';
import { pullChanges } from './pull';
import { pushChanges, applyPushMappings, type PushResults } from './push';
import { fetchSyncCounts } from '@/api/sync';
import { useSyncStore } from '@/stores/sync';
import { useAuthStore } from '@/stores/auth';
import { getAuthToken } from '@/api/client';

/**
 * Force a full re-sync by resetting WDB and sync state, then bootstrapping.
 */
export async function forceFullResync(): Promise<void> {
  useSyncStore.getState().reset();

  await database.write(async () => {
    await database.unsafeResetDatabase();
  });

  await runBootstrapSync();
}

/**
 * Run a full sync cycle using WatermelonDB's synchronize().
 * Pull-then-push model: fetch server changes first, then push local changes.
 * If a sync is already in progress, waits for it to finish then runs again.
 */
export async function runSync(): Promise<void> {
  const syncStore = useSyncStore.getState();
  const authStore = useAuthStore.getState();

  if (!authStore.isAuthenticated) return;

  // If already syncing, wait for it to finish then run again
  if (syncStore.isSyncing) {
    await new Promise<void>((resolve) => {
      const unsub = useSyncStore.subscribe((state) => {
        if (!state.isSyncing) {
          unsub();
          resolve();
        }
      });
    });
    return runSync();
  }

  if (!authStore.store?.id) {
    throw new Error('No store selected. Cannot sync.');
  }

  const storeId = authStore.store.id;

  try {
    syncStore.setSyncing('pulling');

    // Fetch expected record counts for progress tracking.
    // Non-blocking: if it fails, sync continues without progress info.
    const lastSyncAt = useSyncStore.getState().lastSyncAt;
    const since = lastSyncAt ? Math.floor(lastSyncAt / 1000) : null;
    try {
      const { counts } = await fetchSyncCounts(storeId, since);
      const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
      syncStore.setTotalRecords(total);
    } catch {
      // Progress tracking is best-effort
    }

    // Accumulate push results to apply AFTER synchronize() completes.
    // Applying inside pushChanges conflicts with WDB's markLocalChangesAsSynced.
    let pendingMappings: PushResults = {};

    const log: SyncLog = {};
    await synchronize({
      database,
      sendCreatedAsUpdated: true,
      pullChanges: async ({ lastPulledAt }) => {
        return pullChanges(storeId, lastPulledAt ?? null);
      },
      pushChanges: async ({ changes }) => {
        syncStore.setSyncing('pushing');
        const c = changes as any;
        pendingMappings = await pushChanges(storeId, changes);
      },
      log
    });

    // Apply server ID mappings after sync completes
    await applyPushMappings(pendingMappings);

    // With sendCreatedAsUpdated, the server may not return success entries
    // for new records (they arrive as "updated"). Mark all is_local records
    // as synced now that synchronize() completed successfully.
    await markLocalRecordsSynced();

    const timestamp = Math.floor(Date.now() / 1000);
    syncStore.setSyncSuccess(timestamp);
  } catch (error: any) {
    syncStore.setSyncError(error.message || 'Sync failed');
    throw error;
  }
}

/**
 * After a successful sync, mark all records with is_local=true as synced.
 * This is needed because sendCreatedAsUpdated causes new records to be sent
 * as "updated", so the server may not return success entries for them.
 *
 * Safety: only mark records that actually have a server_id — records without
 * one were never accepted by the server and must stay local.
 */
async function markLocalRecordsSynced(): Promise<void> {
  const tables = ['clients', 'invoices', 'quotes'] as const;
  const updates: any[] = [];

  for (const table of tables) {
    const staleRecords = await database.get(table).query(Q.where('is_local', true)).fetch();

    for (const record of staleRecords) {
      const rec = record as any;
      // Skip records without a server_id — they were never accepted by the server
      if (!rec.serverId) continue;
      // Skip invoices that have sync errors — they need user attention
      if (table === 'invoices' && rec.syncErrorJson) continue;

      updates.push(
        record.prepareUpdate((r: any) => {
          r.isLocal = false;
        })
      );
    }
  }

  if (updates.length > 0) {
    await database.write(async () => {
      await database.batch(...updates);
    });
  }
}

/**
 * Run the initial bootstrap sync (full data download).
 */
export async function runBootstrapSync(): Promise<void> {
  const syncStore = useSyncStore.getState();
  const authStore = useAuthStore.getState();

  if (!authStore.store?.id) {
    throw new Error('No store selected. Cannot bootstrap.');
  }

  const storeId = authStore.store.id;

  try {
    syncStore.setSyncing('pulling');

    // Fetch expected record counts for progress tracking (initial sync = no last_pulled_at).
    try {
      const { counts } = await fetchSyncCounts(storeId, null);
      const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
      syncStore.setTotalRecords(total);
    } catch {
      // Progress tracking is best-effort
    }

    const log: SyncLog = {};
    await synchronize({
      database,
      sendCreatedAsUpdated: true,
      pullChanges: async () => {
        return pullChanges(storeId, null);
      },
      pushChanges: async () => {
        // No push on bootstrap
      },
      log
    });

    const timestamp = Math.floor(Date.now() / 1000);
    syncStore.setSyncSuccess(timestamp);
  } catch (error: any) {
    syncStore.setSyncError(error.message || 'Bootstrap sync failed');
    throw error;
  }
}
