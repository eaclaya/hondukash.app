import { describe, expect, it } from 'vitest'
import { addDays, businessDate, daysBetween } from './businessDate'
import {
  acceptsTerm, availableCredit, creditRefusal, creditSettings, hasCreditContact, selectableTerms,
  type CreditClient,
} from './credit'

describe('the tenant calendar', () => {
  it('is still today in Tegucigalpa after 18:00, when UTC is already tomorrow', () => {
    const evening = new Date('2026-11-25T01:30:00Z') // 19:30 on the 24th in Tegucigalpa
    expect(businessDate(evening, 'America/Tegucigalpa')).toBe('2026-11-24')
  })

  it('counts a term in calendar days', () => {
    expect(addDays('2026-11-24', 30)).toBe('2026-12-24')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(daysBetween('2026-11-24', addDays('2026-11-24', 30))).toBe(30)
  })
})

describe('credit terms', () => {
  const credit = creditSettings({ terms: [15, 30, 60], default: 30, maxTerm: 60, exactDueDate: false })

  it('offers the company terms, or only the default without set_credit_days', () => {
    expect(selectableTerms(credit, true)).toEqual([15, 30, 60])
    expect(selectableTerms(credit, false)).toEqual([30])
  })

  it('falls back to the first term when the default is not offered', () => {
    expect(creditSettings({ terms: [15, 45], default: 30 }).default).toBe(15)
  })

  it('accepts listed terms, or any day up to the maximum with exact due dates', () => {
    expect(acceptsTerm(credit, 45)).toBe(false)
    expect(acceptsTerm({ ...credit, exactDueDate: true }, 45)).toBe(true)
    expect(acceptsTerm({ ...credit, exactDueDate: true }, 61)).toBe(false)
    expect(acceptsTerm(credit, 0)).toBe(false)
  })

  it('uses the server defaults when the config has none', () => {
    expect(creditSettings(undefined)).toMatchObject({ terms: [15, 30, 45, 60, 90], default: 30 })
  })
})

describe('who may buy on credit', () => {
  const client: CreditClient = {
    phone: '9999-0000', address: { street: 'Calle 1', city: 'Tegucigalpa' },
    creditAllowed: true, creditLimit: null, balance: 0,
  }
  const credit = creditSettings(undefined)
  const base = { canSetPaymentType: true, typedName: false, credit, client, billing: null, total: 1000 }

  it('lets a client with contact details and no limit buy on credit', () => {
    expect(creditRefusal(base)).toBeNull()
  })

  it('refuses in the push order', () => {
    expect(creditRefusal({ ...base, canSetPaymentType: false })).toBe('not_permitted')
    expect(creditRefusal({ ...base, typedName: true })).toBe('typed_name')
    expect(creditRefusal({ ...base, client: { ...client, phone: null } })).toBe('missing_contact')
    expect(creditRefusal({ ...base, client: { ...client, address: { street: '', city: '' } } })).toBe('missing_contact')
  })

  it('needs authorization on the billing client only when the company requires it', () => {
    const unauthorised = { ...client, creditAllowed: false }
    expect(creditRefusal({ ...base, client: unauthorised })).toBeNull()
    const requiring = { ...credit, requiresAuthorization: true }
    expect(creditRefusal({ ...base, credit: requiring, client: unauthorised })).toBe('not_authorized')
    // A contact buys on its parent's authorization.
    expect(creditRefusal({ ...base, credit: requiring, client: unauthorised, billing: client })).toBeNull()
  })

  it('treats a limit of null, 0 or less as unlimited', () => {
    expect(availableCredit({ creditLimit: null, balance: 5000 })).toBeNull()
    expect(availableCredit({ creditLimit: 0, balance: 5000 })).toBeNull()
    expect(availableCredit({ creditLimit: -1, balance: 5000 })).toBeNull()
    expect(availableCredit({ creditLimit: 3000, balance: 2500 })).toBe(500)
  })

  it('refuses a sale past the limit by more than a cent, unless the type posts the account later', () => {
    const limited = { ...client, creditLimit: 3000, balance: 2500 }
    expect(creditRefusal({ ...base, client: limited, total: 500.01 })).toBeNull()
    expect(creditRefusal({ ...base, client: limited, total: 500.02 })).toBe('over_limit')
    expect(creditRefusal({ ...base, client: limited, total: 900, accountDeferred: true })).toBeNull()
  })

  it('reads contact details from the record on the sale', () => {
    expect(hasCreditContact({ phone: '1', address: { city: 'SPS' } })).toBe(true)
    expect(hasCreditContact({ phone: '1', address: null })).toBe(false)
  })
})
