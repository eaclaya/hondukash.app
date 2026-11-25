import * as syncApi from '@/api/sync';
import { Q } from '@nozbe/watermelondb';
import { database } from '@/db';
import type { SyncDatabaseChangeSet } from '@nozbe/watermelondb/sync';
import type { PushEntityResult } from '@/shared/types';
import { isHeldByClient, isParked, serializeSyncError } from './syncState';

type AnyChanges = Record<string, { created: any[]; updated: any[]; deleted: string[] }>;

export interface PushResults {
  clients?: PushEntityResult;
  invoices?: PushEntityResult;
  quotes?: PushEntityResult;
}

/**
 * Push adapter for WatermelonDB synchronize().
 * Push order: clients first (to get id_mappings), then invoices, then quotes.
 *
 * Returns raw push results so mappings can be applied AFTER synchronize()
 * completes — applying them inside pushChanges conflicts with WDB's
 * internal markLocalChangesAsSynced.
 */
export async function pushChanges(storeId: string, changes: SyncDatabaseChangeSet): Promise<PushResults> {
  const results: PushResults = {};

  try {
    return await pushInOrder(storeId, changes, results);
  } catch (error) {
    // A failed push must throw so synchronize() leaves every record dirty, but
    // what the server already wrote has to be mapped first or it is re-created.
    await applyPushMappings(results);
    throw error;
  }
}

async function pushInOrder(storeId: string, changes: SyncDatabaseChangeSet, results: PushResults): Promise<PushResults> {
  const c = changes as unknown as AnyChanges;
  let clientIdMappings: Record<string, string> = {};

  // Step 1: Push clients first to get id_mappings. A client the server refused stays out until
  // it is edited; sending it unchanged would be refused again.
  const clientsToPush = {
    created: (c.clients?.created || []).filter((cl: any) => !isParked(cl.sync_error_json)),
    updated: (c.clients?.updated || []).filter((cl: any) => !isParked(cl.sync_error_json)),
    deleted: c.clients?.deleted || [],
  };
  if (hasChanges(clientsToPush)) {
    const clientChanges = {
      created: clientsToPush.created.map(formatClientForPush),
      updated: clientsToPush.updated.map(formatClientForPush),
      deleted: clientsToPush.deleted
    };

    const result = await safePush(() => syncApi.pushClients(storeId, clientChanges), 'clients');
    results.clients = result;

    // Build client id mappings from server response.
    // Format may be flat { localId: serverId } or nested { localId: { server_id } }
    if (result.id_mappings && typeof result.id_mappings === 'object' && !Array.isArray(result.id_mappings)) {
      for (const [localId, value] of Object.entries(result.id_mappings)) {
        clientIdMappings[localId] = typeof value === 'string' ? value : (value as any).server_id;
      }
    }
  }

  // Build complete client WDB-id → server-id map for resolving invoice/quote client_id.
  // Includes mappings from current push AND all previously synced clients.
  if (hasChanges(c.invoices) || hasChanges(c.quotes) || (await hasUnsent('invoices')) || (await hasUnsent('quotes'))) {
    const allClients = await database
      .get('clients')
      .query(Q.where('server_id', Q.notEq(null)))
      .fetch();
    for (const client of allClients) {
      const serverId = (client as any).serverId;
      if (serverId && !clientIdMappings[client.id]) {
        clientIdMappings[client.id] = serverId;
      }
    }
  }

  // Step 2: Push invoices with items and client id mappings. Every sale the server has not
  // accepted is offered, not only the dirty ones: one held back or refused for a reason that has
  // cleared would otherwise never be sent again (the push is idempotent on client_uuid).
  if (hasChanges(c.invoices) || (await hasUnsent('invoices'))) {
    // Merge all invoices then split by server_id presence.
    // Records without server_id MUST go in `created` so the server returns id_mappings.
    // WDB may put them in `updated` after a failed 422 re-dirties the record.
    const allInvoices = await pushable('invoices', [...(c.invoices?.created || []), ...(c.invoices?.updated || [])]);
    const formatted = await Promise.all(allInvoices.map((inv: any) => formatInvoiceForPush(inv, clientIdMappings)));
    const newInvoices = formatted.filter((inv: any) => !inv.id || inv.id === inv.local_id);
    const existingInvoices = formatted.filter((inv: any) => inv.id && inv.id !== inv.local_id);
    if (__DEV__) console.log(`[sync:push] Pushing ${formatted.length} invoice(s) (${newInvoices.length} new, ${existingInvoices.length} updated)`);
    const invoiceChanges = {
      created: newInvoices,
      updated: existingInvoices,
      deleted: c.invoices?.deleted || []
    };

    if (invoiceChanges.created.length > 0 || invoiceChanges.updated.length > 0 || invoiceChanges.deleted.length > 0) {
      const result = await safePush(() => syncApi.pushInvoices(storeId, invoiceChanges, clientIdMappings), 'invoices');
      results.invoices = result;
    }
  }

  // Step 3: Push quotes with items and client id mappings
  if (hasChanges(c.quotes) || (await hasUnsent('quotes'))) {
    const allQuotes = await pushable('quotes', [...(c.quotes?.created || []), ...(c.quotes?.updated || [])]);
    const formatted = await Promise.all(allQuotes.map((q: any) => formatQuoteForPush(q, clientIdMappings)));
    const newQuotes = formatted.filter((q: any) => !q.id || q.id === q.local_id);
    const existingQuotes = formatted.filter((q: any) => q.id && q.id !== q.local_id);
    const quoteChanges = {
      created: newQuotes,
      updated: existingQuotes,
      deleted: c.quotes?.deleted || []
    };

    if (quoteChanges.created.length > 0 || quoteChanges.updated.length > 0 || quoteChanges.deleted.length > 0) {
      const result = await safePush(() => syncApi.pushQuotes(storeId, quoteChanges, clientIdMappings), 'quotes');
      results.quotes = result;
    }
  }

  return results;
}

/**
 * Run one entity's push. A structured 422 is returned for per-record handling;
 * any other failure is rethrown, because swallowing it let synchronize() mark
 * records the server never received as synced.
 */
async function safePush(fn: () => Promise<PushEntityResult>, entity: string): Promise<PushEntityResult> {
  try {
    return await fn();
  } catch (error: any) {
    const status = error.response?.status;
    const data = error.response?.data;

    // Structured validation error (422 with id_mappings) — return it for partial success handling
    if (status === 422 && data && typeof data === 'object' && 'id_mappings' in data) {
      console.warn(`[sync:push] ${entity} validation error (422):`, JSON.stringify(data.errors ?? data));
      return data as PushEntityResult;
    }

    console.warn(`[sync:push] ${entity} push failed (${status ?? 'network'}):`, error.message);
    throw error;
  }
}

/** Documents the server has not accepted yet, whether or not they changed since the last sync. */
async function unsent(table: 'invoices' | 'quotes'): Promise<any[]> {
  const rows = await database.get(table).query(Q.where('is_local', true), Q.where('server_id', null)).fetch();
  return rows.map((r: any) => r._raw);
}

async function hasUnsent(table: 'invoices' | 'quotes'): Promise<boolean> {
  return (await unsent(table)).some((r) => !isParked(r.sync_error_json));
}

/**
 * The documents to send: the changed ones plus every unsent one, once each, leaving out what is
 * parked (refused as it stands) and what waits for its client (pending approval, or refused).
 */
async function pushable(table: 'invoices' | 'quotes', changed: any[]): Promise<any[]> {
  const byId = new Map<string, any>();
  for (const row of [...changed, ...(await unsent(table))]) {
    if (!byId.has(row.id)) byId.set(row.id, row);
  }
  const clientIds = [...new Set([...byId.values()].map((r) => r.client_id).filter(Boolean))];
  const clients = clientIds.length
    ? await database.get('clients').query(Q.where('id', Q.oneOf(clientIds))).fetch()
    : [];
  const clientById = new Map(clients.map((cl: any) => [cl.id, cl._raw]));
  return [...byId.values()].filter(
    (row) => !isParked(row.sync_error_json) && !isHeldByClient(clientById.get(row.client_id))
  );
}

function hasChanges(tableChanges: any): boolean {
  if (!tableChanges) return false;
  return (tableChanges.created?.length || 0) > 0 || (tableChanges.updated?.length || 0) > 0 || (tableChanges.deleted?.length || 0) > 0;
}

function formatClientForPush(client: any): any {
  const data: any = {
    id: client.server_id || client.id,
    local_id: client.id,
    // The server replays a retried client on this key instead of creating it twice.
    client_uuid: client.id,
    name: client.name,
    type: client.type,
    tax_id: client.tax_id,
    email: client.email,
    phone: client.phone,
    server_id: client.server_id,
    salesman_id: client.salesman_id,
    price_list_id: client.price_list_id
  };

  // Build address object, merging lat/lng from location_json into it
  let address: Record<string, any> | null = null;

  if (client.address_json) {
    try {
      address = JSON.parse(client.address_json);
    } catch {
      address = null;
    }
  }

  if (client.location_json) {
    try {
      const location = JSON.parse(client.location_json);
      if (location?.lat != null && location?.lng != null) {
        if (!address) address = {};
        address.lat = location.lat;
        address.lng = location.lng;
      }
    } catch {
      // Invalid location JSON, skip
    }
  }

  data.address = address;

  return data;
}

/**
 * Format an invoice for push, always querying the DB for items.
 * Never relies on the changeset for items — after a 422, WDB marks items as
 * synced even though the push failed, so they disappear from the changeset
 * on subsequent syncs.
 */
async function formatInvoiceForPush(invoice: any, clientIdMappings: Record<string, string>): Promise<any> {
  // Always query the DB for the invoice's current items
  const dbItems = await database
    .get('invoice_items')
    .query(Q.where('invoice_id', invoice.id))
    .fetch();
  const invoiceItems = dbItems.map((item: any) => formatInvoiceItemForPush(item._raw));

  // Resolve client_id: WDB local id → server UUID
  const resolvedClientId = clientIdMappings[invoice.client_id] || invoice.client_id;

  return {
    id: invoice.server_id || invoice.id,
    local_id: invoice.id,
    client_uuid: invoice.id,
    client_id: resolvedClientId,
    payment_type: invoice.payment_type,
    issue_date: invoice.issue_date,
    due_date: invoice.due_date,
    subtotal: invoice.subtotal,
    tax_amount: invoice.tax_amount,
    discount_amount: invoice.discount_amount,
    total: invoice.total,
    notes: invoice.notes,
    salesman_id: invoice.salesman_id,
    // Always a user for a new sale; left out, a legacy employee id would be typed as one.
    salesman_type: invoice.salesman_id ? 'user' : undefined,
    invoice_type_id: invoice.invoice_type_id || null,
    // Top level, not inside payment: the register the device claims for the cash (contract D §6.1).
    cash_session_id: invoice.cash_session_id || undefined,
    occurred_at: invoice.occurred_at || undefined,
    // Read only by the credit check: a typed walk-in name cannot buy on credit.
    client_name: typedClientName(invoice.meta_json),
    tags: invoice.tags_json ? JSON.parse(invoice.tags_json) : [],
    meta: invoice.meta_json ? JSON.parse(invoice.meta_json) : {},
    items: invoiceItems,
    payment: invoice.payment_json ? JSON.parse(invoice.payment_json) : undefined,
    price_list_id: invoice.price_list_id || null,
    // The device's own draft number, kept on the server for finding the sale from the receipt.
    local_draft_number: invoice.server_id ? undefined : invoice.invoice_number || undefined,
  };
}

function formatInvoiceItemForPush(item: any): any {
  return {
    product_id: item.product_id,
    sku: item.sku,
    description: item.description,
    quantity: item.quantity,
    unit_price: item.unit_price,
    base_unit_price: item.base_unit_price,
    cost_price: item.cost_price,
    discount_amount: item.discount_amount,
    tax_amount: item.tax_amount,
    total: item.total,
    tax_rate_id: item.tax_rate_id,
    tax_rate_value: item.tax_rate_value,
    tax_rate_type: item.tax_rate_type,
    manual_discount_type: item.manual_discount_type,
    manual_discount_value: item.manual_discount_value,
    applied_rules: parseAppliedRules(item.applied_rules_json),
    price_list_id: item.price_list_id || null,
  };
}

function typedClientName(metaJson: string | null | undefined): string | null {
  if (!metaJson) return null;
  try {
    const name = JSON.parse(metaJson)?.client_name;
    return typeof name === 'string' && name.trim() ? name.trim() : null;
  } catch {
    return null;
  }
}

/** The server reads `applied_rules` as an array; the device stores it as JSON text. */
function parseAppliedRules(json: string | null | undefined): any[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Format a quote for push, always querying the DB for items.
 * Same rationale as formatInvoiceForPush — changeset items can be lost after 422s.
 */
async function formatQuoteForPush(quote: any, clientIdMappings: Record<string, string>): Promise<any> {
  const dbItems = await database
    .get('quote_items')
    .query(Q.where('quote_id', quote.id))
    .fetch();
  const quoteItems = dbItems.map((item: any) => ({
    product_id: item._raw.product_id,
    sku: item._raw.sku,
    description: item._raw.description,
    quantity: item._raw.quantity,
    unit_price: item._raw.unit_price,
    discount_amount: item._raw.discount_amount,
    tax_amount: item._raw.tax_amount,
    total: item._raw.total,
    applied_rules: parseAppliedRules(item._raw.applied_rules_json),
    // The typed part of the discount; the rest is the rules'. Without it the push counts the
    // whole discount as typed and refuses users without invoices:apply_discount.
    manual_discount_type: item._raw.manual_discount_type || null,
    manual_discount_value: item._raw.manual_discount_value ?? 0,
    price_list_id: item._raw.price_list_id || null,
  }));

  // Resolve client_id: WDB local id → server UUID
  const resolvedClientId = clientIdMappings[quote.client_id] || quote.client_id;

  return {
    id: quote.server_id || quote.id,
    local_id: quote.id,
    client_uuid: quote.id,
    client_id: resolvedClientId,
    issue_date: quote.issue_date,
    expiry_date: quote.expiry_date,
    subtotal: quote.subtotal,
    tax_amount: quote.tax_amount,
    total: quote.total,
    notes: quote.notes,
    price_list_id: quote.price_list_id || null,
    tags: quote.tags_json ? JSON.parse(quote.tags_json) : [],
    meta: quote.meta_json ? JSON.parse(quote.meta_json) : {},
    items: quoteItems,
  };
}

/**
 * Apply all push mappings from server responses.
 * MUST be called AFTER synchronize() completes — not inside pushChanges.
 * Running inside pushChanges conflicts with WDB's markLocalChangesAsSynced.
 */
export async function applyPushMappings(results: PushResults): Promise<void> {
  const updates: any[] = [];

  /**
   * Build a unified list of mappings from id_mappings and/or success array.
   * id_mappings can be flat { localId: serverId } or nested { localId: { server_id, ... } }
   */
  const buildMappings = (result?: PushEntityResult): Array<{ localId: string; serverId: string; extra: Record<string, any> }> => {
    const list: Array<{ localId: string; serverId: string; extra: Record<string, any> }> = [];
    if (result?.id_mappings) {
      for (const [localId, value] of Object.entries(result.id_mappings)) {
        if (typeof value === 'string') {
          list.push({ localId, serverId: value, extra: {} });
        } else if (value && typeof value === 'object') {
          const { server_id, ...extra } = value as any;
          list.push({ localId, serverId: server_id, extra });
        }
      }
    }
    return list;
  };

  // Clients
  const clientMaps = buildMappings(results.clients);
  if (clientMaps.length > 0) {
    const collection = database.get('clients');
    for (const { localId, serverId } of clientMaps) {
      try {
        const client = await collection.find(localId);
        const approval = results.clients?.approval_statuses?.[localId] ?? null;
        updates.push(
          client.prepareUpdate((c: any) => {
            c.serverId = serverId;
            c.isLocal = false;
            c.syncErrorJson = null;
            // Created pending approval: inactive on the server, so its sales wait (contract E §3.6).
            c.approvalStatus = approval;
            if (approval === 'pending') c.isActive = false;
          })
        );
      } catch {
        // Record was deleted locally between push and mapping — skip
        console.warn(`[sync:mapping] client ${localId} not found, skipping mapping`);
      }
    }
  }

  // Client errors — no code on this endpoint; the client stays out of the push until edited.
  for (const errorEntry of results.clients?.errors ?? []) {
    try {
      const client = await database.get('clients').find(errorEntry.local_id);
      updates.push(
        client.prepareUpdate((c: any) => {
          c.syncErrorJson = serializeSyncError(errorEntry);
        })
      );
    } catch {
      console.warn(`[sync:mapping] client ${errorEntry.local_id} not found, skipping error annotation`);
    }
  }

  // Invoices
  const invoiceMaps = buildMappings(results.invoices);
  if (invoiceMaps.length > 0) {
    const collection = database.get('invoices');
    for (const { localId, serverId, extra } of invoiceMaps) {
      try {
        const invoice = await collection.find(localId);
        updates.push(
          invoice.prepareUpdate((inv: any) => {
            inv.serverId = serverId;
            if (extra.invoice_number) inv.invoiceNumber = extra.invoice_number;
            // The fiscal range (CAI) the number came from, for the printed receipt.
            if (extra.sequence) inv.sequenceJson = JSON.stringify(extra.sequence);
            inv.isLocal = false;
            inv.syncErrorJson = null;
            inv.paymentJson = null;
          })
        );
      } catch {
        console.warn(`[sync:mapping] invoice ${localId} not found, skipping mapping`);
      }
    }
  }

  // Invoice sync errors — store per-invoice validation errors
  if (results.invoices?.errors && results.invoices.errors.length > 0) {
    const collection = database.get('invoices');
    for (const errorEntry of results.invoices.errors) {
      try {
        const invoice = await collection.find(errorEntry.local_id);
        updates.push(
          invoice.prepareUpdate((inv: any) => {
            // Code and retryable decide whether the next sync sends it again or the seller must act.
            inv.syncErrorJson = serializeSyncError(errorEntry);
            inv.isLocal = true;
          })
        );
      } catch {
        console.warn(`[sync:mapping] invoice ${errorEntry.local_id} not found, skipping error annotation`);
      }
    }
  }

  // Quotes
  const quoteMaps = buildMappings(results.quotes);
  if (quoteMaps.length > 0) {
    const collection = database.get('quotes');
    for (const { localId, serverId, extra } of quoteMaps) {
      try {
        const quote = await collection.find(localId);
        updates.push(
          quote.prepareUpdate((q: any) => {
            q.serverId = serverId;
            if (extra.quote_number) q.quoteNumber = extra.quote_number;
            q.isLocal = false;
            q.syncErrorJson = null;
          })
        );
      } catch {
        console.warn(`[sync:mapping] quote ${localId} not found, skipping mapping`);
      }
    }
  }

  // Quote errors — kept on the quote, as for invoices; before, a refused quote was dropped silently.
  for (const errorEntry of results.quotes?.errors ?? []) {
    try {
      const quote = await database.get('quotes').find(errorEntry.local_id);
      updates.push(
        quote.prepareUpdate((q: any) => {
          q.syncErrorJson = serializeSyncError(errorEntry);
          q.isLocal = true;
        })
      );
    } catch {
      console.warn(`[sync:mapping] quote ${errorEntry.local_id} not found, skipping error annotation`);
    }
  }

  for (const warning of results.invoices?.warnings ?? []) {
    console.warn(`[sync:push] invoice ${warning.local_id}: ${warning.code} — ${warning.message}`);
  }

  if (updates.length > 0) {
    await database.write(async () => {
      await database.batch(...updates);
    });
  }
}
