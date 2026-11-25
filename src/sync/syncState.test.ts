import { describe, expect, it } from 'vitest'
import { errorMessages, isHeldByClient, isParked, parseSyncError, serializeSyncError } from './syncState'

describe('a refused push', () => {
  it('parks what the server would refuse again and retries the rest', () => {
    expect(isParked(serializeSyncError({ code: 'invalid', retryable: false, errors: {} }))).toBe(true)
    expect(isParked(serializeSyncError({ code: 'rejected', retryable: false, errors: {} }))).toBe(true)
    expect(isParked(serializeSyncError({ code: 'server', retryable: true, errors: {} }))).toBe(false)
    expect(isParked(serializeSyncError({ code: 'register_required', errors: {} }))).toBe(false)
  })

  it('parks a refusal without a code, which is a validation error', () => {
    expect(isParked(serializeSyncError({ errors: { name: ['required'] } }))).toBe(true)
  })

  it('reads older bare annotations as retryable, as they were treated', () => {
    expect(parseSyncError('{"client_id":["missing"]}')).toEqual({ code: null, retryable: true, errors: { client_id: ['missing'] } })
    expect(isParked(null)).toBe(false)
  })

  it('lists the messages of a nested error bag', () => {
    expect(errorMessages({ item_errors: { 0: { stock: 'Insufficient stock' } }, payment: ['Needs account'] }))
      .toEqual(['Insufficient stock', 'Needs account'])
  })
})

describe('a sale waits for its client', () => {
  it('while the client is pending approval or was refused', () => {
    expect(isHeldByClient({ approval_status: 'pending', is_active: false })).toBe(true)
    expect(isHeldByClient({ approval_status: 'pending', is_active: true })).toBe(false)
    expect(isHeldByClient({ server_id: null, sync_error_json: '{}' })).toBe(true)
    expect(isHeldByClient({ server_id: 'srv', sync_error_json: null })).toBe(false)
  })
})
