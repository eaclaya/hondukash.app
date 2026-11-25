import { cents } from './calculations'

/**
 * The tender a pushed cash sale embeds (`payment` on `POST /api/v1/sync/invoices`).
 *
 * The push books `amount` as received and only checks method and account, so a cash sale with
 * nothing or too little in `cash_tendered` was recorded fully paid (checkout contract D §3.3,
 * rules 2–5 are the web's and the app must check them itself). Until partial payments are built
 * the device takes the whole total: cash needs at least the total handed over, and only cash
 * carries a tendered figure.
 */
export interface EmbeddedPayment {
  method: string
  account_id: string
  amount: number
  payment_date: string
  reference_number: string | null
  cash_tendered: number
}

export type TenderProblem = 'cash_short' | null

export function tenderProblem(method: string | null, cashTendered: number, total: number): TenderProblem {
  if (method !== 'cash') return null
  return cents(cashTendered) + 0.0001 < cents(total) ? 'cash_short' : null
}

/** Change to hand back on a cash sale; never negative. */
export function changeDue(method: string | null, cashTendered: number, total: number): number {
  if (method !== 'cash') return 0
  return Math.max(cents(cashTendered - total), 0)
}

export function buildEmbeddedPayment(input: {
  method: string | null
  accountId: string | null
  total: number
  cashTendered: number
  referenceNumber: string | null
  paymentDate: string
}): EmbeddedPayment | null {
  if (!input.method || !input.accountId) return null
  return {
    method: input.method,
    account_id: input.accountId,
    amount: cents(input.total),
    payment_date: input.paymentDate,
    reference_number: input.method === 'cash' ? null : input.referenceNumber || null,
    cash_tendered: input.method === 'cash' ? cents(input.cashTendered) : 0,
  }
}
