import type { UserProfile, AppConfig } from '@/shared/types'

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
 * Requires both config feature flag AND user permission.
 */
export function canCreateInvoices(config: AppConfig | null, user: UserProfile | null): boolean {
  if (!config || !user) return false
  if (!config.features.app_invoices_enabled) return false
  return hasPermission(user, 'invoices:create')
}

/**
 * Check if user can create quotes.
 * Requires both config feature flag AND user permission.
 */
export function canCreateQuotes(config: AppConfig | null, user: UserProfile | null): boolean {
  if (!config || !user) return false
  if (!config.features.app_quotes_enabled) return false
  return hasPermission(user, 'quotes:create')
}
