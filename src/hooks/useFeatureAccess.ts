import { useConfigStore } from '@/stores/config'
import { useAuthStore } from '@/stores/auth'
import { canCreateInvoices, canCreateQuotes } from '@/shared/utils/permissions'

/**
 * Returns whether the current user can create invoices and/or quotes,
 * based on the app config feature flags and user role.
 */
export function useFeatureAccess() {
  const config = useConfigStore((s) => s.config)
  const userRole = useAuthStore((s) => s.user?.role ?? '')

  if (!config) {
    // Config not loaded yet — allow nothing
    return { canInvoice: false, canQuote: false }
  }

  return {
    canInvoice: canCreateInvoices(config, userRole),
    canQuote: canCreateQuotes(config, userRole),
  }
}
