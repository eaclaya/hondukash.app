import { beforeEach, describe, expect, it } from 'vitest'
import { useInvoiceDraftStore, type CartPricer, type DraftLineInput } from './invoice-draft'

/**
 * A line's `base_unit_price` is the product's catalogue price, before any price list, rule or
 * typed price: what the server stores on the web save (`TenantInvoiceService`) and on the sync push
 * (`AppSyncService`, which ignores the figure the device sends). The 2026-11-26 replay found the
 * device storing the priced unit instead (docs/qa/2026-11-26-web-replay, finding 4).
 */

// Prices every line from a list at 80% of its catalogue price, 15% tax on top.
const listAt80: CartPricer = (cart) => {
  const items = cart.items.map((item) => {
    const unit = item.product_id === 'oil' ? 1347.8261 * 0.8 : 145 * 0.8
    const net = Math.round(unit * item.quantity * 100) / 100
    const tax = Math.round(net * 0.15 * 100) / 100
    return {
      unit_price: unit, discount_amount: 0, tax_amount: tax, total: net + tax, applied_rules: [],
      list_price: unit, tax_rate_id: 'isv', tax_rate_type: 'percentage', tax_rate_value: 15,
      cost_price: 1, below_cost: false,
    }
  })
  const subtotal = items.reduce((a, i) => a + i.total - i.tax_amount, 0)
  const tax = items.reduce((a, i) => a + i.tax_amount, 0)
  return { items, totals: { gross_subtotal: subtotal, subtotal, discount: 0, tax_amount: tax, total: subtotal + tax } }
}

const line = (productId: string, basePrice: number, quantity = 1): DraftLineInput => ({
  productId, productName: productId, productThumbUrl: null, sku: productId, description: null, quantity, basePrice,
})

describe('a line keeps its catalogue price as base_unit_price', () => {
  beforeEach(() => {
    useInvoiceDraftStore.getState().reset()
    useInvoiceDraftStore.getState().setPricer(listAt80, { taxInclusive: false })
  })

  it('while a price list sets the unit price', () => {
    useInvoiceDraftStore.getState().addLine(line('oil', 1347.8261, 3))
    const [item] = useInvoiceDraftStore.getState().items
    expect(item.unitPrice).toBeCloseTo(1078.2609, 4)
    expect(item.baseUnitPrice).toBe(1347.8261)
  })

  it('through a reprice and a merged quantity', () => {
    const draft = useInvoiceDraftStore.getState()
    draft.addLine(line('oil', 1347.8261))
    draft.addLine(line('oil', 1347.8261, 2))
    useInvoiceDraftStore.getState().reprice()
    const [item] = useInvoiceDraftStore.getState().items
    expect(item.quantity).toBe(3)
    expect(item.baseUnitPrice).toBe(1347.8261)
  })

  it('under a typed price', () => {
    const draft = useInvoiceDraftStore.getState()
    draft.addLine(line('res', 145, 5))
    draft.setItemTypedPrice(0, 130.4348)
    const [item] = useInvoiceDraftStore.getState().items
    expect(item.unitPrice).toBe(130.4348)
    expect(item.baseUnitPrice).toBe(145)
  })
})
