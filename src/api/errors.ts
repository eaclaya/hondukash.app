import { errorMessages } from '@/sync/syncState'

/** The first readable message of a failed API call: a Laravel field error, else its message. */
export function apiError(e: any): string {
  const errors = e?.response?.data?.errors
  const messages = errors ? errorMessages(errors) : []
  return messages[0] ?? e?.response?.data?.message ?? e?.message ?? 'Error'
}
