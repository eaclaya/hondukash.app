import { Model } from '@nozbe/watermelondb'
import { field, text, children } from '@nozbe/watermelondb/decorators'
import { parseStringList } from './json'

export default class Product extends Model {
  static table = 'products'

  static associations = {
    product_stores: { type: 'has_many' as const, foreignKey: 'product_id' },
    invoice_items: { type: 'has_many' as const, foreignKey: 'product_id' },
  }

  @field('server_id') serverId!: string
  @text('sku') sku!: string | null
  @text('name') name!: string
  @text('description') description!: string | null
  @text('barcode') barcode!: string | null
  @field('is_service') isService!: boolean
  @field('base_price') basePrice!: number
  @field('base_cost') baseCost!: number
  @field('category_id') categoryId!: string | null
  @field('tax_rate_id') taxRateId!: string | null
  @field('is_active') isActive!: boolean
  @text('images_json') imagesJson!: string | null
  @text('tags_json') tagsJson!: string | null
  @field('server_created_at') serverCreatedAt!: number | null
  @field('server_updated_at') serverUpdatedAt!: number | null

  get images(): Array<{ id: number; url: string; thumb: string }> {
    if (!this.imagesJson) return []
    try { return JSON.parse(this.imagesJson) } catch { return [] }
  }

  get tags(): string[] {
    return parseStringList(this.tagsJson)
  }

  get thumbUrl(): string | null {
    const imgs = this.images
    return imgs.length > 0 ? imgs[0].thumb : null
  }

  @children('product_stores') productStores!: any
  @children('invoice_items') invoiceItems!: any
}
