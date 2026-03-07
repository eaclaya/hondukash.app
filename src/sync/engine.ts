import { synchronize, type SyncLog } from '@nozbe/watermelondb/sync';
import { Q } from '@nozbe/watermelondb';
import { database } from '@/db';
import { pullChanges } from './pull';
import { pushChanges, applyPushMappings, type PushResults } from './push';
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
 * Safe to call from multiple places — skips if already syncing.
 */
export async function runSync(): Promise<void> {
  const syncStore = useSyncStore.getState();
  const authStore = useAuthStore.getState();

  // Guard: skip if already syncing or not authenticated
  if (syncStore.isSyncing) return;
  if (!authStore.isAuthenticated) return;

  if (!authStore.store?.id) {
    throw new Error('No store selected. Cannot sync.');
  }

  const storeId = authStore.store.id;

  try {
    syncStore.setSyncing('pulling');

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
 */
async function markLocalRecordsSynced(): Promise<void> {
  const tables = ['clients', 'invoices', 'quotes'] as const;
  const updates: any[] = [];

  for (const table of tables) {
    const staleRecords = await database.get(table).query(Q.where('is_local', true)).fetch();

    for (const record of staleRecords) {
      // Skip invoices that have sync errors — they need user attention
      if (table === 'invoices' && (record as any).syncErrorJson) {
        continue;
      }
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
