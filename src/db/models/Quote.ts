import { Model } from '@nozbe/watermelondb'
import { field, text, relation, children } from '@nozbe/watermelondb/decorators'

export default class Quote extends Model {
  static table = 'quotes'

  static associations = {
    clients: { type: 'belongs_to' as const, key: 'client_id' },
    quote_items: { type: 'has_many' as const, foreignKey: 'quote_id' },
  }

  @field('server_id') serverId!: string | null
  @field('quote_number') quoteNumber!: string | null
  @field('client_id') clientId!: string
  @field('store_id') storeId!: string
  @field('status') status!: string
  @field('issue_date') issueDate!: string
  @field('expiry_date') expiryDate!: string | null
  @field('subtotal') subtotal!: number
  @field('tax_amount') taxAmount!: number
  @field('total') total!: number
  @text('notes') notes!: string | null
  @field('tags_json') tagsJson!: string | null
  @field('meta_json') metaJson!: string | null
  @field('price_list_id') priceListId!: string | null
  @field('discount_amount') discountAmount!: number | null
  @field('sync_error_json') syncErrorJson!: string | null
  @field('is_local') isLocal!: boolean
  @field('server_created_at') serverCreatedAt!: number | null

  @relation('clients', 'client_id') client!: any
  @children('quote_items') items!: any
}
