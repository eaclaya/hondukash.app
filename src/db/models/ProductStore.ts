import { Model } from '@nozbe/watermelondb'
import { field, immutableRelation } from '@nozbe/watermelondb/decorators'

export default class ProductStore extends Model {
  static table = 'product_stores'

  static associations = {
    products: { type: 'belongs_to' as const, key: 'product_id' },
  }

  @field('product_id') productId!: string
  @field('store_id') storeId!: string
  @field('quantity') quantity!: number
  @field('reserved_quantity') reservedQuantity!: number
  @field('price') price!: number | null
  @field('cost') cost!: number | null
  @field('location') location!: string | null

  @immutableRelation('products', 'product_id') product!: any
}
