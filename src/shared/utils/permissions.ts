import type { UserProfile, AppConfig } from '@/shared/types';

/**
 * Check if a user has a specific permission.
 * Superadmin role bypasses all permission checks.
 */
export function hasPermission(user: UserProfile, permission: string): boolean {
  if (user.role === 'Superadmin') return true;
  return user.permissions.includes(permission);
}

/**
 * Check if a feature is enabled, with two-layer gating:
 * 1. Config feature flag must be enabled
 * 2. User role must be in the allowed roles list (Superadmin always passes)
 */
export function isFeatureEnabled(config: AppConfig, feature: keyof AppConfig['features'], userRole: string): boolean {
  if (userRole === 'Superadmin') return true;
  return Boolean(config.features[feature]);
}

/**
 * Check if user can create invoices based on config + role.
 */
export function canCreateInvoices(config: AppConfig, userRole: string): boolean {
  if (userRole === 'Superadmin') return true;
  if (!config.features.app_invoices_enabled) return false;
  const roles = config.features.app_invoices_roles;
  return roles.length === 0 || roles.includes(userRole);
}

/**
 * Check if user can create quotes based on config + role.
 */
export function canCreateQuotes(config: AppConfig, userRole: string): boolean {
  if (userRole === 'Superadmin') return true;
  if (!config.features.app_quotes_enabled) return false;
  const roles = config.features.app_quotes_roles;
  return roles.length === 0 || roles.includes(userRole);
}
