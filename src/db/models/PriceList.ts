import { Model } from '@nozbe/watermelondb'
import { field, text, children } from '@nozbe/watermelondb/decorators'

export default class PriceList extends Model {
  static table = 'price_lists'

  static associations = {
    price_list_products: { type: 'has_many' as const, foreignKey: 'price_list_id' },
  }

  @field('server_id') serverId!: string
  @text('name') name!: string
  @text('description') description!: string | null
  @field('discount_type') discountType!: string
  @field('default_discount') defaultDiscount!: number
  @field('is_default') isDefault!: boolean
  @field('is_active') isActive!: boolean
  @field('sort_order') sortOrder!: number

  @children('price_list_products') products!: any
}
