import { describe, expect, it } from 'vitest'
import {
  calculateDiscountAmount,
  calculateLineTotal,
  calculateSummary,
  calculateTaxAmount,
  cents,
  precise,
} from './calculations'

/**
 * The worked examples of the web's checkout contract (Part C §6, `docs/checkout-contract.md` in the
 * hondukash repo), computed with the server's formulas. A mismatch here is a wrong number in the
 * tenant's books, because the push stores the device's price and discount as sent.
 */

function line(qty: number, price: number, discount: number, rate: number, taxInclusive: boolean) {
  const tax = calculateTaxAmount(qty, price, discount, rate, 'percentage', taxInclusive)
  return {
    quantity: qty,
    unitPrice: price,
    discountAmount: discount,
    taxAmount: tax,
    total: calculateLineTotal(qty, price, discount, tax),
  }
}

describe('money primitives', () => {
  it('settles cents half away from zero on the decimal the arithmetic meant', () => {
    expect(cents(91.3 * 1.15)).toBe(105)
    expect(cents(136.665)).toBe(136.67)
    expect(cents(-0.005)).toBe(-0.01)
  })

  it('keeps four decimals the way PHP round($x, 4) does', () => {
    expect(precise(10 / 1.15)).toBe(8.6957)
    expect(precise(151.30437)).toBe(151.3044)
    expect(precise(0.00004)).toBe(0)
  })
})

describe('checkout contract worked examples', () => {
  it('Example 1: a fixed L10 off a L580 shelf price costs exactly L570', () => {
    const d = calculateDiscountAmount(1, 504.3479, 'fixed', 10, true, 15)
    expect(d).toBe(8.6957)
    const l = line(1, 504.3479, d, 15, true)
    expect(l.taxAmount).toBe(74.35)
    expect(l.total).toBe(570)
  })

  it('Example 1b: a manual 10% keeps four decimals and the shelf price holds', () => {
    const d = calculateDiscountAmount(3, 504.3479, 'percentage', 10, true, 15)
    expect(d).toBe(151.3044)
    const l = line(3, 504.3479, d, 15, true)
    expect(l.taxAmount).toBe(204.26)
    expect(l.total).toBe(1566)
    expect(calculateSummary([l])).toMatchObject({ subtotal: 1361.74, taxAmount: 204.26, total: 1566 })
  })

  it('Example 2: an exempt line takes no tax', () => {
    const l = line(2, 100, 10, 0, false)
    expect(l.taxAmount).toBe(0)
    expect(l.total).toBe(190)
  })

  it('Example 3: mixed rates tax-exclusive tax the settled subtotal', () => {
    const lines = [line(1, 91.3, 0, 15, false), line(3, 45.555, 0, 18, false), line(1, 20, 0, 0, false)]
    expect(lines.map((l) => l.taxAmount)).toEqual([13.7, 24.6, 0])
    expect(lines.map((l) => l.total)).toEqual([105, 161.27, 20])
    expect(calculateSummary(lines)).toEqual({ subtotal: 247.97, taxAmount: 38.3, discountAmount: 0, total: 286.27 })
  })

  it('Example 4: seven at a L350 shelf price cost exactly L2450', () => {
    const l = line(7, 304.3478, 0, 15, true)
    expect(l.taxAmount).toBe(319.57)
    expect(l.total).toBe(2450)
  })
})
