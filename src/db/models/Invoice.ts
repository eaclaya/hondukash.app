import { Model } from '@nozbe/watermelondb'
import { field, text, relation, children } from '@nozbe/watermelondb/decorators'

export default class Invoice extends Model {
  static table = 'invoices'

  static associations = {
    clients: { type: 'belongs_to' as const, key: 'client_id' },
    invoice_items: { type: 'has_many' as const, foreignKey: 'invoice_id' },
  }

  @field('server_id') serverId!: string | null
  @field('local_draft_number') localDraftNumber!: string
  @field('invoice_number') invoiceNumber!: string | null
  @field('client_id') clientId!: string
  @field('store_id') storeId!: string
  @field('status') status!: string
  @field('payment_type') paymentType!: string
  @field('issue_date') issueDate!: string
  @field('due_date') dueDate!: string | null
  @field('subtotal') subtotal!: number
  @field('tax_amount') taxAmount!: number
  @field('discount_amount') discountAmount!: number
  @field('total') total!: number
  @text('notes') notes!: string | null
  @field('is_synced') isSynced!: boolean
  @field('sync_error') syncError!: string | null

  @relation('clients', 'client_id') client!: any
  @children('invoice_items') items!: any
}
