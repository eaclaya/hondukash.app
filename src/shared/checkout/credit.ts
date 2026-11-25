/**
 * Whether a sale may go on credit, checked on the device in the push's own order (checkout
 * contract B §6.2, D §2). The push runs the same checks against balances at sync and refuses the
 * whole sale as `rejected`, which is not retryable; checking here tells the seller at the counter.
 */
import type { AppConfigCredit } from '@/shared/types'

/** What the server uses when the tenant set nothing (`CreditSettings`). */
export const DEFAULT_CREDIT: AppConfigCredit = {
  terms: [15, 30, 45, 60, 90],
  default: 30,
  maxTerm: 90,
  exactDueDate: false,
  requiresAuthorization: false,
}

export interface CreditClient {
  phone: string | null
  /** Parsed `address` object as synced (`street`, `city`, …). */
  address: Record<string, unknown> | null
  creditAllowed: boolean | null
  creditLimit: number | null
  balance: number
}

export type CreditRefusal =
  | 'not_permitted'
  | 'typed_name'
  | 'not_authorized'
  | 'missing_contact'
  | 'over_limit'

export function creditSettings(credit: Partial<AppConfigCredit> | null | undefined): AppConfigCredit {
  const terms = (credit?.terms ?? DEFAULT_CREDIT.terms).filter((d) => Number.isInteger(d) && d > 0)
  const list = terms.length > 0 ? terms : DEFAULT_CREDIT.terms
  // A default not in the list falls back to the first listed term (CreditSettings::defaultTerm()).
  const preferred = credit?.default ?? DEFAULT_CREDIT.default
  const defaultTerm = preferred !== null && list.includes(preferred) ? preferred : list[0]
  return {
    terms: list,
    default: defaultTerm,
    maxTerm: credit?.maxTerm ?? Math.max(...list),
    exactDueDate: Boolean(credit?.exactDueDate),
    requiresAuthorization: Boolean(credit?.requiresAuthorization),
  }
}

/**
 * The terms this user may pick. Without `invoices:set_credit_days` only the default term: the
 * push refuses any other (`credit_days_not_permitted`).
 */
export function selectableTerms(credit: AppConfigCredit, canSetCreditDays: boolean): number[] {
  if (!canSetCreditDays) return credit.default ? [credit.default] : []
  return credit.terms
}

/** Whether `days` is a term the company accepts (`CreditSettings::accepts()`). */
export function acceptsTerm(credit: AppConfigCredit, days: number): boolean {
  if (!Number.isInteger(days) || days < 1) return false
  if (credit.exactDueDate) return days <= (credit.maxTerm ?? Math.max(...credit.terms))
  return credit.terms.includes(days)
}

/** Phone, and a street or a city (`CreditSettings::missingContactFields()`). */
export function hasCreditContact(client: Pick<CreditClient, 'phone' | 'address'>): boolean {
  const phone = (client.phone ?? '').trim()
  const street = String(client.address?.street ?? client.address?.line1 ?? '').trim()
  const city = String(client.address?.city ?? '').trim()
  return phone !== '' && (street !== '' || city !== '')
}

/** Credit still available to the billing client; null is no limit (null, 0 or negative). */
export function availableCredit(billing: Pick<CreditClient, 'creditLimit' | 'balance'>): number | null {
  const limit = billing.creditLimit
  if (limit === null || limit === undefined || !(limit > 0)) return null
  return Math.max(0, limit - Math.max(Number(billing.balance ?? 0), 0))
}

/**
 * The first reason this sale cannot go on credit, or null. `client` is the record on the sale
 * (contact info is read there); `billing` is its parent when it has one, else the same record
 * (authorization and limit are read there).
 */
export function creditRefusal(input: {
  canSetPaymentType: boolean
  typedName: boolean
  credit: AppConfigCredit
  client: CreditClient | null
  billing: CreditClient | null
  total: number
  /** The sale's type posts the account later (a paying step); the limit is checked then. */
  accountDeferred?: boolean
}): CreditRefusal | null {
  if (!input.canSetPaymentType) return 'not_permitted'
  if (input.typedName) return 'typed_name'
  const billing = input.billing ?? input.client
  if (input.credit.requiresAuthorization && billing && billing.creditAllowed !== true) return 'not_authorized'
  if (input.client && !hasCreditContact(input.client)) return 'missing_contact'
  if (!input.accountDeferred && billing) {
    const available = availableCredit(billing)
    if (available !== null && input.total - available > 0.01) return 'over_limit'
  }
  return null
}
