import { describe, expect, it } from 'vitest'
import { cashAccountFor, registerDecision } from './register'
import type { RegisterSession, RegisterStatus } from '@/api/register'

const session = (id: string, account = `acc-${id}`): RegisterSession => ({
  id, session_number: id, store_id: 's', status: 'open', cashier_id: null, opened_at: null, opening_amount: 0,
  closed_at: null, closing_amount: null, expected_amount: null, variance: null,
  drawer: { id: `d-${id}`, identifier: null, name: `Caja ${id}`, deposit_account_id: account },
})
const status = (over: Partial<RegisterStatus>): RegisterStatus => ({
  enabled: true, on_duty: false, require_open_register: false, own_session: null, store_sessions: [], openable_drawers: [], ...over,
})

describe('the register at checkout', () => {
  it('changes nothing without cash management', () => {
    expect(registerDecision(status({ enabled: false, on_duty: true }))).toMatchObject({ mustOpenOwnRegister: false, cashAllowed: true })
    expect(registerDecision(null).cashAllowed).toBe(true)
  })

  it('stops an on-duty cashier until their own register is open', () => {
    expect(registerDecision(status({ on_duty: true, store_sessions: [session('a')] }))).toMatchObject({
      mustOpenOwnRegister: true, cashAllowed: false,
    })
  })

  it("claims the user's own register", () => {
    const own = session('mine')
    expect(registerDecision(status({ on_duty: true, own_session: own, store_sessions: [own, session('b')] }))).toMatchObject({
      mustOpenOwnRegister: false, cashAllowed: true, defaultSessionId: 'mine',
    })
  })

  it('lets anyone else put cash into the only open register, or pick among several', () => {
    expect(registerDecision(status({ store_sessions: [session('a')] })).defaultSessionId).toBe('a')
    const two = registerDecision(status({ store_sessions: [session('a'), session('b')] }))
    expect(two.defaultSessionId).toBeNull()
    expect(two.cashRegisters).toHaveLength(2)
  })

  it('takes no cash with no register open, and no cash invoice when the company requires one', () => {
    expect(registerDecision(status({})).cashAllowed).toBe(false)
    expect(registerDecision(status({})).cashInvoiceAllowed).toBe(true)
    expect(registerDecision(status({ require_open_register: true })).cashInvoiceAllowed).toBe(false)
  })

  it("posts cash to the register's deposit account", () => {
    expect(cashAccountFor(session('a', 'caja-1'), 'other')).toBe('caja-1')
    expect(cashAccountFor(null, 'other')).toBe('other')
  })
})
