/**
 * Calculation engine — mirrors the server-side formulas exactly.
 * All monetary values use 4 decimal places during intermediate calculation,
 * rounded to 2dp on final output.
 */

/**
 * Calculate tax amount for a line item.
 * For percentage: tax = (quantity * unitPrice - discountAmount) * (taxRateValue / 100)
 * For fixed: tax = taxRateValue * quantity
 */
export function calculateTaxAmount(
  quantity: number,
  unitPrice: number,
  discountAmount: number,
  taxRateValue: number,
  taxRateType: 'percentage' | 'fixed'
): number {
  if (taxRateType === 'fixed') {
    return Math.round(taxRateValue * quantity * 10000) / 10000
  }
  const taxableAmount = quantity * unitPrice - discountAmount
  return Math.round(taxableAmount * (taxRateValue / 100) * 10000) / 10000
}

/**
 * Calculate line total: (quantity * unitPrice) - discountAmount + taxAmount
 */
export function calculateLineTotal(
  quantity: number,
  unitPrice: number,
  discountAmount: number,
  taxAmount: number
): number {
  const subtotal = quantity * unitPrice - discountAmount
  return Math.round((subtotal + taxAmount) * 100) / 100
}

/**
 * Aggregate invoice/quote totals from line items.
 */
export function calculateSummary(
  items: Array<{
    quantity: number
    unitPrice: number
    discountAmount: number
    taxAmount: number
    total: number
  }>
): { subtotal: number; taxAmount: number; discountAmount: number; total: number } {
  let subtotal = 0
  let taxAmount = 0
  let discountAmount = 0
  let total = 0

  for (const item of items) {
    subtotal += item.quantity * item.unitPrice - item.discountAmount
    taxAmount += item.taxAmount
    discountAmount += item.discountAmount
    total += item.total
  }

  return {
    subtotal: Math.round(subtotal * 100) / 100,
    taxAmount: Math.round(taxAmount * 100) / 100,
    discountAmount: Math.round(discountAmount * 100) / 100,
    total: Math.round(total * 100) / 100,
  }
}

/**
 * Calculate discount amount from discount settings.
 * percentage: (quantity * unitPrice) * (discountValue / 100)
 * fixed: discountValue (flat amount)
 */
export function calculateDiscountAmount(
  quantity: number,
  unitPrice: number,
  discountType: 'percentage' | 'fixed' | null,
  discountValue: number
): number {
  if (!discountType || discountValue <= 0) return 0

  if (discountType === 'percentage') {
    const lineSubtotal = quantity * unitPrice
    return Math.round(lineSubtotal * (discountValue / 100) * 10000) / 10000
  }

  // fixed
  return Math.round(discountValue * 10000) / 10000
}

/**
 * Check if discount should be disabled for an item based on price list interaction.
 * If discount applies_to is 'no_price_list' and item has a price list price, disable.
 */
export function isDiscountDisabled(
  hasPriceListPrice: boolean,
  discountAppliesTo: 'all' | 'no_price_list' | 'none'
): boolean {
  if (discountAppliesTo === 'none') return true
  if (discountAppliesTo === 'no_price_list' && hasPriceListPrice) return true
  return false
}

/**
 * Resolve the effective product price using a 4-level waterfall:
 * 1. Price list product price (client's price list + store)
 * 2. Product store price (store-specific price)
 * 3. Product base price (catalog price)
 * 4. Zero (fallback)
 */
export function resolveProductPrice(
  product: { base_price: number },
  productStore: { price: number | null } | null,
  priceListProduct: { price: number } | null
): { price: number; fromPriceList: boolean } {
  // Level 1: Price list product price
  if (priceListProduct && priceListProduct.price > 0) {
    return { price: priceListProduct.price, fromPriceList: true }
  }

  // Level 2: Product store price
  if (productStore && productStore.price !== null && productStore.price > 0) {
    return { price: productStore.price, fromPriceList: false }
  }

  // Level 3: Product base price
  if (product.base_price > 0) {
    return { price: product.base_price, fromPriceList: false }
  }

  // Level 4: Fallback
  return { price: 0, fromPriceList: false }
}
