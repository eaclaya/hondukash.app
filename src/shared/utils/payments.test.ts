import { describe, expect, it } from 'vitest'
import { accountForMethod, accountsForMethod, buildEmbeddedPayment, changeDue, tenderProblem } from './payments'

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

describe('each method posts to an account that can take it', () => {
  const accounts = [
    { id: 'cash', code: '1110', name: 'Caja', label: '1110 Caja', is_cash_account: true, is_bank_account: false },
    { id: 'bank', code: '1120', name: 'Banco', label: '1120 Banco', is_cash_account: false, is_bank_account: true },
  ]
  const flagged = { methods: [{ value: 'cash', label: 'Efectivo' }, { value: 'credit_card', label: 'Tarjeta' }, { value: 'other', label: 'Otro' }], accounts }

  it('reads the accounts the config lists for the method', () => {
    const listed = { methods: [{ value: 'cash', label: 'Efectivo', account_ids: ['bank'] }], accounts }
    expect(accountsForMethod(listed, 'cash').map((a) => a.id)).toEqual(['bank'])
  })

  it('falls back to the account flags', () => {
    expect(accountsForMethod(flagged, 'cash').map((a) => a.id)).toEqual(['cash'])
    expect(accountsForMethod(flagged, 'credit_card').map((a) => a.id)).toEqual(['bank'])
    expect(accountsForMethod(flagged, 'other').map((a) => a.id)).toEqual(['cash', 'bank'])
  })

  it('moves a card payment off the cash account', () => {
    expect(accountForMethod(flagged, 'credit_card', 'cash')).toBe('bank')
    expect(accountForMethod(flagged, 'other', 'cash')).toBe('cash')
  })
})
