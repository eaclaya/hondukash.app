/**
 * What the device remembers about a document the server refused, and what it does next.
 *
 * The push answers each refused document with a `code` and `retryable` (checkout contract E §3.4).
 * `invalid` and `rejected` will be refused again as sent, so the sale is parked until the seller
 * changes it or asks to send it again; `register_required` and `server` are retried on every sync.
 * Older annotations were the bare `errors` map; they read as retryable, as they were treated.
 */
import type { PushErrorCode } from '@/shared/types'

export interface SyncError {
  code: PushErrorCode | null
  retryable: boolean
  errors: Record<string, unknown>
}

export function serializeSyncError(entry: { code?: PushErrorCode; retryable?: boolean; errors?: Record<string, unknown> }): string {
  const code = entry.code ?? null
  // Without a code (client pushes, older servers) only a server fault is worth retrying blindly.
  const retryable = entry.retryable ?? (code === null ? false : code === 'server' || code === 'register_required')
  return JSON.stringify({ code, retryable, errors: entry.errors ?? {} })
}

export function parseSyncError(json: string | null | undefined): SyncError | null {
  if (!json) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return { code: null, retryable: true, errors: { error: json } }
  }
  if (parsed && typeof parsed === 'object' && 'retryable' in parsed && 'errors' in parsed) {
    const p = parsed as { code?: PushErrorCode | null; retryable?: boolean; errors?: Record<string, unknown> }
    return { code: p.code ?? null, retryable: p.retryable !== false, errors: p.errors ?? {} }
  }
  return { code: null, retryable: true, errors: (parsed as Record<string, unknown>) ?? {} }
}

/** Parked: the server will refuse it again as it stands, so it is not pushed until changed. */
export function isParked(json: string | null | undefined): boolean {
  const error = parseSyncError(json)
  return !!error && !error.retryable
}

/** Every message in a nested Laravel error bag, in order, without the keys. */
export function errorMessages(errors: unknown): string[] {
  if (errors === null || errors === undefined) return []
  if (typeof errors === 'string') return [errors]
  if (Array.isArray(errors)) return errors.flatMap(errorMessages)
  if (typeof errors === 'object') return Object.values(errors as Record<string, unknown>).flatMap(errorMessages)
  return [String(errors)]
}

/** A sale is held while its client cannot be sold to yet: refused, or still pending approval. */
export function isHeldByClient(client: { approval_status?: string | null; is_active?: boolean; sync_error_json?: string | null; server_id?: string | null } | null | undefined): boolean {
  if (!client) return false
  if (client.approval_status === 'pending' && client.is_active === false) return true
  return !client.server_id && !!client.sync_error_json
}
