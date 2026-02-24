import * as syncApi from '@/api/sync'
import type { SyncPullResult } from '@nozbe/watermelondb/sync'

/**
 * Pull adapter for WatermelonDB synchronize().
 * Fetches changes from the server since the last pull timestamp.
 */
export async function pullChanges(
  storeId: string,
  lastPulledAt: number | null
): Promise<SyncPullResult> {
  if (lastPulledAt === null || lastPulledAt === 0) {
    // Bootstrap: get all data
    const data = await syncApi.bootstrap(storeId)
    return {
      changes: sanitizeChanges(data.changes),
      timestamp: data.timestamp,
    }
  }

  // Delta pull
  const data = await syncApi.pull(storeId, lastPulledAt)
  return {
    changes: sanitizeChanges(data.changes),
    timestamp: data.timestamp,
  }
}

/**
 * Sanitize server changes to match WatermelonDB's expected format.
 * WatermelonDB expects each record to have an `id` field.
 */
function sanitizeChanges(changes: Record<string, any>): Record<string, any> {
  const sanitized: Record<string, any> = {}

  for (const [table, tableChanges] of Object.entries(changes)) {
    sanitized[table] = {
      created: (tableChanges.created || []).map((record: any) => sanitizeRecord(record, table)),
      updated: (tableChanges.updated || []).map((record: any) => sanitizeRecord(record, table)),
      deleted: tableChanges.deleted || [],
    }
  }

  return sanitized
}

/**
 * Ensure each record has proper field mapping for WatermelonDB.
 * Server sends `id` as the server UUID, which becomes `server_id` locally.
 * WatermelonDB generates its own `id`.
 */
function sanitizeRecord(record: any, table: string): any {
  const sanitized = { ...record }

  // Map server_id from the server's id field
  if (!sanitized.server_id && sanitized.id) {
    sanitized.server_id = sanitized.id
  }

  // For clients, map address object to address_json string
  if (table === 'clients' && sanitized.address && typeof sanitized.address === 'object') {
    sanitized.address_json = JSON.stringify(sanitized.address)
    delete sanitized.address
  }

  // Ensure boolean fields are actual booleans
  const boolFields = ['is_service', 'is_active', 'is_default', 'is_synced']
  for (const field of boolFields) {
    if (field in sanitized) {
      sanitized[field] = Boolean(sanitized[field])
    }
  }

  // Server-synced records are always synced
  if (['clients', 'invoices'].includes(table)) {
    sanitized.is_synced = true
  }

  return sanitized
}
