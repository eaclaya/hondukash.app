/**
 * Format currency amount with HNL symbol
 */
export function formatCurrency(amount: number, currency = 'HNL'): string {
  return new Intl.NumberFormat('es-HN', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

/**
 * Format date string for display
 */
export function formatDate(dateString: string): string {
  const date = new Date(dateString)
  return date.toLocaleDateString('es-HN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

/**
 * Format a date as ISO date string (YYYY-MM-DD)
 */
export function toISODate(date: Date = new Date()): string {
  return date.toISOString().split('T')[0]
}

/**
 * Get relative time string using translation function
 */
export function timeAgo(
  timestamp: number,
  t: (key: string & {}, params?: Record<string, string | number>) => string
): string {
  const seconds = Math.floor((Date.now() / 1000) - timestamp)

  if (seconds < 60) return t('time.justNow')
  if (seconds < 3600) return t('time.minutesAgo', { count: Math.floor(seconds / 60) })
  if (seconds < 86400) return t('time.hoursAgo', { count: Math.floor(seconds / 3600) })
  return t('time.daysAgo', { count: Math.floor(seconds / 86400) })
}

// Re-export calculation engine
export {
  calculateTaxAmount,
  calculateLineTotal,
  calculateSummary,
  calculateDiscountAmount,
  getEffectiveDiscountAmount,
  isDiscountDisabled,
  resolveProductPrice,
} from './calculations'

// Re-export permissions
export { hasPermission, hasAllPermissions, hasAnyPermission, canCreateInvoices, canCreateQuotes } from './permissions'

// Re-export search
export { matchesKeywords } from './search'
