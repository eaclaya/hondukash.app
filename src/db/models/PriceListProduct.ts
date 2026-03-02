import { Model } from '@nozbe/watermelondb'
import { field, immutableRelation, relation } from '@nozbe/watermelondb/decorators'

export default class PriceListProduct extends Model {
  static table = 'price_list_products'

  static associations = {
    price_lists: { type: 'belongs_to' as const, key: 'price_list_id' },
    products: { type: 'belongs_to' as const, key: 'product_id' },
  }

  @field('price_list_id') priceListId!: string
  @field('product_id') productId!: string
  @field('store_id') storeId!: string
  @field('price') price!: number

  @immutableRelation('price_lists', 'price_list_id') priceList!: any
  @relation('products', 'product_id') product!: any
}
