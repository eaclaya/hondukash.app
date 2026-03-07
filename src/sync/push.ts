import * as syncApi from '@/api/sync'
import { Q } from '@nozbe/watermelondb'
import { database } from '@/db'
import type { SyncDatabaseChangeSet } from '@nozbe/watermelondb/sync'
import type { PushEntityResult } from '@/shared/types'

type AnyChanges = Record<string, { created: any[]; updated: any[]; deleted: string[] }>

export interface PushResults {
  clients?: PushEntityResult
  invoices?: PushEntityResult
  quotes?: PushEntityResult
}

/**
 * Push adapter for WatermelonDB synchronize().
 * Push order: clients first (to get id_mappings), then invoices, then quotes.
 *
 * Returns raw push results so mappings can be applied AFTER synchronize()
 * completes — applying them inside pushChanges conflicts with WDB's
 * internal markLocalChangesAsSynced.
 */
export async function pushChanges(
  storeId: string,
  changes: SyncDatabaseChangeSet
): Promise<PushResults> {
  const c = changes as unknown as AnyChanges
  let clientIdMappings: Record<string, string> = {}
  const results: PushResults = {}

  // Step 1: Push clients first to get id_mappings
  if (hasChanges(c.clients)) {
    const clientChanges = {
      created: (c.clients?.created || []).map(formatClientForPush),
      updated: (c.clients?.updated || []).map(formatClientForPush),
      deleted: c.clients?.deleted || [],
    }

    if (__DEV__) {
      console.log('┌─── PUSH CLIENTS ───────────────────────')
      console.log('│ created:', clientChanges.created.length, 'updated:', clientChanges.updated.length, 'deleted:', clientChanges.deleted.length)
      for (const cl of [...clientChanges.created, ...clientChanges.updated]) {
        console.log(`│  → ${cl.id} | name="${cl.name}" | server_id=${cl.server_id || 'null'}`)
      }
      console.log('│ Payload:', JSON.stringify(clientChanges, null, 2))
    }
    const result = await safePush(() => syncApi.pushClients(storeId, clientChanges), 'clients')
    results.clients = result

    // Build client id mappings from server response.
    // Format may be flat { localId: serverId } or nested { localId: { server_id } }
    if (result.id_mappings && typeof result.id_mappings === 'object' && !Array.isArray(result.id_mappings)) {
      for (const [localId, value] of Object.entries(result.id_mappings)) {
        clientIdMappings[localId] = typeof value === 'string' ? value : (value as any).server_id
      }
    }

    if (__DEV__) {
      console.log('│ Response:', JSON.stringify(result, null, 2))
      console.log('│ id_mappings:', JSON.stringify(clientIdMappings))
      console.log('└────────────────────────────────────────')
    }
  }

  // Build complete client WDB-id → server-id map for resolving invoice/quote client_id.
  // Includes mappings from current push AND all previously synced clients.
  if (hasChanges(c.invoices) || hasChanges(c.quotes)) {
    const allClients = await database.get('clients')
      .query(Q.where('server_id', Q.notEq(null)))
      .fetch()
    for (const client of allClients) {
      const serverId = (client as any).serverId
      if (serverId && !clientIdMappings[client.id]) {
        clientIdMappings[client.id] = serverId
      }
    }
    if (__DEV__) console.log('[sync:push] Complete client_id_mappings:', Object.keys(clientIdMappings).length, 'entries')
  }

  // Step 2: Push invoices with items and client id mappings
  if (hasChanges(c.invoices)) {
    const invoiceChanges = {
      created: (c.invoices?.created || []).map((inv: any) => formatInvoiceForPush(inv, c, clientIdMappings)),
      updated: (c.invoices?.updated || []).map((inv: any) => formatInvoiceForPush(inv, c, clientIdMappings)),
      deleted: c.invoices?.deleted || [],
    }

    if (invoiceChanges.created.length > 0 || invoiceChanges.updated.length > 0 || invoiceChanges.deleted.length > 0) {
      if (__DEV__) {
        console.log('┌─── PUSH INVOICES ──────────────────────')
        console.log('│ created:', invoiceChanges.created.length, 'updated:', invoiceChanges.updated.length, 'deleted:', invoiceChanges.deleted.length)
        for (const inv of [...invoiceChanges.created, ...invoiceChanges.updated]) {
          console.log(`│  → ${inv.id} | client_id=${inv.client_id} | items=${inv.items?.length || 0} | total=${inv.total}`)
          for (const item of (inv.items || [])) {
            console.log(`│    item: product_id=${item.product_id} qty=${item.quantity} price=${item.unit_price} total=${item.total}`)
          }
        }
        console.log('│ Payload:', JSON.stringify(invoiceChanges, null, 2))
      }
      const result = await safePush(() => syncApi.pushInvoices(storeId, invoiceChanges, clientIdMappings), 'invoices')
      results.invoices = result

      if (__DEV__) {
        console.log('│ Response:', JSON.stringify(result, null, 2))
        console.log('└────────────────────────────────────────')
      }
    }
  }

  // Step 3: Push quotes with items and client id mappings
  if (hasChanges(c.quotes)) {
    const quoteChanges = {
      created: (c.quotes?.created || []).map((q: any) => formatQuoteForPush(q, c, clientIdMappings)),
      updated: (c.quotes?.updated || []).map((q: any) => formatQuoteForPush(q, c, clientIdMappings)),
      deleted: c.quotes?.deleted || [],
    }

    if (quoteChanges.created.length > 0 || quoteChanges.updated.length > 0 || quoteChanges.deleted.length > 0) {
      if (__DEV__) {
        console.log('┌─── PUSH QUOTES ────────────────────────')
        console.log('│ created:', quoteChanges.created.length, 'updated:', quoteChanges.updated.length, 'deleted:', quoteChanges.deleted.length)
        console.log('│ Payload:', JSON.stringify(quoteChanges, null, 2))
      }
      const result = await safePush(() => syncApi.pushQuotes(storeId, quoteChanges, clientIdMappings), 'quotes')
      results.quotes = result

      if (__DEV__) {
        console.log('│ Response:', JSON.stringify(result, null, 2))
        console.log('└────────────────────────────────────────')
      }
    }
  }

  return results
}

/**
 * Wrap a push call with detailed error logging for 422s.
 * For validation errors (422) that return a structured body with ok/errors,
 * return the response instead of throwing so partial successes are preserved.
 */
async function safePush<T>(fn: () => Promise<T>, entity: string): Promise<T> {
  try {
    return await fn()
  } catch (error: any) {
    const status = error.response?.status
    const data = error.response?.data
    if (__DEV__) {
      console.error(`[sync:push] ${entity} FAILED:`, status)
      console.error(`[sync:push] ${entity} response:`, JSON.stringify(data, null, 2))
    }
    // If the server returned a structured validation error with id_mappings/errors,
    // return it instead of throwing so we can apply partial mappings + store errors.
    if (status === 422 && data && typeof data === 'object' && 'id_mappings' in data) {
      return data as T
    }
    throw error
  }
}

function hasChanges(tableChanges: any): boolean {
  if (!tableChanges) return false
  return (
    (tableChanges.created?.length || 0) > 0 ||
    (tableChanges.updated?.length || 0) > 0 ||
    (tableChanges.deleted?.length || 0) > 0
  )
}

function formatClientForPush(client: any): any {
  const data: any = {
    id: client.server_id || client.id,
    local_id: client.id,
    name: client.name,
    type: client.type,
    tax_id: client.tax_id,
    email: client.email,
    phone: client.phone,
    server_id: client.server_id,
    salesman_id: client.salesman_id,
    price_list_id: client.price_list_id,
  }

  // Build address object, merging lat/lng from location_json into it
  let address: Record<string, any> | null = null

  if (client.address_json) {
    try {
      address = JSON.parse(client.address_json)
    } catch {
      address = null
    }
  }

  if (client.location_json) {
    try {
      const location = JSON.parse(client.location_json)
      if (location?.lat != null && location?.lng != null) {
        if (!address) address = {}
        address.lat = location.lat
        address.lng = location.lng
      }
    } catch {
      // Invalid location JSON, skip
    }
  }

  data.address = address

  return data
}

function formatInvoiceForPush(invoice: any, allChanges: AnyChanges, clientIdMappings: Record<string, string>): any {
  // With sendCreatedAsUpdated, new items land in `updated` not `created`.
  // Merge both arrays to capture all items belonging to this invoice.
  const invoiceItems = [
    ...(allChanges.invoice_items?.created || []),
    ...(allChanges.invoice_items?.updated || []),
  ]
    .filter((item: any) => item.invoice_id === invoice.id)
    .map(formatInvoiceItemForPush)

  // Resolve client_id: WDB local id → server UUID
  const resolvedClientId = clientIdMappings[invoice.client_id] || invoice.client_id

  return {
    id: invoice.server_id || invoice.id,
    local_id: invoice.id,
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
    tags: invoice.tags_json ? JSON.parse(invoice.tags_json) : [],
    meta: invoice.meta_json ? JSON.parse(invoice.meta_json) : {},
    items: invoiceItems,
  }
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
    applied_rules_json: item.applied_rules_json,
  }
}

function formatQuoteForPush(quote: any, allChanges: AnyChanges, clientIdMappings: Record<string, string>): any {
  // With sendCreatedAsUpdated, new items land in `updated` not `created`.
  const quoteItems = [
    ...(allChanges.quote_items?.created || []),
    ...(allChanges.quote_items?.updated || []),
  ]
    .filter((item: any) => item.quote_id === quote.id)
    .map((item: any) => ({
      product_id: item.product_id,
      sku: item.sku,
      description: item.description,
      quantity: item.quantity,
      unit_price: item.unit_price,
      discount_amount: item.discount_amount,
      tax_amount: item.tax_amount,
      total: item.total,
      applied_rules_json: item.applied_rules_json,
    }))

  // Resolve client_id: WDB local id → server UUID
  const resolvedClientId = clientIdMappings[quote.client_id] || quote.client_id

  return {
    id: quote.server_id || quote.id,
    local_id: quote.id,
    client_id: resolvedClientId,
    issue_date: quote.issue_date,
    expiry_date: quote.expiry_date,
    subtotal: quote.subtotal,
    tax_amount: quote.tax_amount,
    total: quote.total,
    notes: quote.notes,
    tags: quote.tags_json ? JSON.parse(quote.tags_json) : [],
    meta: quote.meta_json ? JSON.parse(quote.meta_json) : {},
    items: quoteItems,
  }
}

/**
 * Apply all push mappings from server responses.
 * MUST be called AFTER synchronize() completes — not inside pushChanges.
 * Running inside pushChanges conflicts with WDB's markLocalChangesAsSynced.
 */
export async function applyPushMappings(results: PushResults): Promise<void> {
  const updates: any[] = []

  /**
   * Build a unified list of mappings from id_mappings and/or success array.
   * id_mappings can be flat { localId: serverId } or nested { localId: { server_id, ... } }
   */
  const buildMappings = (result?: PushEntityResult): Array<{ localId: string; serverId: string; extra: Record<string, any> }> => {
    const list: Array<{ localId: string; serverId: string; extra: Record<string, any> }> = []
    if (result?.id_mappings) {
      for (const [localId, value] of Object.entries(result.id_mappings)) {
        if (typeof value === 'string') {
          list.push({ localId, serverId: value, extra: {} })
        } else if (value && typeof value === 'object') {
          const { server_id, ...extra } = value as any
          list.push({ localId, serverId: server_id, extra })
        }
      }
    }
    return list
  }

  // Clients
  const clientMaps = buildMappings(results.clients)
  if (clientMaps.length > 0) {
    if (__DEV__) console.log('[sync:push] Applying client mappings:', clientMaps.length, 'entries')
    const collection = database.get('clients')
    for (const { localId, serverId } of clientMaps) {
      try {
        const client = await collection.find(localId)
        updates.push(
          client.prepareUpdate((c: any) => {
            c.serverId = serverId
            c.isLocal = false
          })
        )
      } catch (e) {
        if (__DEV__) console.warn('[sync:push] Could not find client for mapping', localId, e)
      }
    }
  }

  // Invoices
  const invoiceMaps = buildMappings(results.invoices)
  if (invoiceMaps.length > 0) {
    if (__DEV__) console.log('[sync:push] Applying invoice mappings:', invoiceMaps.length, 'entries')
    const collection = database.get('invoices')
    for (const { localId, serverId, extra } of invoiceMaps) {
      try {
        const invoice = await collection.find(localId)
        updates.push(
          invoice.prepareUpdate((inv: any) => {
            inv.serverId = serverId
            if (extra.invoice_number) inv.invoiceNumber = extra.invoice_number
            inv.isLocal = false
            inv.syncErrorJson = null
          })
        )
      } catch (e) {
        if (__DEV__) console.warn('[sync:push] Could not find invoice for mapping', localId, e)
      }
    }
  }

  // Invoice sync errors — store per-invoice validation errors
  if (results.invoices?.errors && results.invoices.errors.length > 0) {
    if (__DEV__) console.log('[sync:push] Storing invoice sync errors:', results.invoices.errors.length, 'entries')
    const collection = database.get('invoices')
    for (const errorEntry of results.invoices.errors) {
      try {
        const invoice = await collection.find(errorEntry.local_id)
        updates.push(
          invoice.prepareUpdate((inv: any) => {
            inv.syncErrorJson = JSON.stringify(errorEntry.errors)
            inv.isLocal = true
          })
        )
      } catch (e) {
        if (__DEV__) console.warn('[sync:push] Could not find invoice for error', errorEntry.local_id, e)
      }
    }
  }

  // Quotes
  const quoteMaps = buildMappings(results.quotes)
  if (quoteMaps.length > 0) {
    if (__DEV__) console.log('[sync:push] Applying quote mappings:', quoteMaps.length, 'entries')
    const collection = database.get('quotes')
    for (const { localId, serverId, extra } of quoteMaps) {
      try {
        const quote = await collection.find(localId)
        updates.push(
          quote.prepareUpdate((q: any) => {
            q.serverId = serverId
            if (extra.quote_number) q.quoteNumber = extra.quote_number
            q.isLocal = false
          })
        )
      } catch (e) {
        if (__DEV__) console.warn('[sync:push] Could not find quote for mapping', localId, e)
      }
    }
  }

  if (updates.length > 0) {
    if (__DEV__) console.log('[sync:push] Batching', updates.length, 'mapping updates')
    await database.write(async () => {
      await database.batch(...updates)
    })
  }
}
