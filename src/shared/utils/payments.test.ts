import { describe, expect, it } from 'vitest'
import { buildEmbeddedPayment, changeDue, tenderProblem } from './payments'

describe('a cash sale is paid with what was handed over', () => {
  it('refuses cash short of the total, or none at all', () => {
    expect(tenderProblem('cash', 0, 570)).toBe('cash_short')
    expect(tenderProblem('cash', 569.99, 570)).toBe('cash_short')
    expect(tenderProblem('cash', 570, 570)).toBeNull()
    expect(tenderProblem('cash', 600, 570)).toBeNull()
  })

  it('does not ask a card or a transfer for cash', () => {
    expect(tenderProblem('card', 0, 570)).toBeNull()
  })

  it('gives change, never a negative balance', () => {
    expect(changeDue('cash', 600, 570)).toBe(30)
    expect(changeDue('cash', 500, 570)).toBe(0)
    expect(changeDue('card', 600, 570)).toBe(0)
  })

  it('sends cash tendered only for cash, and the reference only for the rest', () => {
    const base = { accountId: 'acc', total: 570, cashTendered: 600, referenceNumber: 'REF-1', paymentDate: '2026-11-25' }
    expect(buildEmbeddedPayment({ ...base, method: 'cash' })).toMatchObject({ amount: 570, cash_tendered: 600, reference_number: null })
    expect(buildEmbeddedPayment({ ...base, method: 'card' })).toMatchObject({ amount: 570, cash_tendered: 0, reference_number: 'REF-1' })
  })

  it('embeds nothing without a method and an account', () => {
    expect(buildEmbeddedPayment({ method: 'cash', accountId: null, total: 1, cashTendered: 1, referenceNumber: null, paymentDate: 'x' })).toBeNull()
  })
})
