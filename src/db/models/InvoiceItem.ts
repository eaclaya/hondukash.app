import { Model } from '@nozbe/watermelondb'
import { field, immutableRelation, relation } from '@nozbe/watermelondb/decorators'

export default class InvoiceItem extends Model {
  static table = 'invoice_items'

  static associations = {
    invoices: { type: 'belongs_to' as const, key: 'invoice_id' },
    products: { type: 'belongs_to' as const, key: 'product_id' },
  }

  @field('invoice_id') invoiceId!: string
  @field('product_id') productId!: string
  @field('sku') sku!: string | null
  @field('description') description!: string | null
  @field('quantity') quantity!: number
  @field('unit_price') unitPrice!: number
  @field('base_unit_price') baseUnitPrice!: number
  @field('cost_price') costPrice!: number
  @field('discount_amount') discountAmount!: number
  @field('tax_amount') taxAmount!: number
  @field('total') total!: number
  @field('tax_rate_id') taxRateId!: string | null
  @field('tax_rate_value') taxRateValue!: number
  @field('tax_rate_type') taxRateType!: string
  @field('manual_discount_type') manualDiscountType!: string | null
  @field('manual_discount_value') manualDiscountValue!: number
  @field('applied_rules_json') appliedRulesJson!: string | null
  @field('price_list_id') priceListId!: string | null
  /** The seller typed this price (invoices:edit_price); rules and lists do not replace it. */
  @field('price_overridden') priceOverridden!: boolean | null

  @immutableRelation('invoices', 'invoice_id') invoice!: any
  @relation('products', 'product_id') product!: any
}
