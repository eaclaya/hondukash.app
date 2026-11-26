import { cents } from './calculations'
import type { AppConfigPayments, PaymentAccount } from '@/shared/types'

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

const BANK_METHODS = ['bank_transfer', 'check', 'credit_card', 'debit_card']

/**
 * The accounts a method may post to. The push refuses a cash payment into a bank account, or a
 * card, check or transfer into a cash account (`TenantPaymentService::accountSupportsMethod()`,
 * contract D §3.3 rule 13). The config names them per method; older configs only flag accounts.
 */
export function accountsForMethod(payments: AppConfigPayments | null | undefined, method: string | null): PaymentAccount[] {
  if (!payments || !method) return []
  const listed = payments.methods.find((m) => m.value === method)?.account_ids
  if (Array.isArray(listed)) return payments.accounts.filter((a) => listed.includes(a.id))
  if (method === 'cash') return payments.accounts.filter((a) => a.is_cash_account)
  if (BANK_METHODS.includes(method)) return payments.accounts.filter((a) => a.is_bank_account)
  return payments.accounts
}

/** The account to preselect: keep the current one if it still fits, else the first that does. */
export function accountForMethod(
  payments: AppConfigPayments | null | undefined,
  method: string | null,
  currentAccountId: string | null,
): string | null {
  const allowed = accountsForMethod(payments, method)
  if (currentAccountId && allowed.some((a) => a.id === currentAccountId)) return currentAccountId
  return (allowed.find((a) => a.is_register_default) ?? allowed[0])?.id ?? null
}
