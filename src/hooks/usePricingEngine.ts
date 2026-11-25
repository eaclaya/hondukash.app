import { useEffect, useMemo, useState } from 'react'
import { Q } from '@nozbe/watermelondb'
import { database } from '@/db'
import type Category from '@/db/models/Category'
import type Client from '@/db/models/Client'
import type PriceList from '@/db/models/PriceList'
import type PriceListProduct from '@/db/models/PriceListProduct'
import type Product from '@/db/models/Product'
import type ProductStore from '@/db/models/ProductStore'
import type TaxRate from '@/db/models/TaxRate'
import { useAuthStore } from '@/stores/auth'
import { useConfigStore } from '@/stores/config'
import { useInvoiceDraftStore, type CartPricer } from '@/stores/invoice-draft'
import { buildCalculator, type CatalogueRows } from '@/shared/pricing/catalogue'
import { useFeatureAccess } from './useFeatureAccess'

function useRows<T>(table: string, ...clauses: Q.Clause[]): T[] {
  const [rows, setRows] = useState<T[]>([])
  const key = JSON.stringify(clauses)
  useEffect(() => {
    const sub = database.get(table).query(...clauses).observe().subscribe((r) => setRows(r as T[]))
    return () => sub.unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, key])
  return rows
}

/**
 * Keeps the invoice draft priced by the offline pricing engine while the sale screen is open:
 * builds the engine from the synced catalogue and the tenant's settings, hands it to the draft,
 * and re-prices the cart whenever the catalogue, the rules or the user's permissions change.
 */
export function usePricingEngine(): void {
  const storeId = useAuthStore((s) => s.store?.id ?? null)
  const config = useConfigStore((s) => s.config)
  const { canApplyDeepDiscount, canSellBelowCost } = useFeatureAccess()
  const setPricer = useInvoiceDraftStore((s) => s.setPricer)

  const products = useRows<Product>('products', Q.where('is_active', true))
  const productStores = useRows<ProductStore>('product_stores', Q.where('store_id', storeId ?? ''))
  const priceLists = useRows<PriceList>('price_lists')
  const priceListProducts = useRows<PriceListProduct>('price_list_products')
  const taxRates = useRows<TaxRate>('tax_rates')
  const categories = useRows<Category>('categories')
  const clients = useRows<Client>('clients')

  const pricer = useMemo<CartPricer | null>(() => {
    if (!config) return null
    const rows: CatalogueRows = { products, productStores, priceLists, priceListProducts, taxRates, categories, clients }
    const calculator = buildCalculator(rows, config.pricing?.pricing_rules ?? [], {
      // The server's default is tax-inclusive; an older config without the key meant that too.
      tax_inclusive_pricing: config.accounting?.tax_inclusive_pricing ?? true,
      discount_enabled: config.invoices?.discount_enabled ?? false,
      discount_applies_to: config.invoices?.discount_applies_to ?? 'listing_price',
      current_store_id: storeId,
      can_deep_discount: canApplyDeepDiscount,
      can_sell_below_cost: canSellBelowCost,
    })
    return (cart) => calculator.preview(cart)
  }, [config, storeId, canApplyDeepDiscount, canSellBelowCost, products, productStores, priceLists, priceListProducts, taxRates, categories, clients])

  const taxInclusive = config?.accounting?.tax_inclusive_pricing ?? true
  useEffect(() => {
    setPricer(pricer, { taxInclusive })
  }, [pricer, setPricer, taxInclusive])

  useEffect(() => () => setPricer(null), [setPricer])
}
