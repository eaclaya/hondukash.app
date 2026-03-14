import { fetchSyncPage } from '@/api/sync';
import { Q } from '@nozbe/watermelondb';
import { database } from '@/db';
import type { SyncPullResult } from '@nozbe/watermelondb/sync';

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
  'tax-rates'
] as const;

/**
 * Pull adapter for WatermelonDB synchronize().
 * Fetches all entity endpoints in parallel, paginating where needed.
 * The API already returns data in WDB sync format:
 *   { changes: { table: { created, updated, deleted } }, timestamp, pagination }
 */
export async function pullChanges(storeId: string, lastPulledAt: number | null, token?: string): Promise<SyncPullResult> {
  // Convert WDB milliseconds to API seconds
  const since = lastPulledAt ? Math.floor(lastPulledAt / 1000) : null;

  // Fetch all endpoints in parallel
  const results = await Promise.all(SYNC_ENDPOINTS.map((endpoint) => fetchAllPages(endpoint, storeId, since)));

  // Merge all entity changes into one WDB changes object
  const changes: Record<string, { created: any[]; updated: any[]; deleted: string[] }> = {};
  let latestTimestamp = 0;

  for (const { changes: entityChanges, timestamp } of results) {
    if (timestamp > latestTimestamp) latestTimestamp = timestamp;

    for (const [table, tableChanges] of Object.entries(entityChanges)) {
      if (!changes[table]) {
        changes[table] = { created: [], updated: [], deleted: [] };
      }
      // Send all records as updated (works with sendCreatedAsUpdated flag).
      // WDB will create records that don't exist locally, update those that do.
      const sanitizedCreated = tableChanges.created.map((r: any) => sanitizeRecord(r, table));
      const sanitizedUpdated = tableChanges.updated.map((r: any) => sanitizeRecord(r, table));
      changes[table].updated.push(...sanitizedCreated, ...sanitizedUpdated);
      changes[table].deleted.push(...tableChanges.deleted);
    }
  }

  // Deduplicate records by ID within each table.
  // The server may return the same record in both created and updated arrays,
  // especially on full pulls (lastPulledAt=null). Last occurrence wins.
  for (const table of Object.keys(changes)) {
    const seen = new Map<string, any>();
    for (const record of changes[table].updated) {
      seen.set(record.id, record);
    }
    changes[table].updated = Array.from(seen.values());
    changes[table].deleted = [...new Set(changes[table].deleted)];
  }

  // Remap server IDs → local WDB IDs for locally-created records.
  // Without this, WDB can't match pulled records to local ones and creates duplicates.
  const mappableTables = ['clients', 'invoices', 'quotes'] as const;
  for (const table of mappableTables) {
    if (!changes[table]?.updated.length) continue;
    const serverIdMap = await buildServerIdMap(table);
    if (Object.keys(serverIdMap).length === 0) continue;

    changes[table].updated = changes[table].updated.map((record: any) => {
      const localId = serverIdMap[record.id];
      if (localId) {
        return { ...record, id: localId, server_id: record.id };
      }
      return record;
    });
  }

  // Return timestamp in milliseconds for WDB
  return { changes, timestamp: latestTimestamp * 1000 };
}

/**
 * Fetch all pages for a single endpoint, merging changes across pages.
 */
async function fetchAllPages(
  endpoint: string,
  storeId: string,
  since: number | null
): Promise<{ changes: Record<string, { created: any[]; updated: any[]; deleted: string[] }>; timestamp: number }> {
  const mergedChanges: Record<string, { created: any[]; updated: any[]; deleted: string[] }> = {};
  let cursor: string | null = null;
  let timestamp = 0;

  let pageCount = 0;
  const MAX_PAGES = 50;

  do {
    pageCount++;
    const page = await fetchSyncPage(endpoint, storeId, since, cursor);
    timestamp = page.timestamp;

    // Merge this page's changes
    for (const [table, tableChanges] of Object.entries(page.changes)) {
      if (!mergedChanges[table]) {
        mergedChanges[table] = { created: [], updated: [], deleted: [] };
      }
      if (tableChanges.created) mergedChanges[table].created.push(...tableChanges.created);
      if (tableChanges.updated) mergedChanges[table].updated.push(...tableChanges.updated);
      if (tableChanges.deleted) mergedChanges[table].deleted.push(...tableChanges.deleted);
    }

    cursor = page.pagination?.has_more ? page.pagination.next_cursor : null;

    if (pageCount >= MAX_PAGES) {
      console.warn(`[sync:pull] ${endpoint} hit max page limit (${MAX_PAGES}), stopping pagination`);
      break;
    }
  } while (cursor);

  return { changes: mergedChanges, timestamp };
}

/**
 * Sanitize a server record for WatermelonDB storage.
 * Handles field renames and type conversions.
 */
function sanitizeRecord(record: any, table: string): any {
  const sanitized = { ...record };

  // Convert address object/string → address_json string for clients.
  // Also extract lat/lng from address into location_json.
  if (table === 'clients' && sanitized.address !== undefined) {
    if (typeof sanitized.address === 'object' && sanitized.address !== null) {
      const { lat, lng } = sanitized.address;
      sanitized.address_json = JSON.stringify(sanitized.address);
      if (lat != null && lng != null) {
        sanitized.location_json = JSON.stringify({ lat: Number(lat), lng: Number(lng) });
      }
    } else if (typeof sanitized.address === 'string') {
      sanitized.address_json = JSON.stringify({ line1: sanitized.address });
    }
    delete sanitized.address;
  }

  // Also handle a separate location object if the server sends one
  if (table === 'clients' && sanitized.location && typeof sanitized.location === 'object') {
    sanitized.location_json = JSON.stringify(sanitized.location);
    delete sanitized.location;
  }

  // Convert meta array/object → meta_json string for invoices/quotes
  if ('meta' in sanitized && sanitized.meta !== undefined) {
    sanitized.meta_json = typeof sanitized.meta === 'string' ? sanitized.meta : JSON.stringify(sanitized.meta);
    delete sanitized.meta;
  }

  // Convert tags array/object → tags_json string for invoices/quotes
  if ('tags' in sanitized && sanitized.tags !== undefined) {
    sanitized.tags_json = typeof sanitized.tags === 'string' ? sanitized.tags : JSON.stringify(sanitized.tags);
    delete sanitized.tags;
  }

  // Convert applied_rules → applied_rules_json for invoice_items/quote_items
  if ('applied_rules' in sanitized && sanitized.applied_rules !== undefined) {
    sanitized.applied_rules_json = typeof sanitized.applied_rules === 'string' ? sanitized.applied_rules : JSON.stringify(sanitized.applied_rules);
    delete sanitized.applied_rules;
  }

  // Server-sourced records are not local
  if (['clients', 'invoices', 'quotes'].includes(table)) {
    sanitized.is_local = false;
  }

  // Serialize product images to JSON string
  if (table === 'products') {
    if (sanitized.images && Array.isArray(sanitized.images)) {
      sanitized.images_json = JSON.stringify(sanitized.images);
    }
    delete sanitized.images;
  }

  // Provide defaults for invoice_items fields the API may not return
  if (table === 'invoice_items') {
    sanitized.description = sanitized.description ?? null;
    sanitized.base_unit_price = sanitized.base_unit_price ?? sanitized.unit_price ?? 0;
    sanitized.cost_price = sanitized.cost_price ?? 0;
    sanitized.tax_rate_id = sanitized.tax_rate_id ?? null;
    sanitized.tax_rate_value = sanitized.tax_rate_value ?? 0;
    sanitized.tax_rate_type = sanitized.tax_rate_type ?? 'percentage';
    sanitized.manual_discount_type = sanitized.manual_discount_type ?? null;
    sanitized.manual_discount_value = sanitized.manual_discount_value ?? 0;
    sanitized.applied_rules_json = sanitized.applied_rules_json ?? null;
    sanitized.price_list_id = sanitized.price_list_id ?? null;
  }

  // Provide defaults for invoices
  if (table === 'invoices') {
    sanitized.salesman_id = sanitized.salesman_id ?? null;
    sanitized.price_list_id = sanitized.price_list_id ?? null;
  }

  // Remap and normalize created_at/updated_at → server_created_at/server_updated_at
  // WatermelonDB reserves created_at/updated_at as internal column names.
  if (table === 'clients' || table === 'products') {
    for (const [src, dest] of [['created_at', 'server_created_at'], ['updated_at', 'server_updated_at']] as const) {
      const raw = sanitized[src];
      delete sanitized[src];
      if (raw != null) {
        let ts = typeof raw === 'string' ? new Date(raw).getTime() : Number(raw);
        if (ts > 0 && ts < 10_000_000_000) ts *= 1000;
        sanitized[dest] = ts;
      } else if (src === 'created_at') {
        sanitized.server_created_at = Date.now();
      }
    }
  }

  // Ensure boolean fields are actual booleans (not 0/1)
  const boolFields = ['is_service', 'is_active', 'is_default', 'is_local'];
  for (const field of boolFields) {
    if (field in sanitized) {
      sanitized[field] = Boolean(sanitized[field]);
    }
  }

  return sanitized;
}

/**
 * Build a map of server_id → local WDB id for records that were created locally
 * and already have a server_id assigned from a previous push.
 */
async function buildServerIdMap(table: string): Promise<Record<string, string>> {
  const records = await database
    .get(table)
    .query(Q.where('server_id', Q.notEq(null)))
    .fetch();

  const map: Record<string, string> = {};
  for (const record of records) {
    const serverId = (record as any).serverId;
    if (serverId) {
      map[serverId] = record.id;
    }
  }
  return map;
}
