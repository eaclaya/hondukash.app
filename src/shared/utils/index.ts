import { v4 as uuidv4 } from 'uuid'

/**
 * Generate a short draft number for invoices: BORRADOR-{uuid8}
 */
export function generateDraftNumber(): string {
  return `BORRADOR-${uuidv4().substring(0, 8).toUpperCase()}`
}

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
 * Calculate tax amount given subtotal and tax rate percentage
 */
export function calculateTax(subtotal: number, taxRate: number): number {
  return Math.round(subtotal * (taxRate / 100) * 100) / 100
}

/**
 * Calculate line total: quantity * unitPrice - discount + tax
 */
export function calculateLineTotal(
  quantity: number,
  unitPrice: number,
  discount: number,
  taxAmount: number
): number {
  const subtotal = Math.max(quantity * unitPrice - discount, 0)
  return Math.round((subtotal + taxAmount) * 100) / 100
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
