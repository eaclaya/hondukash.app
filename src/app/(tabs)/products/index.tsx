import { useState, useEffect, useMemo, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, Image, RefreshControl } from 'react-native';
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
import SearchField from '@/components/SearchField';
import BarcodeScannerModal from '@/components/BarcodeScannerModal';
import BottomSheet from '@/components/BottomSheet';
import type Product from '@/db/models/Product';
import type ProductStore from '@/db/models/ProductStore';
import type TaxRate from '@/db/models/TaxRate';

type ViewMode = 'list' | 'card';
type SortKey = 'name' | 'price' | 'stock';
type StockFilter = 'all' | 'available' | 'low' | 'out';
type StockStatus = 'available' | 'low' | 'out';

const VIEW_MODE_KEY = 'products_view_mode';
const PLACEHOLDER_IMAGE = require('@/../assets/img/placeholder.png');
// Products have no reorder / min-stock field locally, so "low stock" is a fixed threshold.
const LOW_STOCK_THRESHOLD = 5;

const getStockStatus = (qty: number): StockStatus => {
  if (qty <= 0) return 'out';
  if (qty <= LOW_STOCK_THRESHOLD) return 'low';
  return 'available';
};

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
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [taxRateMap, setTaxRateMap] = useState<Record<string, TaxRate>>({});
  const [stockMap, setStockMap] = useState<Record<string, number>>({});
  const [storePriceMap, setStorePriceMap] = useState<Record<string, number | null>>({});
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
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

  const filteredProducts = useMemo(() => {
    let filtered = products;

    if (search.trim()) {
      filtered = filtered.filter((p) => matchesKeywords(search, p.name, p.sku, p.barcode, p.description));
    }

    if (selectedCategory) {
      filtered = filtered.filter((p) => p.categoryId === selectedCategory);
    }

    // Stock status filter (services carry no stock, so they only show under "all")
    if (stockFilter !== 'all') {
      filtered = filtered.filter((p) => !p.isService && getStockStatus(getStockQty(p.id)) === stockFilter);
    }

    // Client-side sort; "name" keeps the existing alphabetical order from the query
    if (sortKey === 'price') {
      filtered = [...filtered].sort((a, b) => getSalePrice(a) - getSalePrice(b));
    } else if (sortKey === 'stock') {
      // Lowest stock first; services (no stock) go last
      filtered = [...filtered].sort((a, b) => {
        if (a.isService !== b.isService) return a.isService ? 1 : -1;
        return getStockQty(a.id) - getStockQty(b.id);
      });
    }

    return filtered;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, search, selectedCategory, stockFilter, sortKey, stockMap, storePriceMap, taxRateMap]);

  const filtersActive = sortKey !== 'name' || stockFilter !== 'all';

  const openProduct = (item: Product) => router.push(`/(tabs)/products/${item.id}`);

  const renderProductImage = (item: Product, size: number) => {
    const thumb = item.thumbUrl;
    const source = thumb ? { uri: thumb } : PLACEHOLDER_IMAGE;
    return <Image source={source} style={{ width: size, height: size, borderRadius: 8, backgroundColor: colors.bgSecondary }} />;
  };

  const renderServiceBadge = () => (
    <View style={styles.serviceBadge}>
      <Text style={styles.serviceBadgeText} numberOfLines={1}>{t('products.service')}</Text>
    </View>
  );

  const renderStockStatus = (item: Product) => {
    if (item.isService) return renderServiceBadge();
    const qty = getStockQty(item.id);
    const status = getStockStatus(qty);
    const color = status === 'out' ? colors.danger : status === 'low' ? colors.warning : colors.textSecondary;
    const dotColor = status === 'out' ? colors.danger : status === 'low' ? colors.warning : colors.success;
    const label =
      status === 'out'
        ? t('products.outOfStock')
        : `${status === 'low' ? t('products.lowStock') : t('products.available')} · ${t('products.units', { count: qty })}`;
    return (
      <View style={styles.stockRow}>
        <View style={[styles.stockDot, { backgroundColor: dotColor }]} />
        <Text style={[styles.stockText, { color }]} numberOfLines={1}>{label}</Text>
      </View>
    );
  };

  const renderPriceLabel = (item: Product) => (
    <Text style={styles.priceSource} numberOfLines={1}>
      {getEffectivePrice(item).isStore ? t('products.storePrice') : t('products.basePrice')}
    </Text>
  );

  const renderListItem = ({ item }: { item: Product }) => (
    <TouchableOpacity
      style={styles.listCard}
      onPress={() => openProduct(item)}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`${t('products.product')} ${item.name}`}
    >
      {renderProductImage(item, 48)}
      <View style={styles.listItemContent}>
        <Text style={styles.productName} numberOfLines={2}>{item.name}</Text>
        {item.sku && <Text style={styles.sku} numberOfLines={1}>SKU: {item.sku}</Text>}
        {renderStockStatus(item)}
      </View>
      <View style={styles.listPrice}>
        <Text style={styles.price} numberOfLines={1}>{formatCurrency(getSalePrice(item))}</Text>
        {renderPriceLabel(item)}
      </View>
    </TouchableOpacity>
  );

  const renderGridItem = ({ item }: { item: Product }) => {
    const hasImage = !!item.thumbUrl;
    const source = hasImage ? { uri: item.thumbUrl } : PLACEHOLDER_IMAGE;
    return (
      <TouchableOpacity
        style={styles.gridCard}
        onPress={() => openProduct(item)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${t('products.product')} ${item.name}`}
      >
        <Image source={source} style={styles.gridImage} resizeMode={hasImage ? 'cover' : 'contain'} />
        <View style={styles.gridContent}>
          <Text style={styles.gridName} numberOfLines={2}>{item.name}</Text>
          {item.sku && <Text style={styles.sku} numberOfLines={1}>SKU: {item.sku}</Text>}
          <Text style={[styles.price, styles.gridPrice]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {formatCurrency(getSalePrice(item))}
          </Text>
          {renderPriceLabel(item)}
          <View style={styles.gridStatus}>{renderStockStatus(item)}</View>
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

  const renderOption = <T extends string>(value: T, current: T, label: string, onSelect: (v: T) => void) => {
    const active = value === current;
    return (
      <TouchableOpacity
        key={value}
        style={[styles.chip, active && styles.chipActive]}
        onPress={() => onSelect(value)}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
      >
        <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>{label}</Text>
      </TouchableOpacity>
    );
  };

  const categoryChips = [{ id: null, name: t('products.all') }, ...categories];

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('products.title'), headerRight: () => <SyncIndicator /> }} />

      {/* Header: search (scan + filter) + view toggle, then category chips */}
      <View style={styles.header}>
        <View style={styles.searchRow}>
          <View style={styles.searchFlex}>
            <SearchField
              value={search}
              onChangeText={setSearch}
              placeholder={t('products.searchPlaceholder')}
              onScanPress={() => setIsScannerOpen(true)}
              onFilterPress={() => setIsFilterOpen(true)}
              filterActive={filtersActive}
            />
          </View>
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

        {categories.length > 0 && (
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={categoryChips}
            keyExtractor={(item) => item.id ?? 'all'}
            style={styles.chipsList}
            contentContainerStyle={styles.chipsContent}
            renderItem={({ item }) => {
              const active = selectedCategory === item.id;
              return (
                <TouchableOpacity
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setSelectedCategory(item.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>{item.name}</Text>
                </TouchableOpacity>
              );
            }}
          />
        )}
      </View>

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
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.text} colors={[colors.text]} />
          }
        />
      )}

      <BarcodeScannerModal
        visible={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScanned={(value) => setSearch(value)}
      />

      <BottomSheet
        visible={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        title={t('common.filters')}
        footer={
          <View style={styles.sheetFooter}>
            <TouchableOpacity
              style={[styles.sheetButton, styles.sheetButtonSecondary]}
              onPress={() => { setSortKey('name'); setStockFilter('all'); }}
              accessibilityRole="button"
            >
              <Text style={styles.sheetButtonSecondaryText}>{t('common.clear')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.sheetButton, styles.sheetButtonPrimary]}
              onPress={() => setIsFilterOpen(false)}
              accessibilityRole="button"
            >
              <Text style={styles.sheetButtonPrimaryText}>{t('common.apply')}</Text>
            </TouchableOpacity>
          </View>
        }
      >
        <Text style={styles.sheetLabel}>{t('products.sortBy')}</Text>
        <View style={styles.optionWrap}>
          {renderOption<SortKey>('name', sortKey, t('products.sortName'), setSortKey)}
          {renderOption<SortKey>('price', sortKey, t('products.sortPrice'), setSortKey)}
          {renderOption<SortKey>('stock', sortKey, t('products.sortStock'), setSortKey)}
        </View>

        <Text style={styles.sheetLabel}>{t('products.stockStatus')}</Text>
        <View style={styles.optionWrap}>
          {renderOption<StockFilter>('all', stockFilter, t('products.all'), setStockFilter)}
          {renderOption<StockFilter>('available', stockFilter, t('products.available'), setStockFilter)}
          {renderOption<StockFilter>('low', stockFilter, t('products.lowStock'), setStockFilter)}
          {renderOption<StockFilter>('out', stockFilter, t('products.outOfStock'), setStockFilter)}
        </View>
      </BottomSheet>
    </View>
  );
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.bgSecondary,
    },
    // ── Header ──────────────────────────────────────
    header: {
      paddingTop: 10,
      paddingBottom: 8,
      backgroundColor: c.bg,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 16,
    },
    searchFlex: {
      flex: 1,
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
    chipsList: {
      marginTop: 8,
      flexGrow: 0,
    },
    chipsContent: {
      paddingHorizontal: 16,
      gap: 6,
    },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 20,
      backgroundColor: c.bgSecondary,
      borderWidth: 1,
      borderColor: c.border,
    },
    chipActive: {
      backgroundColor: c.primary,
      borderColor: c.primary,
    },
    chipText: {
      fontSize: 13,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.text,
    },
    chipTextActive: {
      color: c.primaryText,
    },
    // ── FlatList container ────────────────────────────
    flatListContent: {
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 24,
      gap: 8,
    },
    // ── List view ───────────────────────────────────
    listCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.card,
      borderRadius: 20,
      paddingVertical: 10,
      paddingHorizontal: 12,
      minHeight: 72,
      borderWidth: 1,
      borderColor: c.border,
    },
    listItemContent: {
      flex: 1,
      minWidth: 0,
      marginLeft: 12,
      marginRight: 8,
    },
    listPrice: {
      flexShrink: 0,
      alignItems: 'flex-end',
    },
    // ── Grid / card view ────────────────────────────
    gridRow: {
      justifyContent: 'space-between',
    },
    gridCard: {
      backgroundColor: c.card,
      borderRadius: 20,
      overflow: 'hidden',
      width: '48.5%',
      borderWidth: 1,
      borderColor: c.border,
    },
    gridImage: {
      width: '100%',
      height: 96,
      backgroundColor: c.bgSecondary,
    },
    gridContent: {
      padding: 10,
    },
    gridName: {
      fontSize: 14,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text,
      marginBottom: 2,
    },
    gridPrice: {
      marginTop: 4,
    },
    gridStatus: {
      marginTop: 6,
      alignItems: 'flex-start',
    },
    // ── Shared ──────────────────────────────────────
    productName: {
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text,
      lineHeight: 19,
    },
    serviceBadge: {
      alignSelf: 'flex-start',
      backgroundColor: c.badge,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 20,
      marginTop: 2,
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
      marginTop: 1,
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
      marginTop: 1,
    },
    stockRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginTop: 3,
    },
    stockDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    stockText: {
      flexShrink: 1,
      fontSize: 12,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textSecondary,
    },
    // ── Filter sheet ────────────────────────────────
    sheetLabel: {
      fontSize: 11,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.66,
      marginBottom: 8,
    },
    optionWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 20,
    },
    sheetFooter: {
      flexDirection: 'row',
      gap: 10,
      paddingTop: 4,
    },
    sheetButton: {
      flex: 1,
      height: 48,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sheetButtonSecondary: {
      backgroundColor: c.bgSecondary,
      borderWidth: 1,
      borderColor: c.border,
    },
    sheetButtonPrimary: {
      backgroundColor: c.primary,
    },
    sheetButtonSecondaryText: {
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text,
    },
    sheetButtonPrimaryText: {
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.primaryText,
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
