/**
 * The sale types a user may sell under (`GET /config` → `invoices.types`, already filtered by the
 * type's create permission). The push files and numbers a sale by `invoice_type_id`, but does not
 * apply the type's defaults; the device does, as the web form does when a type is picked
 * (checkout contract Part 0 §0.2 row 10, A §3).
 */
import type { AppConfigInvoiceType } from '@/shared/types'

/** The system invoice type, else the first offered; null when the config lists none (older server). */
export function defaultInvoiceType(types: AppConfigInvoiceType[] | null | undefined): AppConfigInvoiceType | null {
  if (!types || types.length === 0) return null
  return types.find((t) => t.is_system) ?? types[0]
}

export function findInvoiceType(types: AppConfigInvoiceType[] | null | undefined, id: string | null): AppConfigInvoiceType | null {
  if (!types || !id) return null
  return types.find((t) => t.id === id) ?? null
}

export interface TypeDefaultsResult {
  priceListId: string | null
  paymentType: 'cash' | 'credit' | null
  dueInDays: number | null
}

/**
 * What picking `type` sets on the sale. A credit default only applies when the user may choose
 * credit; the push would refuse it otherwise. Null means "leave as is".
 */
export function typeDefaults(type: AppConfigInvoiceType | null, canSetPaymentType: boolean): TypeDefaultsResult {
  const d = type?.defaults
  const paymentType = d?.payment_type === 'credit' && !canSetPaymentType ? 'cash' : (d?.payment_type ?? null)
  return {
    priceListId: d?.price_list_id ?? null,
    paymentType,
    dueInDays: paymentType === 'credit' ? (d?.due_in_days ?? null) : null,
  }
}

/** Whether the sale takes stock when created; the push checks stock only then. Unknown: yes. */
export function takesStockAtCreation(type: AppConfigInvoiceType | null): boolean {
  return type ? type.stock_at_creation : true
}

/** Whether the client's account is posted at creation; if not, the credit limit is checked later. */
export function postsAccountAtCreation(type: AppConfigInvoiceType | null): boolean {
  return type ? type.account_at_creation : true
}
