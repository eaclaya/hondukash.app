import { Model } from '@nozbe/watermelondb'
import { field, text } from '@nozbe/watermelondb/decorators'

export default class TaxRate extends Model {
  static table = 'tax_rates'

  @field('server_id') serverId!: string
  @text('name') name!: string
  @field('tax_rate') taxRate!: number
  @field('calculation_type') calculationType!: string
  @field('is_default') isDefault!: boolean
}
