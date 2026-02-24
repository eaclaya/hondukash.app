/**
 * Conflict resolution strategies for the mobile sync engine.
 *
 * - Clients: Last-write-wins on updated_at. Duplicates tagged for admin review.
 * - Invoices: No conflicts — always created locally, pushed to server.
 * - Products/Categories/TaxRates: Read-only on mobile, no conflicts.
 *
 * This module is intentionally minimal for MVP.
 * Server-side MobileSyncService handles the actual conflict resolution.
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
      return 'server_wins' // Read-only on mobile
    case 'invoices':
    case 'invoice_items':
      return 'client_wins' // Created locally, server assigns final number
    default:
      return 'server_wins'
  }
}
