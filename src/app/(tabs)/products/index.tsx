import { useState, useEffect, useMemo, useCallback } from 'react';
import { View, Text, TextInput, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, Image, RefreshControl } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { Stack, useRouter } from 'expo-router';
import * as SecureStore from '@/lib/storage';
import { database } from '@/db';
import { Q } from '@nozbe/watermelondb';
import { formatCurrency, matchesKeywords } from '@/shared/utils';
import { calculateTaxAmount } from '@/shared/utils/calculations';
import { useTranslation } from '@/i18n';
import { useTheme, type Colors } from '@/theme';
import { useAuthStore } from '@/stores/auth';
import { useSync } from '@/hooks/useSync';
import SyncIndicator from '@/components/SyncIndicator';
import type Product from '@/db/models/Product';
import type ProductStore from '@/db/models/ProductStore';
import type TaxRate from '@/db/models/TaxRate';

type ViewMode = 'list' | 'card';
const VIEW_MODE_KEY = 'products_view_mode';
const PLACEHOLDER_IMAGE = require('@/../assets/img/placeholder.png');

export default function ProductsScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const storeId = useAuthStore((s) => s.store?.id);
  const { sync, isSyncing } = useSync();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const onRefresh = useCallback(() => { setIsRefreshing(true); sync(); }, [sync]);
  useEffect(() => { if (!isSyncing) setIsRefreshing(false); }, [isSyncing]);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const styles = useMemo(() => createStyles(colors, viewMode), [colors, viewMode]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [taxRateMap, setTaxRateMap] = useState<Record<string, TaxRate>>({});
  const [stockMap, setStockMap] = useState<Record<string, number>>({});
  const [storePriceMap, setStorePriceMap] = useState<Record<string, number | null>>({});
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Load persisted view mode
  useEffect(() => {
    SecureStore.getItemAsync(VIEW_MODE_KEY).then((v) => {
      if (v === 'list' || v === 'card') setViewMode(v);
    });
  }, []);

  const toggleViewMode = useCallback(() => {
    setViewMode((prev) => {
      const next = prev === 'list' ? 'card' : 'list';
      SecureStore.setItemAsync(VIEW_MODE_KEY, next);
      return next;
    });
  }, []);

  useEffect(() => {
    const productSub = database
      .get<Product>('products')
      .query(Q.where('is_active', true))
      .observeWithColumns(['name', 'price', 'is_active', 'server_id', 'sku', 'barcode', 'thumb_url'])
      .subscribe((records) => {
        const sorted = [...records].sort((a, b) => a.name.localeCompare(b.name));
        setProducts(sorted);
        setIsLoading(false);
      });

    const categorySub = database.get('categories').query().observe().subscribe(setCategories);

    const taxRateSub = database
      .get<TaxRate>('tax_rates')
      .query()
      .observe()
      .subscribe((rates) => {
        const map: Record<string, TaxRate> = {};
        for (const rate of rates) {
          map[rate.id] = rate;
        }
        setTaxRateMap(map);
      });

    // Subscribe to product_stores for stock quantities
    const stockQuery = storeId
      ? database.get<ProductStore>('product_stores').query(Q.where('store_id', storeId))
      : database.get<ProductStore>('product_stores').query();

    const stockSub = stockQuery.observeWithColumns(['quantity', 'price']).subscribe((records) => {
      const qtyMap: Record<string, number> = {};
      const priceMap: Record<string, number | null> = {};
      for (const ps of records) {
        qtyMap[ps.productId] = (qtyMap[ps.productId] || 0) + ps.quantity;
        if (storeId && ps.storeId === storeId) {
          priceMap[ps.productId] = ps.price;
        }
      }
      setStockMap(qtyMap);
      setStorePriceMap(priceMap);
    });

    return () => {
      productSub.unsubscribe();
      categorySub.unsubscribe();
      taxRateSub.unsubscribe();
      stockSub.unsubscribe();
    };
  }, [storeId]);

  const filteredProducts = useMemo(() => {
    let filtered = products;

    if (search.trim()) {
      filtered = filtered.filter((p) => matchesKeywords(search, p.name, p.sku, p.barcode, p.description));
    }

    if (selectedCategory) {
      filtered = filtered.filter((p) => p.categoryId === selectedCategory);
    }

    return filtered;
  }, [products, search, selectedCategory]);

  const getCategoryName = (categoryId: string | null) => {
    if (!categoryId) return null;
    const cat = categories.find((c) => c.id === categoryId);
    return cat ? cat.name : null;
  };

  const getEffectivePrice = (item: Product): { price: number; isStore: boolean } => {
    const sp = storePriceMap[item.id];
    if (sp !== undefined && sp !== null && sp > 0) {
      return { price: sp, isStore: true };
    }
    return { price: item.basePrice, isStore: false };
  };

  const getSalePrice = (item: Product): number => {
    const { price } = getEffectivePrice(item);
    const tr = item.taxRateId ? taxRateMap[item.taxRateId] : null;
    if (!tr) return price;
    const tax = calculateTaxAmount(1, price, 0, tr.taxRate, (tr.calculationType as 'percentage' | 'fixed') || 'percentage');
    return Math.round((price + tax) * 100) / 100;
  };

  const getStockQty = (productId: string): number => stockMap[productId] ?? 0;

  const renderProductImage = (item: Product, size: number) => {
    const thumb = item.thumbUrl;
    const source = thumb ? { uri: thumb } : PLACEHOLDER_IMAGE;
    return <Image source={source} style={{ width: size, height: size, borderRadius: 8, backgroundColor: colors.bgSecondary }} />;
  };

  const renderStockBadge = (item: Product) => {
    if (item.isService) return null;
    const qty = getStockQty(item.id);
    const isLow = qty <= 0;
    return (
      <Text style={[styles.stockQty, isLow && styles.stockQtyLow]}>
        {qty > 0 ? t('products.units', { count: qty }) : t('products.outOfStock')}
      </Text>
    );
  };

  const renderListItem = ({ item }: { item: Product }) => (
    <TouchableOpacity
      style={styles.listCard}
      onPress={() => router.push(`/(tabs)/products/${item.id}`)}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`${t('products.product')} ${item.name}`}
    >
      <View style={styles.listRow}>
        {renderProductImage(item, 56)}
        <View style={styles.listItemContent}>
          <View style={styles.listHeader}>
            <Text style={styles.productName} numberOfLines={1}>{item.name}</Text>
            {item.isService && (
              <View style={styles.serviceBadge}>
                <Text style={styles.serviceBadgeText}>{t('products.service')}</Text>
              </View>
            )}
          </View>
          {item.sku && <Text style={styles.sku}>SKU: {item.sku}</Text>}
          <View style={styles.listFooter}>
            <View style={styles.priceRow}>
              <Text style={styles.price}>{formatCurrency(getSalePrice(item))}</Text>
              <Text style={styles.priceSource}>
                {getEffectivePrice(item).isStore ? t('products.storePrice') : t('products.basePrice')}
              </Text>
            </View>
            {renderStockBadge(item)}
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );

  const renderGridItem = ({ item }: { item: Product }) => {
    const hasImage = !!item.thumbUrl;
    const source = hasImage ? { uri: item.thumbUrl } : PLACEHOLDER_IMAGE;
    return (
      <TouchableOpacity
        style={styles.gridCard}
        onPress={() => router.push(`/(tabs)/products/${item.id}`)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${t('products.product')} ${item.name}`}
      >
        <Image source={source} style={hasImage ? styles.gridImage : styles.gridImagePlaceholder} resizeMode={hasImage ? 'cover' : 'contain'} />
        <View style={styles.gridContent}>
          <Text style={styles.gridName} numberOfLines={2}>{item.name}</Text>
          {item.sku && <Text style={styles.sku} numberOfLines={1}>SKU: {item.sku}</Text>}
          <View style={styles.priceRow}>
            <Text style={styles.price}>{formatCurrency(getSalePrice(item))}</Text>
            <Text style={styles.priceSource}>
              {getEffectivePrice(item).isStore ? t('products.storePrice') : t('products.basePrice')}
            </Text>
          </View>
          {renderStockBadge(item)}
        </View>
      </TouchableOpacity>
    );
  };

  const renderProduct = viewMode === 'list' ? renderListItem : renderGridItem;

  const renderEmpty = () => {
    if (isLoading) return null;
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyIcon}>P</Text>
        <Text style={styles.emptyTitle}>{t('products.noProducts')}</Text>
        <Text style={styles.emptySubtitle}>{search.trim() ? t('products.noProductsSearch') : t('products.noProductsHint')}</Text>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('products.title'), headerRight: () => <SyncIndicator /> }} />

      {/* Search Bar + View Toggle */}
      <View style={styles.searchContainer}>
        <View style={styles.searchRow}>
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
          <TouchableOpacity
            style={styles.viewToggle}
            onPress={toggleViewMode}
            accessibilityRole="button"
            accessibilityLabel={viewMode === 'list' ? t('products.cardView') : t('products.listView')}
          >
            {viewMode === 'list' ? (
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Rect x={3} y={3} width={8} height={8} rx={2} stroke={colors.text} strokeWidth={1.5} />
                <Rect x={13} y={3} width={8} height={8} rx={2} stroke={colors.text} strokeWidth={1.5} />
                <Rect x={3} y={13} width={8} height={8} rx={2} stroke={colors.text} strokeWidth={1.5} />
                <Rect x={13} y={13} width={8} height={8} rx={2} stroke={colors.text} strokeWidth={1.5} />
              </Svg>
            ) : (
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path d="M4 6h16M4 12h16M4 18h16" stroke={colors.text} strokeWidth={1.5} strokeLinecap="round" />
              </Svg>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Category Filter */}
      {/* {categories.length > 0 && (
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
      )} */}

      {/* Product List */}
      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          key={viewMode}
          data={filteredProducts}
          keyExtractor={(item) => item.id}
          renderItem={renderProduct}
          numColumns={viewMode === 'card' ? 2 : 1}
          columnWrapperStyle={viewMode === 'card' ? styles.gridRow : undefined}
          contentContainerStyle={styles.flatListContent}
          ListEmptyComponent={renderEmpty}
          showsVerticalScrollIndicator={false}
          overScrollMode="never"
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.text} colors={[colors.text]} />
          }
        />
      )}
    </View>
  );
}

const createStyles = (c: Colors, _viewMode?: ViewMode) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.bgSecondary,
    },
    // ── Search bar ──────────────────────────────────
    searchContainer: {
      paddingHorizontal: 28,
      paddingTop: 12,
      paddingBottom: 8,
      backgroundColor: c.bg,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    searchInput: {
      flex: 1,
      backgroundColor: c.bgSecondary,
      borderRadius: 16,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontSize: 15,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.text,
      borderWidth: 1,
      borderColor: c.border,
    },
    viewToggle: {
      width: 44,
      height: 44,
      borderRadius: 16,
      backgroundColor: c.bgSecondary,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: c.border,
    },
    // ── FlatList container ────────────────────────────
    flatListContent: {
      padding: 28,
      paddingBottom: 32,
      gap: 12,
    },
    // ── List view ───────────────────────────────────
    listCard: {
      backgroundColor: c.card,
      borderRadius: 22,
      padding: 12,
      borderWidth: 1,
      borderColor: c.border,
    },
    listRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    listItemContent: {
      flex: 1,
      marginLeft: 12,
    },
    listHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 2,
    },
    listFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 6,
    },
    // ── Grid / card view ────────────────────────────
    gridRow: {
      justifyContent: 'space-between',
    },
    gridCard: {
      backgroundColor: c.card,
      borderRadius: 22,
      overflow: 'hidden',
      width: '48.5%',
      borderWidth: 1,
      borderColor: c.border,
    },
    gridImage: {
      width: '100%',
      aspectRatio: 1,
      backgroundColor: c.bgSecondary,
    },
    gridImagePlaceholder: {
      width: '100%',
      height: 100,
      backgroundColor: c.bgSecondary,
    },
    gridContent: {
      padding: 10,
      marginTop: 0,
    },
    gridName: {
      fontSize: 14,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text,
      marginBottom: 2,
    },
    // ── Shared ──────────────────────────────────────
    productName: {
      fontSize: 16,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text,
      flex: 1,
      marginRight: 8,
    },
    serviceBadge: {
      backgroundColor: c.badge,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 20,
    },
    serviceBadgeText: {
      fontSize: 11,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.badgeText,
      letterSpacing: 0.88,
      textTransform: 'uppercase',
    },
    sku: {
      fontSize: 12,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textSecondary,
      marginBottom: 2,
    },
    priceRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 4,
    },
    price: {
      fontSize: 16,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.primary,
      letterSpacing: -0.88,
    },
    priceSource: {
      fontSize: 10,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
    },
    stockQty: {
      fontSize: 12,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textSecondary,
    },
    stockQtyLow: {
      color: c.danger,
    },
    // ── Empty / loading ─────────────────────────────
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
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.textMuted,
      marginBottom: 16,
    },
    emptyTitle: {
      fontSize: 18,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text,
      marginBottom: 8,
    },
    emptySubtitle: {
      fontSize: 14,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      textAlign: 'center',
      lineHeight: 20,
    },
  });
