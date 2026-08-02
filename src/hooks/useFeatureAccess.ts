import { useConfigStore } from '@/stores/config'
import { useAuthStore } from '@/stores/auth'
import { hasPermission } from '@/shared/utils/permissions'

/**
 * Returns granular permission checks for the current user.
 * Combines config feature flags (is the feature enabled?) with
 * user permissions from the login response (can this user do it?).
 *
 * For local (unsynced) records, components should allow edit/delete
 * regardless of permissions — that override is handled at the component level.
 */
export function useFeatureAccess() {
  const config = useConfigStore((s) => s.config)
  const user = useAuthStore((s) => s.user)

  const has = (perm: string) => hasPermission(user, perm)

  // Config-level feature flags (top-level gate)
  const invoicesEnabled = config?.features.app_invoices_enabled ?? false
  const quotesEnabled = config?.features.app_quotes_enabled ?? false

  return {
    // Invoice permissions (config + user permission)
    canViewInvoices: invoicesEnabled && has('invoices:view'),
    canCreateInvoice: invoicesEnabled && has('invoices:create'),
    canUpdateInvoice: has('invoices:update'),
    canDeleteInvoice: has('invoices:delete'),
    canApplyDiscount: has('invoices:apply_discount'),
    canApplyDeepDiscount: has('invoices:apply_deep_discount'),

    // Quote permissions (config + user permission)
    canViewQuotes: quotesEnabled && has('quotes:view'),
    canCreateQuote: quotesEnabled && has('quotes:create'),
    canUpdateQuote: has('quotes:update'),
    canDeleteQuote: has('quotes:delete'),
    canConvertQuoteToInvoice: has('quotes:convert_to_invoice'),

    // Client permissions (no config gate — always available)
    canViewClients: has('clients:view'),
    canCreateClient: has('clients:create'),
    canUpdateClient: has('clients:update'),
    canDeleteClient: has('clients:delete'),

    // Product permissions (view-only in app)
    canViewProducts: has('products:view'),

    // Dashboard
    canViewDashboard: has('dashboard:view'),
    canViewRevenue: has('dashboard:view_revenue'),

    // Backwards compat aliases
    canInvoice: invoicesEnabled && has('invoices:create'),
    canQuote: quotesEnabled && has('quotes:create'),
  }
}
