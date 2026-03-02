import type { UserProfile, AppConfig } from '@/shared/types'

/**
 * Check if a user has a specific permission.
 * Superadmin role bypasses all permission checks.
 */
export function hasPermission(user: UserProfile, permission: string): boolean {
  if (user.role === 'superadmin') return true
  return user.permissions.includes(permission)
}

/**
 * Check if a feature is enabled, with two-layer gating:
 * 1. Config feature flag must be enabled
 * 2. User role must have access (superadmin always passes)
 */
export function isFeatureEnabled(
  config: AppConfig,
  feature: keyof AppConfig['features'],
  userRole: string
): boolean {
  if (userRole === 'superadmin') return true
  return Boolean(config.features[feature])
}
