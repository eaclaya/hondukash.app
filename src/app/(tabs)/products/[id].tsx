import { useState, useEffect, useMemo } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, Image } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { database } from '@/db';
import { Q } from '@nozbe/watermelondb';
import { formatCurrency } from '@/shared/utils';
import { calculateTaxAmount } from '@/shared/utils/calculations';
import { useAuthStore } from '@/stores/auth';
import { useTranslation } from '@/i18n';
import { useTheme, type Colors } from '@/theme';
import type Product from '@/db/models/Product';
import type ProductStore from '@/db/models/ProductStore';
import type Category from '@/db/models/Category';
import type TaxRate from '@/db/models/TaxRate';
import type PriceListProduct from '@/db/models/PriceListProduct';
import type PriceList from '@/db/models/PriceList';

// Products have no reorder / min-stock field locally; keep in sync with the products list.
const LOW_STOCK_THRESHOLD = 5;

export default function ProductDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { store: currentStore } = useAuthStore();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [product, setProduct] = useState<Product | null>(null);
  const [productStore, setProductStore] = useState<ProductStore | null>(null);
  const [category, setCategory] = useState<Category | null>(null);
  const [taxRate, setTaxRate] = useState<TaxRate | null>(null);
  const [listPrices, setListPrices] = useState<Array<{ priceListName: string; price: number }>>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!id) return;

    let isMounted = true;

    async function loadProduct() {
      try {
        const prod = await database.get<Product>('products').find(id);
        if (!isMounted) return;
        setProduct(prod);

        // Load store-specific data
        if (currentStore?.id) {
          const storeRecords = await database
            .get<ProductStore>('product_stores')
            .query(Q.and(Q.where('product_id', prod.id), Q.where('store_id', currentStore.id)))
            .fetch();
          if (!isMounted) return;
          if (storeRecords.length > 0) {
            setProductStore(storeRecords[0]);
          }
        }

        // Load category
        if (prod.categoryId) {
          try {
            const cat = await database.get<Category>('categories').find(prod.categoryId);
            if (!isMounted) return;
            setCategory(cat);
          } catch {
            // Category may not exist locally
          }
        }

        // Load tax rate
        if (prod.taxRateId) {
          try {
            const tax = await database.get<TaxRate>('tax_rates').find(prod.taxRateId);
            if (!isMounted) return;
            setTaxRate(tax);
          } catch {
            // Tax rate may not exist locally
          }
        }

        // Load price list prices for this product
        try {
          const plpRecords = await database.get<PriceListProduct>('price_list_products').query(Q.where('product_id', prod.id)).fetch();
          if (!isMounted) return;

          // Group by price list: prefer store-specific entry over global
          const byPriceList = new Map<string, PriceListProduct>();
          for (const plp of plpRecords) {
            const existing = byPriceList.get(plp.priceListId);
            if (!existing) {
              byPriceList.set(plp.priceListId, plp);
            } else if (currentStore?.id && plp.storeId === currentStore.id) {
              // Store-specific entry wins over global
              byPriceList.set(plp.priceListId, plp);
            }
          }

          const prices: Array<{ priceListName: string; price: number }> = [];
          for (const plp of byPriceList.values()) {
            try {
              const pl = await database.get<PriceList>('price_lists').find(plp.priceListId);
              prices.push({ priceListName: pl.name, price: plp.price });
            } catch {
              prices.push({ priceListName: plp.priceListId, price: plp.price });
            }
          }
          if (!isMounted) return;
          setListPrices(prices);
        } catch {
          // Price list products may not exist
        }
      } catch (error) {
        if (__DEV__) console.warn('Failed to load product:', error);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    loadProduct();

    return () => {
      isMounted = false;
    };
  }, [id, currentStore?.id]);

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <Stack.Screen options={{ title: t('products.product') }} />
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!product) {
    return (
      <View style={styles.loadingContainer}>
        <Stack.Screen options={{ title: t('products.product') }} />
        <Text style={styles.errorText}>{t('products.productNotFound')}</Text>
      </View>
    );
  }

  const hasStorePrice = productStore != null && productStore.price != null && productStore.price > 0;
  const hasStoreCost = productStore != null && productStore.cost != null && productStore.cost > 0;
  const effectivePrice = hasStorePrice ? (productStore.price as number) : product.basePrice;
  const effectiveCost = hasStoreCost ? (productStore.cost as number) : product.baseCost;

  // Calculate sale price (price + tax) for any given base price
  const calcSalePrice = (price: number): number => {
    if (!taxRate) return price;
    const tax = calculateTaxAmount(1, price, 0, taxRate.taxRate, (taxRate.calculationType as 'percentage' | 'fixed') || 'percentage');
    return Math.round((price + tax) * 100) / 100;
  };

  const salePrice = calcSalePrice(effectivePrice);

  const stockQty = productStore ? productStore.quantity : 0;
  const stockStatus: 'available' | 'low' | 'out' = stockQty <= 0 ? 'out' : stockQty <= LOW_STOCK_THRESHOLD ? 'low' : 'available';
  const stockColor = stockStatus === 'out' ? colors.danger : stockStatus === 'low' ? colors.warning : colors.statusActive;
  const stockBg = stockStatus === 'out' ? colors.dangerBg : stockStatus === 'low' ? colors.warningBg : colors.successBg;
  const stockLabel =
    stockStatus === 'out' ? t('products.outOfStock') : stockStatus === 'low' ? t('products.lowStock') : t('products.available');

  const hasImage = product.images.length > 0;
  const imageSource = hasImage ? { uri: product.images[0].url } : require('@/../assets/img/placeholder.png');

  return (
    <ScrollView style={styles.container} contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}>
      <Stack.Screen options={{ title: product.name }} />

      {/* Product Image */}
      <Image source={imageSource} style={hasImage ? styles.heroImage : styles.heroImagePlaceholder} resizeMode={hasImage ? 'cover' : 'contain'} />

      {/* Product Header */}
      <View style={styles.header}>
        <Text style={styles.productName}>{product.name}</Text>
        <View style={styles.badges}>
          {product.isService && (
            <View style={styles.serviceBadge}>
              <Text style={styles.serviceBadgeText}>{t('products.service')}</Text>
            </View>
          )}
          {productStore && !product.isService && (
            <View style={[styles.statusBadge, { backgroundColor: stockBg }]}>
              <Text style={[styles.statusBadgeText, { color: stockColor }]}>{stockLabel}</Text>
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
          {!product.sku && !product.barcode && <Text style={styles.noDataText}>{t('products.noIdentifiers')}</Text>}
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
            <Text style={styles.infoLabel}>{t('products.salePrice')}</Text>
            <Text style={styles.salePriceValue}>{formatCurrency(salePrice)}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('products.basePrice')}</Text>
            <Text style={styles.priceValue}>{formatCurrency(effectivePrice)}</Text>
          </View>
          {taxRate && (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('products.taxRate')}</Text>
              <Text style={styles.infoValue}>
                {taxRate.name} ({taxRate.taxRate}%)
              </Text>
            </View>
          )}
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('products.baseCost')}</Text>
            <Text style={styles.infoValue}>{formatCurrency(effectiveCost)}</Text>
          </View>
        </View>
      </View>

      {/* Stock & Location */}
      {productStore && !product.isService && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('products.stock')}</Text>
          <View style={styles.infoCard}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('products.stock')}</Text>
              <Text style={[styles.infoValue, stockStatus !== 'available' && { color: stockColor }]}>
                {t('products.units', { count: productStore.quantity })}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('products.reserved')}</Text>
              <Text style={styles.infoValue}>{t('products.units', { count: productStore.reservedQuantity })}</Text>
            </View>
            {productStore.location && (
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>{t('products.location')}</Text>
                <Text style={styles.infoValue}>{productStore.location}</Text>
              </View>
            )}
          </View>
        </View>
      )}

      {/* List Prices */}
      {listPrices.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('products.listPrices')}</Text>
          <View style={styles.infoCard}>
            {listPrices.map((lp, index) => (
              <View key={index} style={styles.listPriceRow}>
                <Text style={styles.infoLabel}>{lp.priceListName}</Text>
                <View style={styles.listPriceValues}>
                  <Text style={styles.salePriceValue}>{formatCurrency(calcSalePrice(lp.price))}</Text>
                  {taxRate && <Text style={styles.listPriceBase}>{formatCurrency(lp.price)}</Text>}
                </View>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Classification */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('products.classification')}</Text>
        <View style={styles.infoCard}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('products.category')}</Text>
            <Text style={styles.infoValue}>{category ? category.name : t('products.uncategorized')}</Text>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.bgSecondary
    },
    content: {
      padding: 16
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: c.bgSecondary
    },
    errorText: {
      fontSize: 16,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textSecondary,
      marginTop: 16
    },
    heroImage: {
      width: '100%',
      aspectRatio: 1,
      borderRadius: 20,
      backgroundColor: c.card,
      marginBottom: 16
    },
    heroImagePlaceholder: {
      width: '100%',
      height: 180,
      borderRadius: 20,
      backgroundColor: c.card,
      marginBottom: 16
    },
    header: {
      marginBottom: 20
    },
    productName: {
      fontSize: 24,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.text,
      letterSpacing: -0.96,
      marginBottom: 8
    },
    badges: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8
    },
    serviceBadge: {
      backgroundColor: c.badge,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 20
    },
    serviceBadgeText: {
      fontSize: 11,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.badgeText,
      letterSpacing: 0.88,
      textTransform: 'uppercase'
    },
    statusBadge: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 20
    },
    activeBadge: {
      backgroundColor: c.successBg
    },
    inactiveBadge: {
      backgroundColor: c.dangerBg
    },
    statusBadgeText: {
      fontSize: 11,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      letterSpacing: 0.88,
      textTransform: 'uppercase'
    },
    activeText: {
      color: c.statusActive
    },
    inactiveText: {
      color: c.danger
    },
    section: {
      marginBottom: 20
    },
    sectionTitle: {
      fontSize: 11,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.66,
      marginBottom: 8
    },
    infoCard: {
      backgroundColor: c.card,
      borderRadius: 20,
      paddingHorizontal: 16,
      paddingVertical: 6,
      borderWidth: 1,
      borderColor: c.border
    },
    infoRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: c.borderLight
    },
    infoLabel: {
      flexShrink: 1,
      fontSize: 14,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textSecondary
    },
    infoValue: {
      flexShrink: 1,
      textAlign: 'right',
      fontSize: 14,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.text
    },
    infoValueMuted: {
      fontSize: 13,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted
    },
    salePriceValue: {
      fontSize: 22,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.statusActive,
      letterSpacing: -0.88
    },
    priceValue: {
      fontSize: 16,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.primary,
      letterSpacing: -0.88
    },
    listPriceRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: c.borderLight
    },
    listPriceValues: {
      alignItems: 'flex-end'
    },
    listPriceBase: {
      fontSize: 12,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      marginTop: 2
    },
    outOfStock: {
      color: c.danger
    },
    description: {
      fontSize: 14,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.text,
      lineHeight: 22
    },
    noDataText: {
      fontSize: 14,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      fontStyle: 'italic',
      paddingVertical: 4
    }
  });
