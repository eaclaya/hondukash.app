/**
 * A price the seller types (`invoices:edit_price` / `quotes:edit_price`, checkout contract C §1.5).
 * The push stores it as sent and checks nothing, so the device is the only place the rules hold:
 * typed with tax under tax-inclusive pricing, stored net rounded up (`Money::netFromGross`), never
 * below net cost without `invoices:sell_below_cost`, and not replaced by rules or price lists.
 */
import { cents, percentageTax, precise } from '@/shared/pricing/money'

/** Net price from a gross one, rounded up to 4 decimals so the gross it gives back is not short. */
export function netFromGross(gross: number, ratePercent: number): number {
  if (!(ratePercent > 0)) return precise(gross)
  const net = gross / (1 + ratePercent / 100)
  return Math.ceil(Number((net * 10000).toFixed(6))) / 10000
}

/** The stored unit price for what the seller typed. */
export function typedUnitPrice(typed: number, ratePercent: number, taxInclusive: boolean): number {
  return taxInclusive ? netFromGross(typed, ratePercent) : precise(typed)
}

export interface TypedLineInput {
  quantity: number
  unitPrice: number
  manualDiscountType: 'percentage' | 'fixed' | null
  manualDiscountValue: number
  taxRateType: 'percentage' | 'fixed_amount'
  taxRateValue: number
  taxInclusive: boolean
}

export interface PricedLine {
  unitPrice: number
  discountAmount: number
  subtotal: number
  taxAmount: number
  total: number
}

/** A typed line priced the way the engine prices any line, with no rules or list on it. */
export function priceTypedLine(line: TypedLineInput): PricedLine {
  const q = Math.max(line.quantity, 0)
  const p = line.unitPrice
  let discount = 0
  if (line.manualDiscountType === 'percentage' && line.manualDiscountValue > 0) {
    discount = precise(p * q * (line.manualDiscountValue / 100))
  } else if (line.manualDiscountType === 'fixed' && line.manualDiscountValue > 0) {
    const rate = line.taxRateType === 'percentage' ? line.taxRateValue : 0
    discount = precise(line.taxInclusive && rate > 0 ? line.manualDiscountValue / (1 + rate / 100) : line.manualDiscountValue)
  }
  discount = precise(Math.min(discount, q * p))
  const net = Math.max(q * p - discount, 0)
  const subtotal = cents(net)
  const tax = line.taxRateType === 'fixed_amount'
    ? cents(Math.max(line.taxRateValue * Math.max(q, 1), 0))
    : percentageTax(net, line.taxRateValue, line.taxInclusive)
  return { unitPrice: p, discountAmount: discount, subtotal, taxAmount: tax, total: cents(subtotal + tax) }
}

/** Below cost: the typed net price under the line's net unit cost. */
export function typedBelowCost(unitPrice: number, netUnitCost: number | null): boolean {
  return netUnitCost !== null && netUnitCost > 0 && unitPrice < netUnitCost - 0.001
}
