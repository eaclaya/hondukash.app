import { useState, useEffect } from 'react'
import { database } from '@/db'
import { Q } from '@nozbe/watermelondb'
import { useAuthStore } from '@/stores/auth'
import type Product from '@/db/models/Product'
import type ProductStore from '@/db/models/ProductStore'

/**
 * Hook to observe products from WatermelonDB with store-specific data.
 */
export function useProducts() {
  const [products, setProducts] = useState<Product[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const sub = database
      .get<Product>('products')
      .query(Q.where('is_active', true))
      .observe()
      .subscribe((records) => {
        setProducts(records)
        setIsLoading(false)
      })

    return () => sub.unsubscribe()
  }, [])

  return { products, isLoading }
}

/**
 * Hook to get store-specific product info (price, stock).
 */
export function useProductStore(productId: string) {
  const { store } = useAuthStore()
  const [productStore, setProductStore] = useState<ProductStore | null>(null)

  useEffect(() => {
    if (!store?.id || !productId) return

    const sub = database
      .get<ProductStore>('product_stores')
      .query(
        Q.and(
          Q.where('product_id', productId),
          Q.where('store_id', store.id)
        )
      )
      .observe()
      .subscribe((records) => {
        setProductStore(records[0] ?? null)
      })

    return () => sub.unsubscribe()
  }, [productId, store?.id])

  return productStore
}
