import { Model } from '@nozbe/watermelondb'
import { field, text, relation, children } from '@nozbe/watermelondb/decorators'

export default class Invoice extends Model {
  static table = 'invoices'

  static associations = {
    clients: { type: 'belongs_to' as const, key: 'client_id' },
    invoice_items: { type: 'has_many' as const, foreignKey: 'invoice_id' },
  }

  @field('server_id') serverId!: string | null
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
  @field('balance') balance!: number
  @text('notes') notes!: string | null
  @field('tags_json') tagsJson!: string | null
  @field('meta_json') metaJson!: string | null
  @field('salesman_id') salesmanId!: string | null
  @field('is_local') isLocal!: boolean
  @field('sync_error_json') syncErrorJson!: string | null
  @field('payment_json') paymentJson!: string | null
  @field('price_list_id') priceListId!: string | null
  /** `{ identifier, start_sequence, end_sequence, limit_date }` of the CAI range, or null. */
  @field('sequence_json') sequenceJson!: string | null
  @field('invoice_type_id') invoiceTypeId!: string | null
  /** The register this sale's cash goes into (`cash_session_id` on the push). */
  @field('cash_session_id') cashSessionId!: string | null
  /** Device time of the sale (ISO); the server clamps it and dates the cash movement by it. */
  @field('occurred_at') occurredAt!: string | null
  @field('server_created_at') serverCreatedAt!: number | null

  @relation('clients', 'client_id') client!: any
  @children('invoice_items') items!: any
}
