/**
 * Calculation engine — mirrors the server-side formulas exactly.
 * Prices and discounts keep 4 decimal places (decision 6 of the web's checkout contract); a line's
 * subtotal, tax and total settle to whole cents, and document totals are sums of settled lines.
 */

import type { PricingRuleConfig, PricingConditionGroup, PricingCondition } from '@/shared/types'

// ── Rounding helpers ──────────────────────────────────────

function round4(n: number): number {
  return Math.round(n * 10000) / 10000
}

/**
 * Whole cents, half away from zero, on the decimal the arithmetic meant: float noise is stripped
 * first, since 91.30 × 1.15 is 104.99499999999999 in binary and must still settle to 105.00.
 */
export function cents(n: number): number {
  if (!Number.isFinite(n)) return 0
  const scaled = Number((Math.abs(n) * 100).toFixed(6))
  const rounded = Math.floor(scaled) + (scaled - Math.floor(scaled) >= 0.5 ? 1 : 0)
  return (n < 0 ? -1 : 1) * (rounded / 100)
}

/**
 * Four decimals, half away from zero, on the decimal the double reads as — what PHP's
 * `round($x, 4)` behind `Money::precise` does. Scaling by 10000 first is not the same operation:
 * a value a whisker under the tie can land on it once multiplied. Copied from the desktop's money.ts.
 */
export function precise(value: number): number {
  if (!Number.isFinite(value)) return 0
  const magnitude = Math.abs(value)
  if (magnitude < 0.00005) return 0
  if (magnitude >= 1e15) return value
  const digits = magnitude.toString()
  const point = digits.indexOf('.')
  if (point < 0) return value
  const fraction = digits.slice(point + 1)
  if (fraction.length <= 4) return value
  const kept = BigInt(digits.slice(0, point) + fraction.slice(0, 4))
  const rounded = fraction.charCodeAt(4) - 48 >= 5 ? kept + 1n : kept
  return ((value < 0 ? -1 : 1) * Number(rounded)) / 10000
}

/** The discount keeps its four decimals: settling it to cents first moves the net it comes off. */
function settledSubtotal(quantity: number, unitPrice: number, discountAmount: number): number {
  return cents(Math.max(quantity * unitPrice - precise(discountAmount), 0))
}

// ── Tax & line calculations ───────────────────────────────

/**
 * Calculate tax amount for a line item.
 * For percentage: tax on the settled subtotal; under tax-inclusive pricing the gross line settles first.
 * For fixed: tax = taxRateValue * max(quantity, 1)
 */
export function calculateTaxAmount(
  quantity: number,
  unitPrice: number,
  discountAmount: number,
  taxRateValue: number,
  taxRateType: 'percentage' | 'fixed',
  taxInclusive: boolean = false
): number {
  if (taxRateType === 'fixed') {
    return cents(Math.max(taxRateValue * Math.max(quantity, 1), 0))
  }
  const net = Math.max(quantity * unitPrice - precise(discountAmount), 0)
  const subtotal = cents(net)
  if (taxInclusive) {
    return Math.max(cents(cents(net * (1 + taxRateValue / 100)) - subtotal), 0)
  }
  return cents(subtotal * (taxRateValue / 100))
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
  return cents(settledSubtotal(quantity, unitPrice, discountAmount) + cents(taxAmount))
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
    subtotal += settledSubtotal(item.quantity, item.unitPrice, item.discountAmount)
    taxAmount += cents(item.taxAmount)
    discountAmount += precise(item.discountAmount)
  }

  subtotal = cents(subtotal)
  taxAmount = cents(taxAmount)
  total = cents(subtotal + taxAmount)

  return {
    subtotal,
    taxAmount,
    discountAmount: cents(discountAmount),
    total,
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
  discountValue: number,
  taxInclusive: boolean = false,
  taxRateValue: number = 0
): number {
  if (!discountType || discountValue <= 0) return 0

  if (discountType === 'percentage') {
    const lineSubtotal = quantity * unitPrice
    return precise(lineSubtotal * (discountValue / 100))
  }

  // fixed
  let fixedAmount = discountValue
  if (taxInclusive && taxRateValue > 0) {
    fixedAmount = fixedAmount / (1 + taxRateValue / 100)
  }
  return precise(fixedAmount)
}

/**
 * Check if discount pushes effective unit price below product's base cost.
 * If user lacks deep discount permissions, cap the discount at (unitPrice - costPrice) * quantity.
 * Returns the capped discount amount and a flag indicating if it was capped (belowCost).
 */
export function getEffectiveDiscountAmount(
  quantity: number,
  unitPrice: number,
  discountAmt: number,
  costPrice: number | null,
  canDeepDiscount: boolean
): { discountAmount: number; belowCost: boolean } {
  if (costPrice === null || costPrice <= 0 || canDeepDiscount || quantity <= 0) {
    return { discountAmount: discountAmt, belowCost: false }
  }

  const maxAllowedDiscount = Math.max((unitPrice - costPrice) * quantity, 0)
  if (discountAmt > maxAllowedDiscount + 0.001) {
    return { discountAmount: cents(maxAllowedDiscount), belowCost: true }
  }

  return { discountAmount: discountAmt, belowCost: false }
}

// ── Price List Resolution ─────────────────────────────────

export interface PriceListInfo {
  id: string
  discount_type: 'percentage' | 'fixed'
  default_discount: number
  is_default: boolean
}

export interface PriceListProductInfo {
  price_list_id: string
  product_id: string
  store_id: string | null
  price: number
}

/**
 * Apply a price list's default discount to a base price.
 * Returns null if the price list has no default discount configured.
 */
function applyDefaultDiscount(
  priceList: PriceListInfo,
  basePrice: number
): number | null {
  const discount = priceList.default_discount
  if (discount <= 0) return null

  if (priceList.discount_type === 'percentage') {
    return round4(basePrice * (1 - discount / 100))
  }
  // Fixed discount
  return round4(Math.max(basePrice - discount, 0))
}

/**
 * Resolve a product's price from a specific price list.
 * Uses a 3-step waterfall:
 *   1. Store-specific override (price_list_products with matching store_id)
 *   2. Global override (price_list_products with null/empty store_id)
 *   3. Default discount applied to base_price
 */
export function resolvePriceListPrice(
  priceListId: string,
  productId: string,
  basePrice: number,
  storeId: string,
  priceLists: PriceListInfo[],
  priceListProducts: PriceListProductInfo[]
): number | null {
  const priceList = priceLists.find((pl) => pl.id === priceListId)
  if (!priceList) return null

  // Step 1: Store-specific override
  const storeOverride = priceListProducts.find(
    (plp) =>
      plp.price_list_id === priceListId &&
      plp.product_id === productId &&
      plp.store_id === storeId
  )
  if (storeOverride) return storeOverride.price

  // Step 2: Global override (store_id is null or empty)
  const globalOverride = priceListProducts.find(
    (plp) =>
      plp.price_list_id === priceListId &&
      plp.product_id === productId &&
      (!plp.store_id || plp.store_id === '')
  )
  if (globalOverride) return globalOverride.price

  // Step 3: Apply default discount to base_price
  return applyDefaultDiscount(priceList, basePrice)
}

// ── Layer Price Resolution ────────────────────────────────

export interface ResolvedPrice {
  unitPrice: number
  priceListPrice: number | null
  hasListPrice: boolean
  sourcePriceListId: string | null
}

export interface PricingLayerConfig {
  invoice_layer_enabled: boolean
  line_item_layer_enabled: boolean
}

/**
 * Resolve the effective unit price using the priority cascade:
 *
 *   Layer 3: Line Item Price List (per-item override)
 *   Layer 2: Invoice Price List (invoice-level override)
 *   Layer 1: Client Price List (from client.price_list_id)
 *   Default: Default Price List (is_default = true)
 *   Store:   Store Price (product_store.price)
 *   Base:    Product Base Price (product.base_price)
 *
 * "Detalle" behavior: when invoicePriceListId is explicitly null (cleared),
 * Layer 1 (client PL) is also skipped. We distinguish "not set" from "cleared"
 * via the `invoicePriceListCleared` flag.
 */
export function resolvePrice(
  basePrice: number,
  productId: string,
  storeId: string,
  storePrice: number | null,
  invoicePriceListId: string | null,
  itemPriceListId: string | null,
  clientPriceListId: string | null,
  layerConfig: PricingLayerConfig,
  priceLists: PriceListInfo[],
  priceListProducts: PriceListProductInfo[],
  invoicePriceListCleared?: boolean
): ResolvedPrice {
  const resolved: ResolvedPrice = {
    unitPrice: basePrice,
    priceListPrice: null,
    hasListPrice: false,
    sourcePriceListId: null,
  }

  // --- Layer 3: Line Item Price List ---
  if (layerConfig.line_item_layer_enabled && itemPriceListId) {
    const price = resolvePriceListPrice(
      itemPriceListId, productId, basePrice, storeId, priceLists, priceListProducts
    )
    if (price !== null) {
      return { unitPrice: price, priceListPrice: price, hasListPrice: true, sourcePriceListId: itemPriceListId }
    }
  }

  // --- Layer 2: Invoice Price List ---
  if (layerConfig.invoice_layer_enabled && invoicePriceListId) {
    const price = resolvePriceListPrice(
      invoicePriceListId, productId, basePrice, storeId, priceLists, priceListProducts
    )
    if (price !== null) {
      return { unitPrice: price, priceListPrice: price, hasListPrice: true, sourcePriceListId: invoicePriceListId }
    }
  }

  // --- Layer 1: Client Price List ---
  // Skip if "Detalle" behavior: invoice price list was explicitly cleared
  if (clientPriceListId && !invoicePriceListCleared) {
    const price = resolvePriceListPrice(
      clientPriceListId, productId, basePrice, storeId, priceLists, priceListProducts
    )
    if (price !== null) {
      return { unitPrice: price, priceListPrice: price, hasListPrice: true, sourcePriceListId: clientPriceListId }
    }
  }

  // --- Default Price List ---
  const defaultPL = priceLists.find((pl) => pl.is_default)
  if (defaultPL) {
    const price = resolvePriceListPrice(
      defaultPL.id, productId, basePrice, storeId, priceLists, priceListProducts
    )
    if (price !== null) {
      return { unitPrice: price, priceListPrice: price, hasListPrice: true, sourcePriceListId: defaultPL.id }
    }
  }

  // --- Store Price ---
  if (storePrice !== null && storePrice > 0) {
    resolved.unitPrice = storePrice
  }

  // --- Fallback: base_price (already set) ---
  return resolved
}

// ── Legacy resolveProductPrice (backward compat) ──────────

/**
 * @deprecated Use resolvePrice() for full layer support.
 * Simple 4-level waterfall for contexts that don't need the full layer system.
 */
export function resolveProductPrice(
  product: { base_price: number },
  productStore: { price: number | null } | null,
  priceListProduct: { price: number } | null
): { price: number; fromPriceList: boolean } {
  if (priceListProduct && priceListProduct.price > 0) {
    return { price: priceListProduct.price, fromPriceList: true }
  }
  if (productStore && productStore.price !== null && productStore.price > 0) {
    return { price: productStore.price, fromPriceList: false }
  }
  if (product.base_price > 0) {
    return { price: product.base_price, fromPriceList: false }
  }
  return { price: 0, fromPriceList: false }
}

// ── Pricing Rules Engine ──────────────────────────────────

export interface AppliedRule {
  ruleId: string
  ruleName: string
  ruleType: string
  value: number
  discountAmount: number
  discountPercentage: number
}

function isRuleValidNow(rule: PricingRuleConfig): boolean {
  const now = new Date()
  if (rule.valid_from && new Date(rule.valid_from) > now) return false
  if (rule.valid_to && new Date(rule.valid_to) < now) return false
  return true
}

function applyRuleToPrice(rule: PricingRuleConfig, price: number): number {
  switch (rule.rule_type) {
    case 'discount_percent':
      return price * (1 - rule.value / 100)
    case 'discount_fixed':
      return Math.max(0, price - rule.value)
    case 'special_price':
      return Math.max(0, price * (1 - rule.value / 100))
    default:
      return price
  }
}

function getNestedValue(obj: Record<string, any>, path: string): any {
  return path.split('.').reduce((acc, key) => acc?.[key], obj)
}

function evaluateSingleCondition(
  condition: PricingCondition,
  context: Record<string, any>
): boolean {
  const contextValue = getNestedValue(context, condition.field)
  const { operator, value } = condition

  // Handle array context values (e.g., tags)
  if (Array.isArray(contextValue)) {
    const haystack = contextValue.map(String)

    if (operator === 'in' || operator === 'not_in') {
      const needles = Array.isArray(value) ? value.map(String) : [String(value)]
      const hasMatch = needles.some((n: string) => haystack.includes(n))
      return operator === 'in' ? hasMatch : !hasMatch
    }

    const needle = Array.isArray(value) ? String(value[0]) : String(value)
    const exists = haystack.includes(needle)

    switch (operator) {
      case 'equals': case '=': case 'contains': return exists
      case 'not_equals': case '!=': case 'not_contains': return !exists
      default: return false
    }
  }

  // Handle scalar context values
  switch (operator) {
    case 'equals': case '=': return contextValue == value
    case 'not_equals': case '!=': return contextValue != value
    case 'greater_than': case '>': return Number(contextValue) > Number(value)
    case 'greater_than_or_equal': case '>=': return Number(contextValue) >= Number(value)
    case 'less_than': case '<': return Number(contextValue) < Number(value)
    case 'less_than_or_equal': case '<=': return Number(contextValue) <= Number(value)
    case 'contains': return typeof contextValue === 'string' && contextValue.includes(String(value))
    case 'not_contains': return typeof contextValue === 'string' && !contextValue.includes(String(value))
    case 'in': return Array.isArray(value) && value.includes(contextValue)
    case 'not_in': return Array.isArray(value) && !value.includes(contextValue)
    default: return false
  }
}

function evaluateConditions(
  conditions: PricingConditionGroup | null,
  context: Record<string, any>
): boolean {
  if (!conditions || Object.keys(conditions).length === 0) return true

  // AND group
  if ('all' in conditions && Array.isArray((conditions as any).all)) {
    return ((conditions as any).all as any[]).every((cond: any) => {
      if ('field' in cond) return evaluateSingleCondition(cond as PricingCondition, context)
      return evaluateConditions(cond as PricingConditionGroup, context)
    })
  }

  // OR group
  if ('any' in conditions && Array.isArray((conditions as any).any)) {
    return ((conditions as any).any as any[]).some((cond: any) => {
      if ('field' in cond) return evaluateSingleCondition(cond as PricingCondition, context)
      return evaluateConditions(cond as PricingConditionGroup, context)
    })
  }

  // Single condition at top level
  if ('field' in conditions) {
    return evaluateSingleCondition(conditions as PricingCondition, context)
  }

  return true
}

export interface RuleContext {
  productId: string
  productSku: string | null
  productCategoryId: string | null
  productTags: string[]
  clientId: string | null
  clientName: string | null
  clientType: string | null
  clientTags: string[]
  quantity: number
  invoiceTags: string[]
}

/**
 * Apply pricing rules to a resolved price.
 * Rules are evaluated in priority DESC order (highest first).
 */
export function applyPricingRules(
  unitPrice: number,
  ruleContext: RuleContext,
  rules: PricingRuleConfig[]
): { finalPrice: number; appliedRules: AppliedRule[]; totalRuleDiscount: number } {
  let currentPrice = unitPrice
  const appliedRules: AppliedRule[] = []
  let totalRuleDiscount = 0

  // Sort by priority DESC (highest first)
  const sortedRules = [...rules].sort((a, b) => b.priority - a.priority)

  const context: Record<string, any> = {
    'client.id': ruleContext.clientId,
    'client.name': ruleContext.clientName,
    'client.type': ruleContext.clientType,
    'client.tags': ruleContext.clientTags,
    'product.id': ruleContext.productId,
    'product.sku': ruleContext.productSku,
    'product.category': ruleContext.productCategoryId,
    'product.tags': ruleContext.productTags,
    'quantity': ruleContext.quantity,
    'invoice.tags': ruleContext.invoiceTags,
  }

  for (const rule of sortedRules) {
    if (!isRuleValidNow(rule)) continue
    if (!evaluateConditions(rule.conditions, context)) continue

    const newPrice = applyRuleToPrice(rule, currentPrice)
    const discountAmount = currentPrice - newPrice

    if (discountAmount <= 0) continue

    appliedRules.push({
      ruleId: rule.id,
      ruleName: rule.name,
      ruleType: rule.rule_type,
      value: rule.value,
      discountAmount,
      discountPercentage: (discountAmount / unitPrice) * 100,
    })

    totalRuleDiscount += discountAmount
    currentPrice = newPrice

    if (!rule.is_stackable) break
  }

  return { finalPrice: currentPrice, appliedRules, totalRuleDiscount }
}

// ── Manual Discount ───────────────────────────────────────

/**
 * Check if manual discount can be applied based on config and price modification status.
 */
export function canApplyManualDiscount(
  discountEnabled: boolean,
  discountAppliesTo: 'listing_price' | 'base_price',
  priceWasModifiedByListOrRule: boolean
): boolean {
  if (!discountEnabled) return false
  if (discountAppliesTo === 'base_price') {
    return !priceWasModifiedByListOrRule
  }
  // listing_price: manual discounts always allowed
  return true
}

/**
 * @deprecated Use canApplyManualDiscount() instead.
 */
export function isDiscountDisabled(
  hasPriceListPrice: boolean,
  discountAppliesTo: 'all' | 'no_price_list' | 'none' | 'listing_price' | 'base_price'
): boolean {
  if (discountAppliesTo === 'none') return true
  if (discountAppliesTo === 'no_price_list' && hasPriceListPrice) return true
  if (discountAppliesTo === 'base_price' && hasPriceListPrice) return true
  return false
}
