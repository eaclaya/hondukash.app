import { useState, useEffect, useMemo } from 'react'
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native'
import { Stack, useRouter } from 'expo-router'
import { database } from '@/db'
import { Q } from '@nozbe/watermelondb'
import { formatCurrency, matchesKeywords } from '@/shared/utils'
import { calculateTaxAmount } from '@/shared/utils/calculations'
import { useTranslation } from '@/i18n'
import { useTheme, type Colors } from '@/theme'
import type Product from '@/db/models/Product'
import type TaxRate from '@/db/models/TaxRate'

export default function ProductsScreen() {
  const router = useRouter()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const [products, setProducts] = useState<Product[]>([])
  const [categories, setCategories] = useState<any[]>([])
  const [taxRateMap, setTaxRateMap] = useState<Record<string, TaxRate>>({})
  const [search, setSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const productSub = database
      .get<Product>('products')
      .query(Q.where('is_active', true))
      .observe()
      .subscribe((records) => {
        setProducts(records)
        setIsLoading(false)
      })

    const categorySub = database
      .get('categories')
      .query()
      .observe()
      .subscribe(setCategories)

    const taxRateSub = database
      .get<TaxRate>('tax_rates')
      .query()
      .observe()
      .subscribe((rates) => {
        const map: Record<string, TaxRate> = {}
        for (const rate of rates) {
          map[rate.id] = rate
        }
        setTaxRateMap(map)
      })

    return () => {
      productSub.unsubscribe()
      categorySub.unsubscribe()
      taxRateSub.unsubscribe()
    }
  }, [])

  const filteredProducts = useMemo(() => {
    let filtered = products

    if (search.trim()) {
      filtered = filtered.filter((p) =>
        matchesKeywords(search, p.name, p.sku, p.barcode, p.description)
      )
    }

    if (selectedCategory) {
      filtered = filtered.filter((p) => p.categoryId === selectedCategory)
    }

    return filtered
  }, [products, search, selectedCategory])

  const getCategoryName = (categoryId: string | null) => {
    if (!categoryId) return null
    const cat = categories.find((c) => c.id === categoryId)
    return cat ? cat.name : null
  }

  const getSalePrice = (item: Product): number => {
    const tr = item.taxRateId ? taxRateMap[item.taxRateId] : null
    if (!tr) return item.basePrice
    const tax = calculateTaxAmount(
      1,
      item.basePrice,
      0,
      tr.taxRate,
      (tr.calculationType as 'percentage' | 'fixed') || 'percentage'
    )
    return Math.round((item.basePrice + tax) * 100) / 100
  }

  const renderProduct = ({ item }: { item: Product }) => (
    <TouchableOpacity
      style={styles.card}
      onPress={() => router.push(`/(tabs)/products/${item.id}`)}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`${t('products.product')} ${item.name}`}
    >
      <View style={styles.cardHeader}>
        <Text style={styles.productName} numberOfLines={1}>
          {item.name}
        </Text>
        {item.isService && (
          <View style={styles.serviceBadge}>
            <Text style={styles.serviceBadgeText}>{t('products.service')}</Text>
          </View>
        )}
      </View>
      {item.sku && <Text style={styles.sku}>SKU: {item.sku}</Text>}
      {getCategoryName(item.categoryId) && (
        <Text style={styles.category}>{getCategoryName(item.categoryId)}</Text>
      )}
      <View style={styles.cardFooter}>
        <Text style={styles.price}>{formatCurrency(getSalePrice(item))}</Text>
        {!item.isService && (
          <Text style={styles.stock}>{t('products.inStock')}</Text>
        )}
      </View>
    </TouchableOpacity>
  )

  const renderEmpty = () => {
    if (isLoading) return null
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyIcon}>P</Text>
        <Text style={styles.emptyTitle}>{t('products.noProducts')}</Text>
        <Text style={styles.emptySubtitle}>
          {search.trim()
            ? t('products.noProductsSearch')
            : t('products.noProductsHint')}
        </Text>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('products.title') }} />

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          placeholder={t('products.searchPlaceholder')}
          placeholderTextColor={colors.placeholder}
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          accessibilityLabel={t('products.searchPlaceholder')}
        />
      </View>

      {/* Category Filter */}
      {categories.length > 0 && (
        <View style={styles.filterContainer}>
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={[{ id: null, name: t('products.all') }, ...categories]}
            keyExtractor={(item) => item.id ?? 'all'}
            contentContainerStyle={styles.filterList}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[
                  styles.filterChip,
                  (selectedCategory === item.id ||
                    (item.id === null && selectedCategory === null)) &&
                    styles.filterChipActive,
                ]}
                onPress={() => setSelectedCategory(item.id)}
                accessibilityRole="button"
                accessibilityState={{
                  selected:
                    selectedCategory === item.id ||
                    (item.id === null && selectedCategory === null),
                }}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    (selectedCategory === item.id ||
                      (item.id === null && selectedCategory === null)) &&
                      styles.filterChipTextActive,
                  ]}
                >
                  {item.name}
                </Text>
              </TouchableOpacity>
            )}
          />
        </View>
      )}

      {/* Product List */}
      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredProducts}
          keyExtractor={(item) => item.id}
          renderItem={renderProduct}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={renderEmpty}
          showsVerticalScrollIndicator={false}
        />
      )}
    </View>
  )
}

const createStyles = (c: Colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: c.bgSecondary,
  },
  searchContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: c.bg,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  searchInput: {
    backgroundColor: c.bgSecondary,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 15,
    color: c.text,
  },
  filterContainer: {
    backgroundColor: c.bg,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  filterList: {
    paddingHorizontal: 16,
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: c.badge,
    borderWidth: 1,
    borderColor: c.border,
  },
  filterChipActive: {
    backgroundColor: c.primary,
    borderColor: c.primary,
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: c.textSecondary,
  },
  filterChipTextActive: {
    color: c.primaryText,
  },
  listContent: {
    padding: 16,
    paddingBottom: 32,
    gap: 12,
  },
  card: {
    backgroundColor: c.card,
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  productName: {
    fontSize: 16,
    fontWeight: '600',
    color: c.text,
    flex: 1,
    marginRight: 8,
  },
  serviceBadge: {
    backgroundColor: c.badge,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  serviceBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: c.badgeText,
  },
  sku: {
    fontSize: 13,
    color: c.textSecondary,
    marginBottom: 2,
  },
  category: {
    fontSize: 13,
    color: c.textMuted,
    marginBottom: 8,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: c.borderLight,
  },
  price: {
    fontSize: 17,
    fontWeight: '700',
    color: c.primary,
  },
  stock: {
    fontSize: 13,
    color: c.textSecondary,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingTop: 60,
    paddingHorizontal: 32,
  },
  emptyIcon: {
    fontSize: 48,
    fontWeight: '700',
    color: c.textMuted,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: c.text,
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 14,
    color: c.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
})
