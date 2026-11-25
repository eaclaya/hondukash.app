import type { UserProfile } from '@/shared/types'

/**
 * Check if a user has a specific permission string.
 * Permission format: "entity:action" (e.g., "invoices:create", "clients:view")
 */
export function hasPermission(user: UserProfile | null, permission: string): boolean {
  if (!user) return false
  return user.permissions.includes(permission)
}

/**
 * Check multiple permissions — returns true if user has ALL of them.
 */
export function hasAllPermissions(user: UserProfile | null, permissions: string[]): boolean {
  if (!user) return false
  return permissions.every((p) => user.permissions.includes(p))
}

/**
 * Check multiple permissions — returns true if user has ANY of them.
 */
export function hasAnyPermission(user: UserProfile | null, permissions: string[]): boolean {
  if (!user) return false
  return permissions.some((p) => user.permissions.includes(p))
}

/**
 * Check if user can create invoices.
 * The permission alone: the app on/off switch was removed on the server.
 */
export function canCreateInvoices(user: UserProfile | null): boolean {
  if (!user) return false
  return hasPermission(user, 'invoices:create')
}

/**
 * Check if user can create quotes.
 * The permission alone: the app on/off switch was removed on the server.
 */
export function canCreateQuotes(user: UserProfile | null): boolean {
  if (!user) return false
  return hasPermission(user, 'quotes:create')
}
