import { Model } from '@nozbe/watermelondb'
import { field, immutableRelation } from '@nozbe/watermelondb/decorators'

export default class QuoteItem extends Model {
  static table = 'quote_items'

  static associations = {
    quotes: { type: 'belongs_to' as const, key: 'quote_id' },
  }

  @field('quote_id') quoteId!: string
  @field('product_id') productId!: string
  @field('sku') sku!: string | null
  @field('description') description!: string | null
  @field('quantity') quantity!: number
  @field('unit_price') unitPrice!: number
  @field('discount_amount') discountAmount!: number
  @field('tax_amount') taxAmount!: number
  @field('total') total!: number
  @field('applied_rules_json') appliedRulesJson!: string | null
  @field('manual_discount_type') manualDiscountType!: string | null
  @field('manual_discount_value') manualDiscountValue!: number | null
  @field('price_list_id') priceListId!: string | null
  /** The seller typed this price (invoices:edit_price); rules and lists do not replace it. */
  @field('price_overridden') priceOverridden!: boolean | null

  @immutableRelation('quotes', 'quote_id') quote!: any
}
