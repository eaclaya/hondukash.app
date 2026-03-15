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
 * Sets isSyncing before reset to prevent the tabs layout from triggering
 * a concurrent bootstrap when it sees lastSyncAt === null.
 */
export async function forceFullResync(): Promise<void> {
  const syncStore = useSyncStore.getState();

  // Set syncing FIRST to block any other sync triggers during reset
  syncStore.setSyncing('pulling');

  // Now reset state (keeps isSyncing true via setSyncing above)
  await database.write(async () => {
    await database.unsafeResetDatabase();
  });

  // Clear persisted lastSyncAt so bootstrap does a full pull
  syncStore.reset();

  // Immediately re-acquire the syncing lock before any re-render can trigger
  useSyncStore.getState().setSyncing('pulling');

  // Run bootstrap (it will skip its own isSyncing guard since we already set it)
  const authStore = useAuthStore.getState();
  if (!authStore.store?.id) {
    useSyncStore.getState().setSyncError('No store selected');
    throw new Error('No store selected. Cannot bootstrap.');
  }

  const storeId = authStore.store.id;

  try {
    try {
      const { counts } = await fetchSyncCounts(storeId, null);
      const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
      useSyncStore.getState().setTotalRecords(total);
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
        // No push on reset bootstrap
      },
      log,
    });

    const timestamp = Math.floor(Date.now() / 1000);
    useSyncStore.getState().setSyncSuccess(timestamp);
  } catch (error: any) {
    useSyncStore.getState().setSyncError(error.message || 'Reset sync failed');
    throw error;
  }
}

/** Tracks whether a sync was requested while one was already in progress. */
let pendingSyncRequest = false;

/**
 * Run a full sync cycle using WatermelonDB's synchronize().
 * Pull-then-push model: fetch server changes first, then push local changes.
 * If a sync is already in progress, queues exactly one re-run after it completes
 * (prevents both dropped syncs and infinite chain syncs).
 */
export async function runSync(): Promise<void> {
  const syncStore = useSyncStore.getState();
  const authStore = useAuthStore.getState();

  if (!authStore.isAuthenticated) return;

  // If already syncing, flag for one re-run after current sync completes
  if (syncStore.isSyncing) {
    pendingSyncRequest = true;
    return;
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
        if (__DEV__) {
          const changeSummary = Object.entries(c)
            .filter(([, v]: any) => v?.created?.length || v?.updated?.length || v?.deleted?.length)
            .map(([k, v]: any) => `${k}: ${(v.created?.length || 0) + (v.updated?.length || 0)}c/u, ${v.deleted?.length || 0}d`)
            .join(', ');
          console.log(`[sync:push] Changes to push: ${changeSummary || 'none'}`);
        }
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
  } finally {
    // If a sync was requested while we were busy, run one more time
    if (pendingSyncRequest) {
      pendingSyncRequest = false;
      runSync().catch((e) => console.warn('[sync] pending re-sync failed:', e.message));
    }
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
 * If a sync is already in progress, returns immediately.
 */
export async function runBootstrapSync(): Promise<void> {
  const syncStore = useSyncStore.getState();
  const authStore = useAuthStore.getState();

  if (!authStore.store?.id) {
    throw new Error('No store selected. Cannot bootstrap.');
  }

  // Guard against concurrent bootstrap calls from multiple useSync() instances
  if (syncStore.isSyncing) return;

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
