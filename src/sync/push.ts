import * as syncApi from '@/api/sync'
import { database } from '@/db'
import type { SyncDatabaseChangeSet } from '@nozbe/watermelondb/sync'

type AnyChanges = Record<string, { created: any[]; updated: any[]; deleted: string[] }>

/**
 * Push adapter for WatermelonDB synchronize().
 * Push order: clients first (to get id_mappings), then invoices, then quotes.
 */
export async function pushChanges(
  storeId: string,
  changes: SyncDatabaseChangeSet
): Promise<void> {
  const c = changes as unknown as AnyChanges
  let clientIdMappings: Record<string, string> = {}

  // Step 1: Push clients first to get id_mappings
  if (hasChanges(c.clients)) {
    const clientChanges = {
      created: (c.clients?.created || []).map(formatClientForPush),
      updated: (c.clients?.updated || []).map(formatClientForPush),
      deleted: c.clients?.deleted || [],
    }

    if (__DEV__) console.log('[sync:push] Pushing clients:', JSON.stringify(clientChanges, null, 2))
    const result = await safePush(() => syncApi.pushClients(storeId, clientChanges), 'clients')
    clientIdMappings = result.id_mappings || {}

    await applyClientMappings(result)
  }

  // Step 2: Push invoices with items and client id mappings
  if (hasChanges(c.invoices)) {
    const invoiceChanges = {
      created: (c.invoices?.created || []).map((inv: any) => formatInvoiceForPush(inv, c)),
      updated: (c.invoices?.updated || []).map((inv: any) => formatInvoiceForPush(inv, c)),
      deleted: c.invoices?.deleted || [],
    }

    if (invoiceChanges.created.length > 0 || invoiceChanges.updated.length > 0 || invoiceChanges.deleted.length > 0) {
      if (__DEV__) console.log('[sync:push] Pushing invoices:', JSON.stringify(invoiceChanges, null, 2))
      const result = await safePush(() => syncApi.pushInvoices(storeId, invoiceChanges, clientIdMappings), 'invoices')
      await applyInvoiceMappings(result)
    }
  }

  // Step 3: Push quotes with items and client id mappings
  if (hasChanges(c.quotes)) {
    const quoteChanges = {
      created: (c.quotes?.created || []).map((q: any) => formatQuoteForPush(q, c)),
      updated: (c.quotes?.updated || []).map((q: any) => formatQuoteForPush(q, c)),
      deleted: c.quotes?.deleted || [],
    }

    if (quoteChanges.created.length > 0 || quoteChanges.updated.length > 0 || quoteChanges.deleted.length > 0) {
      if (__DEV__) console.log('[sync:push] Pushing quotes:', JSON.stringify(quoteChanges, null, 2))
      const result = await safePush(() => syncApi.pushQuotes(storeId, quoteChanges, clientIdMappings), 'quotes')
      await applyQuoteMappings(result)
    }
  }
}

/**
 * Wrap a push call with detailed error logging for 422s.
 */
async function safePush<T>(fn: () => Promise<T>, entity: string): Promise<T> {
  try {
    return await fn()
  } catch (error: any) {
    if (__DEV__) {
      console.error(`[sync:push] ${entity} FAILED:`, error.response?.status)
      console.error(`[sync:push] ${entity} response:`, JSON.stringify(error.response?.data, null, 2))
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

  if (client.address_json) {
    try {
      data.address = JSON.parse(client.address_json)
    } catch {
      data.address = null
    }
  }

  if (client.location_json) {
    try {
      data.location = JSON.parse(client.location_json)
    } catch {
      data.location = null
    }
  }

  return data
}

function formatInvoiceForPush(invoice: any, allChanges: AnyChanges): any {
  const invoiceItems = (allChanges.invoice_items?.created || [])
    .filter((item: any) => item.invoice_id === invoice.id)
    .map(formatInvoiceItemForPush)

  return {
    local_id: invoice.id,
    client_id: invoice.client_id,
    payment_type: invoice.payment_type,
    issue_date: invoice.issue_date,
    due_date: invoice.due_date,
    subtotal: invoice.subtotal,
    tax_amount: invoice.tax_amount,
    discount_amount: invoice.discount_amount,
    total: invoice.total,
    notes: invoice.notes,
    salesman_id: invoice.salesman_id,
    tags_json: invoice.tags_json,
    meta_json: invoice.meta_json,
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

function formatQuoteForPush(quote: any, allChanges: AnyChanges): any {
  const quoteItems = (allChanges.quote_items?.created || [])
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

  return {
    local_id: quote.id,
    client_id: quote.client_id,
    issue_date: quote.issue_date,
    expiry_date: quote.expiry_date,
    subtotal: quote.subtotal,
    tax_amount: quote.tax_amount,
    total: quote.total,
    notes: quote.notes,
    tags_json: quote.tags_json,
    meta_json: quote.meta_json,
    items: quoteItems,
  }
}

/**
 * Apply server-assigned IDs back to local client records.
 */
async function applyClientMappings(result: { success: any[]; id_mappings: Record<string, string> }): Promise<void> {
  if (!result.success?.length) return

  await database.write(async () => {
    const collection = database.get('clients')
    for (const entry of result.success) {
      try {
        const client = await collection.find(entry.local_id)
        await client.update((c: any) => {
          c.serverId = entry.server_id
          c.isLocal = false
        })
      } catch {
        // Record may have been deleted locally
      }
    }
  })
}

/**
 * Apply server-assigned IDs back to local invoice records.
 */
async function applyInvoiceMappings(result: { success: any[] }): Promise<void> {
  if (!result.success?.length) return

  await database.write(async () => {
    const collection = database.get('invoices')
    for (const entry of result.success) {
      try {
        const invoice = await collection.find(entry.local_id)
        await invoice.update((inv: any) => {
          inv.serverId = entry.server_id
          if (entry.invoice_number) inv.invoiceNumber = entry.invoice_number
          inv.isLocal = false
        })
      } catch {
        // Record may have been deleted locally
      }
    }
  })
}

/**
 * Apply server-assigned IDs back to local quote records.
 */
async function applyQuoteMappings(result: { success: any[] }): Promise<void> {
  if (!result.success?.length) return

  await database.write(async () => {
    const collection = database.get('quotes')
    for (const entry of result.success) {
      try {
        const quote = await collection.find(entry.local_id)
        await quote.update((q: any) => {
          q.serverId = entry.server_id
          if (entry.quote_number) q.quoteNumber = entry.quote_number
          q.isLocal = false
        })
      } catch {
        // Record may have been deleted locally
      }
    }
  })
}
