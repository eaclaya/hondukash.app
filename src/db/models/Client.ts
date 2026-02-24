import { Model } from '@nozbe/watermelondb'
import { field, text, children } from '@nozbe/watermelondb/decorators'

export default class Client extends Model {
  static table = 'clients'

  static associations = {
    invoices: { type: 'has_many' as const, foreignKey: 'client_id' },
  }

  @field('server_id') serverId!: string | null
  @text('name') name!: string
  @field('type') type!: string
  @field('tax_id') taxId!: string | null
  @field('email') email!: string | null
  @field('phone') phone!: string | null
  @field('address_json') addressJson!: string | null
  @field('balance') balance!: number
  @field('is_synced') isSynced!: boolean

  @children('invoices') invoices!: any
}
