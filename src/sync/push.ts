import * as syncApi from '@/api/sync'
import { database } from '@/db'
import type { SyncDatabaseChangeSet } from '@nozbe/watermelondb/sync'

/**
 * Push adapter for WatermelonDB synchronize().
 * Sends local changes to the server.
 */
export async function pushChanges(
  storeId: string,
  changes: SyncDatabaseChangeSet,
  lastPulledAt: number
): Promise<void> {
  // Only push tables that can be modified locally
  const pushableChanges: Record<string, any> = {}

  // Clients: full CRUD
  if (changes.clients) {
    pushableChanges.clients = {
      created: changes.clients.created.map(formatClientForPush),
      updated: changes.clients.updated.map(formatClientForPush),
      deleted: changes.clients.deleted,
    }
  }

  // Invoices + items: create only
  if (changes.invoices) {
    pushableChanges.invoices = {
      created: changes.invoices.created.map((inv: any) => formatInvoiceForPush(inv, changes)),
      updated: [],
      deleted: [],
    }
  }

  // Skip read-only tables: products, product_stores, categories, tax_rates

  const hasChanges = Object.values(pushableChanges).some(
    (table: any) =>
      table.created.length > 0 ||
      table.updated.length > 0 ||
      table.deleted.length > 0
  )

  if (!hasChanges) {
    return
  }

  const result = await syncApi.push(storeId, pushableChanges, lastPulledAt)

  // Apply ID mappings from server
  if (result.id_mappings) {
    await applyIdMappings(result.id_mappings)
  }
}

function formatClientForPush(client: any): any {
  const data: any = {
    id: client.id,
    name: client.name,
    type: client.type,
    tax_id: client.tax_id,
    email: client.email,
    phone: client.phone,
    server_id: client.server_id,
  }

  // Convert address_json back to address object
  if (client.address_json) {
    try {
      data.address = JSON.parse(client.address_json)
    } catch {
      data.address = null
    }
  }

  return data
}

function formatInvoiceForPush(invoice: any, allChanges: SyncDatabaseChangeSet): any {
  // Find related invoice items from the changes
  const invoiceItems = (allChanges.invoice_items?.created || [])
    .filter((item: any) => item.invoice_id === invoice.id)
    .map((item: any) => ({
      product_server_id: item.product_server_id,
      quantity: item.quantity,
      unit_price: item.unit_price,
      discount_amount: item.discount_amount,
      tax_amount: item.tax_amount,
      total: item.total,
    }))

  return {
    id: invoice.id,
    client_id: invoice.client_id,
    client_server_id: invoice.client_id, // Will be resolved server-side
    local_draft_number: invoice.local_draft_number,
    payment_type: invoice.payment_type,
    issue_date: invoice.issue_date,
    due_date: invoice.due_date,
    subtotal: invoice.subtotal,
    tax_amount: invoice.tax_amount,
    discount_amount: invoice.discount_amount,
    total: invoice.total,
    notes: invoice.notes,
    items: invoiceItems,
  }
}

/**
 * Apply server-assigned IDs back to local records.
 * Updates server_id, invoice_number, and is_synced fields.
 */
async function applyIdMappings(
  mappings: Record<string, Record<string, any>>
): Promise<void> {
  await database.write(async () => {
    // Apply client ID mappings
    if (mappings.clients) {
      const clientsCollection = database.get('clients')
      for (const [localId, serverId] of Object.entries(mappings.clients)) {
        try {
          const client = await clientsCollection.find(localId)
          await client.update((c: any) => {
            c.serverId = serverId
            c.isSynced = true
          })
        } catch {
          // Record may have been deleted locally
        }
      }
    }

    // Apply invoice ID mappings
    if (mappings.invoices) {
      const invoicesCollection = database.get('invoices')
      for (const [localId, mapping] of Object.entries(mappings.invoices)) {
        const { server_id, invoice_number, error } = mapping as any
        try {
          const invoice = await invoicesCollection.find(localId)
          await invoice.update((inv: any) => {
            if (server_id) {
              inv.serverId = server_id
              inv.invoiceNumber = invoice_number
              inv.isSynced = true
              inv.syncError = null
            } else if (error) {
              inv.syncError = error
            }
          })
        } catch {
          // Record may have been deleted locally
        }
      }
    }
  })
}
