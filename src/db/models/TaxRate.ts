import { Model } from '@nozbe/watermelondb'
import { field, text } from '@nozbe/watermelondb/decorators'

export default class TaxRate extends Model {
  static table = 'tax_rates'

  @field('server_id') serverId!: string
  @text('name') name!: string
  @field('tax_rate') taxRate!: number
  @field('calculation_type') calculationType!: string
  @field('compound') compound!: boolean | null
  @text('rules_json') rulesJson!: string | null
  @field('is_default') isDefault!: boolean

  /** The rate's rules (`{ exemptions: [{ type, value }] }`), as `GET /sync/tax-rates` sends them. */
  get rules(): { exemptions?: Array<{ type: string; value: string }> } | null {
    if (!this.rulesJson) return null
    try {
      const parsed = JSON.parse(this.rulesJson)
      if (Array.isArray(parsed)) return { exemptions: parsed }
      return parsed && typeof parsed === 'object' ? parsed : null
    } catch {
      return null
    }
  }
}
