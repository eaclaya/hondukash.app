import { describe, expect, it } from 'vitest'
import { defaultInvoiceType, typeDefaults, takesStockAtCreation } from './invoiceTypes'
import { allowedSalesman, initialSalesman } from './salesman'
import { availableStock, exceedsStock } from './stock'
import { netFromGross, priceTypedLine, typedBelowCost, typedUnitPrice } from './typedPrice'
import type { AppConfigInvoiceType } from '@/shared/types'

const type = (over: Partial<AppConfigInvoiceType>): AppConfigInvoiceType => ({
  id: 't', code: 'invoice', name: 'Factura', prefix: 'FA', is_system: false, uses_sequences: true,
  affects_stock: true, stock_at_creation: true, account_at_creation: true,
  defaults: { price_list_id: null, payment_type: null, due_in_days: null }, ...over,
})

describe('sale types', () => {
  it('starts on the system type', () => {
    expect(defaultInvoiceType([type({ id: 'a' }), type({ id: 'sys', is_system: true })])?.id).toBe('sys')
    expect(defaultInvoiceType(undefined)).toBeNull()
  })

  it('applies the type defaults, holding back credit from who may not choose it', () => {
    const credit = type({ defaults: { price_list_id: 'pl', payment_type: 'credit', due_in_days: 30 } })
    expect(typeDefaults(credit, true)).toEqual({ priceListId: 'pl', paymentType: 'credit', dueInDays: 30 })
    expect(typeDefaults(credit, false)).toEqual({ priceListId: 'pl', paymentType: 'cash', dueInDays: null })
  })

  it('checks stock only for a type that takes it at creation', () => {
    expect(takesStockAtCreation(type({ stock_at_creation: false }))).toBe(false)
    expect(takesStockAtCreation(null)).toBe(true)
  })
})

describe('the salesman', () => {
  const cfg = { enabled: true, salesmen: [{ id: 'ana', name: 'Ana' }, { id: 'luis', name: 'Luis' }], default_for_current_user: { id: 'ana', name: 'Ana' } }

  it('is nobody when the feature is off', () => {
    expect(initialSalesman({ ...cfg, enabled: false }, true, 'luis')).toBeNull()
  })

  it('is the user without change_salesman, whatever was chosen', () => {
    expect(initialSalesman(cfg, false, 'luis')).toBe('ana')
    expect(allowedSalesman(cfg, false, 'luis', 'luis')).toBe('ana')
  })

  it("starts on the client's salesman when selectable, else the user", () => {
    expect(initialSalesman(cfg, true, 'luis')).toBe('luis')
    expect(initialSalesman(cfg, true, 'gone')).toBe('ana')
    expect(allowedSalesman(cfg, true, 'gone', null)).toBe('ana')
  })
})

describe('stock', () => {
  it('sells what is on hand less what is reserved', () => {
    expect(availableStock({ quantity: 10, reservedQuantity: 3 })).toBe(7)
    expect(availableStock({ quantity: 2, reservedQuantity: 5 })).toBe(0)
    expect(availableStock(null)).toBe(0)
  })

  it('refuses more than that, except services or types that take stock later', () => {
    expect(exceedsStock({ wanted: 8, available: 7, isService: false, takesStock: true })).toBe(true)
    expect(exceedsStock({ wanted: 8, available: 7, isService: true, takesStock: true })).toBe(false)
    expect(exceedsStock({ wanted: 8, available: 7, isService: false, takesStock: false })).toBe(false)
  })
})

describe('a typed price', () => {
  it('stores L580 with 15% tax as 504.3479, rounded up so the shelf price holds', () => {
    expect(netFromGross(580, 15)).toBe(504.3479)
    expect(typedUnitPrice(580, 15, true)).toBe(504.3479)
    expect(typedUnitPrice(580, 15, false)).toBe(580)
  })

  it('prices like Example 1 of the contract with a fixed L10 off', () => {
    const line = priceTypedLine({
      quantity: 1, unitPrice: 504.3479, manualDiscountType: 'fixed', manualDiscountValue: 10,
      taxRateType: 'percentage', taxRateValue: 15, taxInclusive: true,
    })
    expect(line).toEqual({ unitPrice: 504.3479, discountAmount: 8.6957, subtotal: 495.65, taxAmount: 74.35, total: 570 })
  })

  it('is below cost under the net unit cost', () => {
    expect(typedBelowCost(39.99, 40)).toBe(true)
    expect(typedBelowCost(40, 40)).toBe(false)
    expect(typedBelowCost(1, null)).toBe(false)
  })
})
