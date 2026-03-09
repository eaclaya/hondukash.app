import { Model } from '@nozbe/watermelondb'
import { field, text, children, relation } from '@nozbe/watermelondb/decorators'

export default class Client extends Model {
  static table = 'clients'

  static associations = {
    invoices: { type: 'has_many' as const, foreignKey: 'client_id' },
    quotes: { type: 'has_many' as const, foreignKey: 'client_id' },
    price_lists: { type: 'belongs_to' as const, key: 'price_list_id' },
  }

  @field('server_id') serverId!: string | null
  @text('name') name!: string
  @field('type') type!: string
  @field('tax_id') taxId!: string | null
  @field('email') email!: string | null
  @field('phone') phone!: string | null
  @field('address_json') addressJson!: string | null
  @field('location_json') locationJson!: string | null
  @field('balance') balance!: number
  @field('is_active') isActive!: boolean
  @field('is_local') isLocal!: boolean
  @field('salesman_id') salesmanId!: string | null
  @field('price_list_id') priceListId!: string | null
  @field('server_created_at') serverCreatedAt!: number | null
  @field('server_updated_at') serverUpdatedAt!: number | null

  @children('invoices') invoices!: any
  @children('quotes') quotes!: any
  @relation('price_lists', 'price_list_id') priceList!: any
}
