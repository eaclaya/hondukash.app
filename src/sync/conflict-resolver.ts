/**
 * Conflict resolution strategies for the sync engine.
 *
 * - Clients: Last-write-wins on updated_at. Duplicates tagged for admin review.
 * - Invoices/Quotes: No conflicts — always created locally, pushed to server.
 * - Products/Categories/TaxRates/PriceLists: Read-only on mobile, no conflicts.
 *
 * Server-side handles the actual conflict resolution.
 */

export type ConflictStrategy = 'last_write_wins' | 'server_wins' | 'client_wins'

/**
 * Determine which version should win for a given table.
 */
export function getConflictStrategy(tableName: string): ConflictStrategy {
  switch (tableName) {
    case 'clients':
      return 'last_write_wins'
    case 'products':
    case 'product_stores':
    case 'categories':
    case 'tax_rates':
    case 'price_lists':
    case 'price_list_products':
      return 'server_wins' // Read-only on mobile
    case 'invoices':
    case 'invoice_items':
    case 'quotes':
    case 'quote_items':
      return 'client_wins' // Created locally, server assigns final number
    default:
      return 'server_wins'
  }
}
