import { useState, useEffect } from 'react'
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import { database } from '@/db'
import { Q } from '@nozbe/watermelondb'
import { formatCurrency } from '@/shared/utils'
import { useAuthStore } from '@/stores/auth'
import { useTranslation } from '@/i18n'
import type Product from '@/db/models/Product'
import type ProductStore from '@/db/models/ProductStore'
import type Category from '@/db/models/Category'
import type TaxRate from '@/db/models/TaxRate'

export default function ProductDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { store: currentStore } = useAuthStore()
  const { t } = useTranslation()
  const [product, setProduct] = useState<Product | null>(null)
  const [productStore, setProductStore] = useState<ProductStore | null>(null)
  const [category, setCategory] = useState<Category | null>(null)
  const [taxRate, setTaxRate] = useState<TaxRate | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    if (!id) return

    let isMounted = true

    async function loadProduct() {
      try {
        const prod = await database.get<Product>('products').find(id)
        if (!isMounted) return
        setProduct(prod)

        // Load store-specific data
        if (currentStore?.id) {
          const storeRecords = await database
            .get<ProductStore>('product_stores')
            .query(
              Q.and(
                Q.where('product_id', prod.id),
                Q.where('store_id', currentStore.id)
              )
            )
            .fetch()
          if (!isMounted) return
          if (storeRecords.length > 0) {
            setProductStore(storeRecords[0])
          }
        }

        // Load category
        if (prod.categoryId) {
          try {
            const cat = await database
              .get<Category>('categories')
              .find(prod.categoryId)
            if (!isMounted) return
            setCategory(cat)
          } catch {
            // Category may not exist locally
          }
        }

        // Load tax rate
        if (prod.taxRateId) {
          try {
            const tax = await database
              .get<TaxRate>('tax_rates')
              .find(prod.taxRateId)
            if (!isMounted) return
            setTaxRate(tax)
          } catch {
            // Tax rate may not exist locally
          }
        }
      } catch (error) {
        console.error('Failed to load product:', error)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    loadProduct()

    return () => {
      isMounted = false
    }
  }, [id, currentStore?.id])

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <Stack.Screen options={{ title: t('products.product') }} />
        <ActivityIndicator size="large" color="#1e40af" />
      </View>
    )
  }

  if (!product) {
    return (
      <View style={styles.loadingContainer}>
        <Stack.Screen options={{ title: t('products.product') }} />
        <Text style={styles.errorText}>{t('products.productNotFound')}</Text>
      </View>
    )
  }

  const storePrice = productStore?.price ?? product.basePrice
  const storeCost = productStore?.cost ?? product.baseCost

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: product.name }} />

      {/* Product Header */}
      <View style={styles.header}>
        <Text style={styles.productName}>{product.name}</Text>
        <View style={styles.badges}>
          {product.isService && (
            <View style={styles.serviceBadge}>
              <Text style={styles.serviceBadgeText}>{t('products.service')}</Text>
            </View>
          )}
          <View style={[styles.statusBadge, product.isActive ? styles.activeBadge : styles.inactiveBadge]}>
            <Text style={[styles.statusBadgeText, product.isActive ? styles.activeText : styles.inactiveText]}>
              {product.isActive ? t('status.active') : t('status.inactive')}
            </Text>
          </View>
        </View>
      </View>

      {/* Identifiers */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('products.identifiers')}</Text>
        <View style={styles.infoCard}>
          {product.sku && (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('products.sku')}</Text>
              <Text style={styles.infoValue}>{product.sku}</Text>
            </View>
          )}
          {product.barcode && (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('products.barcode')}</Text>
              <Text style={styles.infoValue}>{product.barcode}</Text>
            </View>
          )}
          {!product.sku && !product.barcode && (
            <Text style={styles.noDataText}>{t('products.noIdentifiers')}</Text>
          )}
        </View>
      </View>

      {/* Description */}
      {product.description && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('products.description')}</Text>
          <View style={styles.infoCard}>
            <Text style={styles.description}>{product.description}</Text>
          </View>
        </View>
      )}

      {/* Pricing */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('products.pricing')}</Text>
        <View style={styles.infoCard}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('products.basePrice')}</Text>
            <Text style={styles.priceValue}>
              {formatCurrency(product.basePrice)}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('products.baseCost')}</Text>
            <Text style={styles.infoValue}>
              {formatCurrency(product.baseCost)}
            </Text>
          </View>
        </View>
      </View>

      {/* Store-Specific Info */}
      {productStore && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('products.storeInfo')}</Text>
          <View style={styles.infoCard}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('products.storePrice')}</Text>
              <Text style={styles.priceValue}>
                {formatCurrency(storePrice)}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('products.storeCost')}</Text>
              <Text style={styles.infoValue}>
                {formatCurrency(storeCost)}
              </Text>
            </View>
            {!product.isService && (
              <>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>{t('products.stock')}</Text>
                  <Text
                    style={[
                      styles.infoValue,
                      productStore.quantity <= 0 && styles.outOfStock,
                    ]}
                  >
                    {t('products.units', { count: productStore.quantity })}
                  </Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>{t('products.reserved')}</Text>
                  <Text style={styles.infoValue}>
                    {t('products.units', { count: productStore.reservedQuantity })}
                  </Text>
                </View>
                {productStore.location && (
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>{t('products.location')}</Text>
                    <Text style={styles.infoValue}>
                      {productStore.location}
                    </Text>
                  </View>
                )}
              </>
            )}
          </View>
        </View>
      )}

      {/* Classification */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('products.classification')}</Text>
        <View style={styles.infoCard}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('products.category')}</Text>
            <Text style={styles.infoValue}>
              {category ? category.name : t('products.uncategorized')}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('products.taxRate')}</Text>
            <Text style={styles.infoValue}>
              {taxRate ? `${taxRate.name} (${taxRate.taxRate}%)` : t('products.none')}
            </Text>
          </View>
        </View>
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
  },
  errorText: {
    fontSize: 16,
    color: '#64748b',
    marginTop: 16,
  },
  header: {
    marginBottom: 24,
  },
  productName: {
    fontSize: 26,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 8,
  },
  badges: {
    flexDirection: 'row',
    gap: 8,
  },
  serviceBadge: {
    backgroundColor: '#ede9fe',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  serviceBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#7c3aed',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  activeBadge: {
    backgroundColor: '#dcfce7',
  },
  inactiveBadge: {
    backgroundColor: '#fef2f2',
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  activeText: {
    color: '#16a34a',
  },
  inactiveText: {
    color: '#dc2626',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  infoCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  infoLabel: {
    fontSize: 14,
    color: '#64748b',
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '500',
    color: '#0f172a',
  },
  priceValue: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1e40af',
  },
  outOfStock: {
    color: '#dc2626',
  },
  description: {
    fontSize: 14,
    color: '#334155',
    lineHeight: 22,
  },
  noDataText: {
    fontSize: 14,
    color: '#94a3b8',
    fontStyle: 'italic',
    paddingVertical: 4,
  },
})
