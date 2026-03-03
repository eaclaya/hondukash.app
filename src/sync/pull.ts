import { fetchSyncPage } from '@/api/sync'
import type { SyncPullResult } from '@nozbe/watermelondb/sync'

/**
 * All sync endpoints to fetch. Each returns its own changes in WDB format.
 */
const SYNC_ENDPOINTS = [
  'products',
  'product-stores',
  'clients',
  'invoices',
  'invoice-items',
  'quotes',
  'quote-items',
  'price-lists',
  'price-list-products',
  'categories',
  'tax-rates',
] as const

/**
 * Pull adapter for WatermelonDB synchronize().
 * Fetches all entity endpoints in parallel, paginating where needed.
 * The API already returns data in WDB sync format:
 *   { changes: { table: { created, updated, deleted } }, timestamp, pagination }
 */
export async function pullChanges(
  storeId: string,
  lastPulledAt: number | null,
  token?: string
): Promise<SyncPullResult> {
  // Convert WDB milliseconds to API seconds
  const since = lastPulledAt ? Math.floor(lastPulledAt / 1000) : null

  // Fetch all endpoints in parallel
  const results = await Promise.all(
    SYNC_ENDPOINTS.map((endpoint) => fetchAllPages(endpoint, storeId, since))
  )

  // Merge all entity changes into one WDB changes object
  const changes: Record<string, { created: any[]; updated: any[]; deleted: string[] }> = {}
  let latestTimestamp = 0

  for (const { changes: entityChanges, timestamp } of results) {
    if (timestamp > latestTimestamp) latestTimestamp = timestamp

    for (const [table, tableChanges] of Object.entries(entityChanges)) {
      if (!changes[table]) {
        changes[table] = { created: [], updated: [], deleted: [] }
      }
      // Send all records as updated (works with sendCreatedAsUpdated flag).
      // WDB will create records that don't exist locally, update those that do.
      const sanitizedCreated = tableChanges.created.map((r: any) => sanitizeRecord(r, table))
      const sanitizedUpdated = tableChanges.updated.map((r: any) => sanitizeRecord(r, table))
      changes[table].updated.push(...sanitizedCreated, ...sanitizedUpdated)
      changes[table].deleted.push(...tableChanges.deleted)
    }
  }

  if (__DEV__) {
    const summary = Object.entries(changes).map(
      ([table, { created, updated, deleted }]) =>
        `${table}: +${created.length} ~${updated.length} -${deleted.length}`
    )
    console.log('[sync:pull] Changes summary:', summary.join(', '))
  }

  // Return timestamp in milliseconds for WDB
  return { changes, timestamp: latestTimestamp * 1000 }
}

/**
 * Fetch all pages for a single endpoint, merging changes across pages.
 */
async function fetchAllPages(
  endpoint: string,
  storeId: string,
  since: number | null,
): Promise<{ changes: Record<string, { created: any[]; updated: any[]; deleted: string[] }>; timestamp: number }> {
  const mergedChanges: Record<string, { created: any[]; updated: any[]; deleted: string[] }> = {}
  let cursor: string | null = null
  let timestamp = 0

  let pageCount = 0
  const MAX_PAGES = 50

  do {
    pageCount++
    const page = await fetchSyncPage(endpoint, storeId, since, cursor)
    timestamp = page.timestamp

    if (__DEV__) {
      const recordCount = Object.values(page.changes).reduce(
        (sum, t) => sum + (t.created?.length || 0) + (t.updated?.length || 0), 0
      )
      console.log(`[sync:pull] ${endpoint} page ${pageCount}: ${recordCount} records, has_more=${page.pagination?.has_more}, cursor=${page.pagination?.next_cursor}, since=${since}`)
    }

    // Merge this page's changes
    for (const [table, tableChanges] of Object.entries(page.changes)) {
      if (!mergedChanges[table]) {
        mergedChanges[table] = { created: [], updated: [], deleted: [] }
      }
      if (tableChanges.created) mergedChanges[table].created.push(...tableChanges.created)
      if (tableChanges.updated) mergedChanges[table].updated.push(...tableChanges.updated)
      if (tableChanges.deleted) mergedChanges[table].deleted.push(...tableChanges.deleted)
    }

    cursor = page.pagination?.has_more ? page.pagination.next_cursor : null

    if (pageCount >= MAX_PAGES) {
      console.warn(`[sync:pull] ${endpoint} hit max page limit (${MAX_PAGES}), stopping pagination`)
      break
    }
  } while (cursor)

  if (__DEV__) {
    for (const [table, { created, updated, deleted }] of Object.entries(mergedChanges)) {
      console.log(`[sync:pull] ${endpoint} → ${table}: +${created.length} ~${updated.length} -${deleted.length}`)
    }
  }

  return { changes: mergedChanges, timestamp }
}

/**
 * Sanitize a server record for WatermelonDB storage.
 * Handles field renames and type conversions.
 */
function sanitizeRecord(record: any, table: string): any {
  const sanitized = { ...record }

  // Convert address object → address_json string for clients
  if (table === 'clients' && sanitized.address && typeof sanitized.address === 'object') {
    sanitized.address_json = JSON.stringify(sanitized.address)
    delete sanitized.address
  }

  // Convert location object → location_json string for clients
  if (table === 'clients' && sanitized.location && typeof sanitized.location === 'object') {
    sanitized.location_json = JSON.stringify(sanitized.location)
    delete sanitized.location
  }

  // Convert meta array/object → meta_json string for invoices/quotes
  if ('meta' in sanitized && sanitized.meta !== undefined) {
    sanitized.meta_json = typeof sanitized.meta === 'string'
      ? sanitized.meta
      : JSON.stringify(sanitized.meta)
    delete sanitized.meta
  }

  // Convert tags array/object → tags_json string for invoices/quotes
  if ('tags' in sanitized && sanitized.tags !== undefined) {
    sanitized.tags_json = typeof sanitized.tags === 'string'
      ? sanitized.tags
      : JSON.stringify(sanitized.tags)
    delete sanitized.tags
  }

  // Server-sourced records are not local
  if (['clients', 'invoices', 'quotes'].includes(table)) {
    sanitized.is_local = false
  }

  // Ensure boolean fields are actual booleans (not 0/1)
  const boolFields = ['is_service', 'is_active', 'is_default', 'is_local']
  for (const field of boolFields) {
    if (field in sanitized) {
      sanitized[field] = Boolean(sanitized[field])
    }
  }

  return sanitized
}
