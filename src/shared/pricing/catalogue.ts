/**
 * The device's synced rows, in the shape the pricing engine (a copy of the desktop's) reads.
 *
 * The engine is the server's `TenantInvoiceService::preview()` ported line for line and checked
 * against it by `parity_scenarios.test.ts`. Everything a price depends on goes through here, so a
 * wrong figure on a pushed sale is either a mapping fault in this file or a missing synced field.
 */
import type Category from '@/db/models/Category'
import type Client from '@/db/models/Client'
import type PriceList from '@/db/models/PriceList'
import type PriceListProduct from '@/db/models/PriceListProduct'
import type Product from '@/db/models/Product'
import type ProductStore from '@/db/models/ProductStore'
import type TaxRate from '@/db/models/TaxRate'
import type { PricingRuleConfig } from '@/shared/types'
import {
  OfflinePricingCalculator,
  type CachedClient,
  type CachedPriceList,
  type CachedPricingRule,
  type CachedProduct,
  type CachedTaxRate,
  type LocalAccountingSettings,
} from './pricing_calculator'

export interface CatalogueRows {
  products: Product[]
  productStores: ProductStore[]
  priceLists: PriceList[]
  priceListProducts: PriceListProduct[]
  taxRates: TaxRate[]
  categories: Category[]
  clients: Client[]
}

/** `fixed` is how older payloads spelled `fixed_amount`; the engine only knows the latter. */
export function taxCalculationType(value: string | null | undefined): 'percentage' | 'fixed_amount' {
  return value === 'fixed' || value === 'fixed_amount' ? 'fixed_amount' : 'percentage'
}

export function toCachedProducts(rows: CatalogueRows): Map<string, CachedProduct> {
  const categories = new Map(rows.categories.map((c) => [c.id, c.name]))
  const storesByProduct = new Map<string, Array<{ id: string; price: number | null; cost: number | null }>>()
  for (const ps of rows.productStores) {
    const list = storesByProduct.get(ps.productId) ?? []
    list.push({ id: ps.storeId, price: ps.price ?? null, cost: ps.cost ?? null })
    storesByProduct.set(ps.productId, list)
  }

  return new Map(
    rows.products.map((p) => {
      const categoryName = p.categoryId ? categories.get(p.categoryId) : undefined
      return [p.id, {
        id: p.id,
        sku: p.sku ?? '',
        name: p.name,
        base_price: Number(p.basePrice ?? 0),
        base_cost: Number(p.baseCost ?? 0),
        tax_rate_id: p.taxRateId ?? null,
        category: p.categoryId && categoryName ? { id: p.categoryId, name: categoryName } : null,
        tags: p.tags,
        attributes: null,
        stores: storesByProduct.get(p.id) ?? [],
      }]
    })
  )
}

export function toCachedClients(clients: Client[]): Map<string, CachedClient> {
  return new Map(
    clients.map((c) => [c.id, {
      id: c.id,
      name: c.name,
      type: c.type ?? null,
      tags: c.tags,
      price_list_id: c.priceListId ?? null,
    }])
  )
}

export function toCachedPriceLists(priceLists: PriceList[], rows: PriceListProduct[]): Map<string, CachedPriceList> {
  const overrides = new Map<string, CachedPriceList['overrides']>()
  for (const row of rows) {
    const list = overrides.get(row.priceListId) ?? []
    list.push({ product_id: row.productId, store_id: row.storeId || null, price: Number(row.price) })
    overrides.set(row.priceListId, list)
  }
  return new Map(
    priceLists.map((pl) => [pl.id, {
      id: pl.id,
      name: pl.name,
      is_active: pl.isActive,
      is_default: pl.isDefault,
      overrides: overrides.get(pl.id) ?? [],
    }])
  )
}

export function toCachedTaxRates(taxRates: TaxRate[]): Map<string, CachedTaxRate> {
  return new Map(
    taxRates.map((t) => [t.id, {
      id: t.id,
      name: t.name,
      calculation_type: taxCalculationType(t.calculationType),
      tax_rate: Number(t.taxRate ?? 0),
      compound: Boolean(t.compound),
      is_default: t.isDefault,
      rules: (t.rules as CachedTaxRate['rules']) ?? null,
    }])
  )
}

/** `GET /config` sends only the rules valid now, without `is_active`. */
export function toCachedRules(rules: PricingRuleConfig[]): CachedPricingRule[] {
  return rules.map((r) => ({
    id: r.id,
    name: r.name,
    rule_type: r.rule_type,
    value: Number(r.value),
    conditions: (r.conditions as CachedPricingRule['conditions']) ?? null,
    priority: Number(r.priority ?? 0),
    is_stackable: Boolean(r.is_stackable),
    valid_from: r.valid_from ?? null,
    valid_to: r.valid_to ?? null,
    is_active: true,
  }))
}

export function buildCalculator(
  rows: CatalogueRows,
  rules: PricingRuleConfig[],
  settings: LocalAccountingSettings,
): OfflinePricingCalculator {
  return new OfflinePricingCalculator(
    toCachedProducts(rows),
    toCachedClients(rows.clients),
    toCachedPriceLists(rows.priceLists, rows.priceListProducts),
    toCachedRules(rules),
    toCachedTaxRates(rows.taxRates),
    settings,
  )
}
