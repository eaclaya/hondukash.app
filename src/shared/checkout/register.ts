/**
 * What the register rules allow at checkout (checkout contract D §4.6). The push never refuses a
 * sale for them — it files the cash under review instead — so the device is where they hold.
 *
 * Rule 1: an on-duty operator sells only with their own register open.
 * Rule 2: physical cash goes into an open register; with several and none the user's, they pick.
 * `require_open_register`: a cash invoice needs some open register even when unpaid.
 */
import type { RegisterSession, RegisterStatus } from '@/api/register'

export interface RegisterDecision {
  /** Selling is refused until the user opens their own register. */
  mustOpenOwnRegister: boolean
  /** A cash tender may be taken. */
  cashAllowed: boolean
  /** A cash invoice may be written at all (paid or not). */
  cashInvoiceAllowed: boolean
  /** The registers cash may go into; more than one means the user picks. */
  cashRegisters: RegisterSession[]
  /** The register the sale claims by default (`cash_session_id`), or null. */
  defaultSessionId: string | null
}

const UNRESTRICTED: RegisterDecision = {
  mustOpenOwnRegister: false,
  cashAllowed: true,
  cashInvoiceAllowed: true,
  cashRegisters: [],
  defaultSessionId: null,
}

export function registerDecision(status: RegisterStatus | null | undefined): RegisterDecision {
  if (!status || !status.enabled) return UNRESTRICTED
  const own = status.own_session
  if (status.on_duty && !own) {
    return { ...UNRESTRICTED, mustOpenOwnRegister: true, cashAllowed: false, cashInvoiceAllowed: false }
  }
  if (own) {
    return { mustOpenOwnRegister: false, cashAllowed: true, cashInvoiceAllowed: true, cashRegisters: [own], defaultSessionId: own.id }
  }
  const open = status.store_sessions ?? []
  return {
    mustOpenOwnRegister: false,
    cashAllowed: open.length > 0,
    cashInvoiceAllowed: !status.require_open_register || open.length > 0,
    cashRegisters: open,
    defaultSessionId: open.length === 1 ? open[0].id : null,
  }
}

/** The account a cash payment posts to: the register's deposit account, else the given fallback. */
export function cashAccountFor(session: RegisterSession | null | undefined, fallback: string | null): string | null {
  return session?.drawer?.deposit_account_id ?? fallback
}
