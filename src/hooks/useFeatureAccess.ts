import { useAuthStore } from '@/stores/auth'
import { hasPermission } from '@/shared/utils/permissions'

/**
 * Returns granular permission checks for the current user.
 * Selling from the app is the user's permissions alone (`invoices:create`, `quotes:create`): the
 * server removed the `app_invoices_enabled` / `app_quotes_enabled` switches (checkout contract,
 * decision 5).
 *
 * For local (unsynced) records, components should allow edit/delete
 * regardless of permissions — that override is handled at the component level.
 */
export function useFeatureAccess() {
  const user = useAuthStore((s) => s.user)

  const has = (perm: string) => hasPermission(user, perm)

  return {
    // Invoice permissions
    canViewInvoices: has('invoices:view'),
    canCreateInvoice: has('invoices:create'),
    canUpdateInvoice: has('invoices:update'),
    canDeleteInvoice: has('invoices:delete'),
    canApplyDiscount: has('invoices:apply_discount'),
    canApplyDeepDiscount: has('invoices:apply_deep_discount'),
    canSellBelowCost: has('invoices:sell_below_cost'),
    canSetPaymentType: has('invoices:set_payment_type'),
    canSetCreditDays: has('invoices:set_credit_days'),
    canAddPayment: has('invoices:add_payment'),
    canChangeSalesman: has('invoices:change_salesman'),
    canEditInvoicePrice: has('invoices:edit_price'),
    canEditQuotePrice: has('quotes:edit_price'),

    // Quote permissions
    canViewQuotes: has('quotes:view'),
    canCreateQuote: has('quotes:create'),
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
    canInvoice: has('invoices:create'),
    canQuote: has('quotes:create'),
  }
}
