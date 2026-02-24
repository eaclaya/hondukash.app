import { Model } from '@nozbe/watermelondb'
import { field, immutableRelation } from '@nozbe/watermelondb/decorators'

export default class InvoiceItem extends Model {
  static table = 'invoice_items'

  static associations = {
    invoices: { type: 'belongs_to' as const, key: 'invoice_id' },
  }

  @field('invoice_id') invoiceId!: string
  @field('product_server_id') productServerId!: string
  @field('quantity') quantity!: number
  @field('unit_price') unitPrice!: number
  @field('discount_amount') discountAmount!: number
  @field('tax_amount') taxAmount!: number
  @field('total') total!: number

  @immutableRelation('invoices', 'invoice_id') invoice!: any
}
