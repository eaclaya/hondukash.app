import { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  ScrollView,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Image
} from 'react-native';
import { Stack, useRouter, useLocalSearchParams } from 'expo-router';
import { database } from '@/db';
import { Q } from '@nozbe/watermelondb';
import { useInvoiceDraftStore } from '@/stores/invoice-draft';
import { useAuthStore } from '@/stores/auth';
import { useConfigStore } from '@/stores/config';
import { formatCurrency, toISODate, calculateTaxAmount, calculateLineTotal, getEffectiveDiscountAmount, matchesKeywords } from '@/shared/utils';
import { calculateDiscountAmount, resolvePrice, applyPricingRules, canApplyManualDiscount } from '@/shared/utils/calculations';
import type { PriceListInfo, PriceListProductInfo } from '@/shared/utils/calculations';
import type PriceList from '@/db/models/PriceList';
import { useTranslation } from '@/i18n';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { runSync } from '@/sync/engine';
import { showToast } from '@/components/Toast';
import { useTheme } from '@/theme';
import type { Colors } from '@/theme';
import type Client from '@/db/models/Client';
import type Product from '@/db/models/Product';
import type ProductStore from '@/db/models/ProductStore';
import type TaxRate from '@/db/models/TaxRate';
import type PriceListProduct from '@/db/models/PriceListProduct';
import type Invoice from '@/db/models/Invoice';
import type InvoiceItem from '@/db/models/InvoiceItem';
import type Quote from '@/db/models/Quote';
import type QuoteItem from '@/db/models/QuoteItem';
import { useFeatureAccess } from '@/hooks/useFeatureAccess';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import SearchField from '@/components/SearchField';
import BarcodeScannerModal from '@/components/BarcodeScannerModal';
import BottomSheet from '@/components/BottomSheet';
import { PlusIcon, MinusIcon, TrashIcon } from '@/components/ActionIcons';
import { shareDocument, sendDocumentByWhatsApp, type ShareableDocument } from '@/shared/utils/documentShare';

const PLACEHOLDER_IMAGE = require('@/../assets/img/placeholder.png');

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// ---------- Step Indicator ----------

function StepIndicator({ currentStep }: { currentStep: number }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const stepStl = useMemo(() => createStepStyles(colors), [colors]);
  const steps = [t('createInvoice.stepClient'), t('createInvoice.stepProducts'), t('createInvoice.stepReview'), t('createInvoice.stepConfirm')];

  return (
    <View
      style={stepStl.container}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: steps.length, now: currentStep + 1 }}
    >
      <View style={stepStl.labelRow}>
        <Text style={stepStl.stepOf}>{t('createInvoice.stepOf', { current: currentStep + 1, total: steps.length })}</Text>
        <Text style={stepStl.stepName} numberOfLines={1}>{steps[currentStep]}</Text>
      </View>
      <View style={stepStl.track}>
        {steps.map((label, index) => (
          <View
            key={label}
            style={[stepStl.segment, index < currentStep && stepStl.segmentDone, index === currentStep && stepStl.segmentActive]}
          />
        ))}
      </View>
    </View>
  );
}

const createStepStyles = (c: Colors) =>
  StyleSheet.create({
    container: {
      paddingHorizontal: 16,
      paddingTop: 8,
      paddingBottom: 10,
      backgroundColor: c.bg,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      gap: 6
    },
    labelRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12
    },
    stepOf: {
      fontSize: 12,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.textMuted,
      letterSpacing: 0.66
    },
    stepName: {
      fontSize: 13,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text
    },
    track: {
      flexDirection: 'row',
      gap: 4
    },
    segment: {
      flex: 1,
      height: 3,
      borderRadius: 2,
      backgroundColor: c.border
    },
    segmentDone: {
      backgroundColor: c.statusActive
    },
    segmentActive: {
      backgroundColor: c.primary
    }
  });

// ---------- Step 0: Select Client ----------

function SelectClientStep() {
  const draft = useInvoiceDraftStore();
  const router = useRouter();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    const sub = database.get<Client>('clients').query().observe().subscribe(setClients);
    return () => sub.unsubscribe();
  }, []);

  const filtered = useMemo(() => {
    if (!search.trim()) return clients;
    const q = search.toLowerCase();
    return clients.filter(
      (c) => c.name.toLowerCase().includes(q) || (c.phone && c.phone.toLowerCase().includes(q)) || (c.email && c.email.toLowerCase().includes(q))
    );
  }, [clients, search]);

  const handleSelect = (client: Client) => {
    draft.setClient(client.id, client.name, client.priceListId, client.salesmanId);
    // Inherit client's price list as invoice-level default
    if (client.priceListId) {
      draft.setInvoicePriceList(client.priceListId);
    }
    draft.nextStep();
  };

  return (
    <View style={s.stepContainer}>
      <SearchField value={search} onChangeText={setSearch} placeholder={t('createInvoice.searchClients')} />

      <View style={s.stepHeader}>
        <Text style={s.listLabel}>{t('createInvoice.recentClients')}</Text>
        <TouchableOpacity
          style={s.quickCreateButton}
          onPress={() => router.push('/(tabs)/clients/create?returnTo=invoice')}
          accessibilityRole="button"
          accessibilityLabel={t('createInvoice.newClientQuick')}
        >
          <Text style={s.quickCreateText}>{t('createInvoice.newClientQuick')}</Text>
        </TouchableOpacity>
      </View>

      {draft.clientId && (
        <View style={s.selectedBanner}>
          <Text style={s.selectedBannerText}>{t('createInvoice.selected', { name: draft.clientName ?? '' })}</Text>
        </View>
      )}

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={s.clientList}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[s.clientCard, draft.clientId === item.id && s.clientCardSelected]}
            onPress={() => handleSelect(item)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${t('createInvoice.selectClient')} ${item.name}`}
          >
            <View style={s.clientAvatar}>
              <Text style={s.clientAvatarText}>{item.name.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={s.clientInfo}>
              <Text style={s.clientCardName} numberOfLines={1}>{item.name}</Text>
              {/* One secondary line: phone, else email */}
              {(item.phone || item.email) && (
                <Text style={s.clientCardDetail} numberOfLines={1}>
                  {item.phone || item.email}
                </Text>
              )}
            </View>
            {draft.clientId === item.id && <Text style={s.checkmark}>{'\u2713'}</Text>}
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View style={s.emptySmall}>
            <Text style={s.emptySmallText}>{t('createInvoice.noClientsFound')}</Text>
          </View>
        }
      />
    </View>
  );
}

// ---------- Step 1: Add Products ----------

function AddProductsStep() {
  const draft = useInvoiceDraftStore();
  const { store } = useAuthStore();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  const pricingCfg = useConfigStore((st) => st.config?.pricing);
  const [products, setProducts] = useState<Product[]>([]);
  const [productStores, setProductStores] = useState<ProductStore[]>([]);
  const [taxRates, setTaxRates] = useState<TaxRate[]>([]);
  const [allPriceLists, setAllPriceLists] = useState<PriceList[]>([]);
  const [allPriceListProducts, setAllPriceListProducts] = useState<PriceListProduct[]>([]);
  const [search, setSearch] = useState('');
  const [qtyModalVisible, setQtyModalVisible] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedPS, setSelectedPS] = useState<ProductStore | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [scannerVisible, setScannerVisible] = useState(false);
  const invoiceLayerEnabled = (pricingCfg?.invoice_layer_enabled ?? false) || allPriceLists.length > 0;
  const lineItemLayerEnabled = pricingCfg?.line_item_layer_enabled ?? false;
  const storeId = store?.id ?? '';

  useEffect(() => {
    const prodSub = database.get<Product>('products').query(Q.where('is_active', true)).observe().subscribe(setProducts);
    const psSub = database.get<ProductStore>('product_stores').query().observe().subscribe(setProductStores);
    const taxSub = database.get<TaxRate>('tax_rates').query().observe().subscribe(setTaxRates);
    const plSub = database.get<PriceList>('price_lists').query(Q.where('is_active', true)).observe().subscribe(setAllPriceLists);
    const plpSub = database.get<PriceListProduct>('price_list_products').query().observe().subscribe(setAllPriceListProducts);

    return () => {
      prodSub.unsubscribe();
      psSub.unsubscribe();
      taxSub.unsubscribe();
      plSub.unsubscribe();
      plpSub.unsubscribe();
    };
  }, []);

  // Build typed arrays for the pricing engine
  const priceListInfos: PriceListInfo[] = useMemo(
    () => allPriceLists.map((pl) => ({
      id: pl.id,
      discount_type: pl.discountType as 'percentage' | 'fixed',
      default_discount: pl.defaultDiscount,
      is_default: pl.isDefault,
    })),
    [allPriceLists]
  );

  const priceListProductInfos: PriceListProductInfo[] = useMemo(
    () => allPriceListProducts.map((plp) => ({
      price_list_id: plp.priceListId,
      product_id: plp.productId,
      store_id: plp.storeId || null,
      price: plp.price,
    })),
    [allPriceListProducts]
  );

  const layerConfig = useMemo(() => ({
    invoice_layer_enabled: invoiceLayerEnabled,
    line_item_layer_enabled: lineItemLayerEnabled,
  }), [invoiceLayerEnabled, lineItemLayerEnabled]);

  const getProductStoreInfo = (productId: string): ProductStore | undefined => {
    return productStores.find((ps) => ps.productId === productId && ps.storeId === storeId);
  };

  const getTaxRate = (taxRateId: string | null): TaxRate | undefined => {
    if (!taxRateId) return undefined;
    return taxRates.find((tr) => tr.id === taxRateId);
  };

  // Calculate price with tax for display purposes
  const getPriceWithTax = (unitPrice: number, product: Product): number => {
    const tax = getTaxRate(product.taxRateId);
    if (!tax) return unitPrice;
    if ((tax.calculationType as string) === 'fixed') {
      return unitPrice + tax.taxRate;
    }
    return unitPrice + (unitPrice * tax.taxRate / 100);
  };

  // Resolve the effective price using the full layer system
  const getResolvedPrice = (product: Product, itemPriceListId?: string | null) => {
    const ps = getProductStoreInfo(product.id);
    const resolved = resolvePrice(
      product.basePrice,
      product.id,
      storeId,
      ps?.price ?? null,
      draft.invoicePriceListId,
      itemPriceListId ?? null,
      draft.clientPriceListId,
      layerConfig,
      priceListInfos,
      priceListProductInfos,
      draft.invoicePriceListCleared
    );
    return resolved;
  };

  const filtered = useMemo(() => {
    if (!search.trim()) return products;
    return products.filter((p) => matchesKeywords(search, p.name, p.sku, p.barcode, p.description));
  }, [products, search]);

  const handleTapProduct = (product: Product) => {
    const ps = getProductStoreInfo(product.id);
    setSelectedProduct(product);
    setSelectedPS(ps || null);
    setQuantity('1');
    setQtyModalVisible(true);
  };

  const handleAddItem = () => {
    if (!selectedProduct) return;

    const qty = parseInt(quantity, 10);
    if (isNaN(qty) || qty <= 0) {
      Alert.alert(t('common.validation'), t('createInvoice.validQuantity'));
      return;
    }

    // Check if product already exists — consolidate quantities
    const existingIndex = draft.items.findIndex((item) => item.productId === selectedProduct.id);

    if (existingIndex >= 0) {
      const existing = draft.items[existingIndex];
      const newQty = existing.quantity + qty;
      const taxAmount = calculateTaxAmount(newQty, existing.unitPrice, existing.discountAmount, existing.taxRateValue, existing.taxRateType);
      const total = calculateLineTotal(newQty, existing.unitPrice, existing.discountAmount, taxAmount);
      draft.updateItem(existingIndex, { quantity: newQty, taxAmount, total });
    } else {
      const ps = selectedPS;
      const resolved = getResolvedPrice(selectedProduct);
      const unitPrice = resolved.unitPrice;
      const tax = getTaxRate(selectedProduct.taxRateId);
      const taxRateValue = tax ? tax.taxRate : 0;
      const taxRateType = (tax?.calculationType as 'percentage' | 'fixed') || 'percentage';

      // Apply pricing rules
      const pricingRules = pricingCfg?.pricing_rules ?? [];
      const ruleResult = applyPricingRules(unitPrice, {
        productId: selectedProduct.id,
        productSku: selectedProduct.sku,
        productCategoryId: selectedProduct.categoryId,
        productTags: [],
        clientId: draft.clientId,
        clientName: draft.clientName,
        clientType: null,
        clientTags: [],
        quantity: qty,
        invoiceTags: [],
      }, pricingRules);

      const finalPrice = ruleResult.finalPrice;
      const discountFromRules = ruleResult.totalRuleDiscount * qty;
      const taxAmount = calculateTaxAmount(qty, finalPrice, 0, taxRateValue, taxRateType);
      const total = calculateLineTotal(qty, finalPrice, 0, taxAmount);

      draft.addItem({
        productId: selectedProduct.id,
        productName: selectedProduct.name,
        productThumbUrl: selectedProduct.thumbUrl,
        sku: selectedProduct.sku,
        description: selectedProduct.description,
        quantity: qty,
        unitPrice: finalPrice,
        baseUnitPrice: selectedProduct.basePrice,
        costPrice: ps?.cost ?? selectedProduct.baseCost,
        discountAmount: ruleResult.appliedRules.length > 0 ? round2(discountFromRules) : 0,
        taxAmount,
        taxRate: taxRateValue,
        taxRateId: selectedProduct.taxRateId,
        taxRateValue,
        taxRateType,
        manualDiscountType: null,
        manualDiscountValue: 0,
        total,
        priceListId: null,
        sourcePriceListId: resolved.sourcePriceListId,
        hasListPrice: resolved.hasListPrice,
        appliedRulesJson: ruleResult.appliedRules.length > 0 ? JSON.stringify(ruleResult.appliedRules) : null,
      });
    }

    setQtyModalVisible(false);
    setSelectedProduct(null);
    setSelectedPS(null);
  };


  const isAlreadyAdded = (productId: string) => {
    return draft.items.some((item) => item.productId === productId);
  };

  return (
    <View style={s.stepContainer}>
      <SearchField
        value={search}
        onChangeText={setSearch}
        placeholder={t('createInvoice.searchProducts')}
        onScanPress={() => setScannerVisible(true)}
      />
      <View style={s.listSpacer} />

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={s.productList}
        renderItem={({ item }) => {
          const ps = getProductStoreInfo(item.id);
          const { unitPrice } = getResolvedPrice(item);
          const displayPrice = getPriceWithTax(unitPrice, item);
          const added = isAlreadyAdded(item.id);

          return (
            <TouchableOpacity
              style={[s.productCard, added && s.productCardAdded]}
              onPress={() => handleTapProduct(item)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`${t('createInvoice.addProducts')} ${item.name}`}
            >
              <Image source={item.thumbUrl ? { uri: item.thumbUrl } : PLACEHOLDER_IMAGE} style={s.productCardImage} />
              <View style={s.productCardInfo}>
                <Text style={s.productCardName} numberOfLines={2}>
                  {item.name}
                </Text>
                <View style={s.productCardMeta}>
                  {item.sku && <Text style={s.productCardSku} numberOfLines={1}>{item.sku}</Text>}
                  {ps && !item.isService && (
                    <Text style={[s.productCardStock, ps.quantity <= 0 && s.outOfStockText]} numberOfLines={1}>
                      {t('createInvoice.stockLabel', { count: ps.quantity })}
                    </Text>
                  )}
                </View>
                {added && <Text style={s.addedBadgeText}>{'\u2713 '}{t('createInvoice.added')}</Text>}
              </View>
              <Text style={s.productCardPrice} numberOfLines={1}>{formatCurrency(displayPrice)}</Text>
              <View style={[s.addAction, added && s.addActionAdded]}>
                <PlusIcon color={added ? colors.primaryText : colors.text} size={18} />
              </View>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <View style={s.emptySmall}>
            <Text style={s.emptySmallText}>{t('createInvoice.noProductsFound')}</Text>
          </View>
        }
      />

      {/* Quantity sheet: name, price, stock and stepper stay visible without scrolling */}
      <BottomSheet
        visible={qtyModalVisible}
        onClose={() => setQtyModalVisible(false)}
        title={selectedProduct?.name ?? ''}
        footer={
          <TouchableOpacity style={s.modalAddButton} onPress={handleAddItem} accessibilityRole="button">
            <Text style={s.modalAddText}>{t('createInvoice.addToInvoice')}</Text>
          </TouchableOpacity>
        }
      >
        <View style={s.sheetProductRow}>
          {selectedProduct && (
            <Image source={selectedProduct.thumbUrl ? { uri: selectedProduct.thumbUrl } : PLACEHOLDER_IMAGE} style={s.modalProductImage} />
          )}
          <View style={s.flexShrink}>
            <Text style={s.modalPrice}>
              {t('createInvoice.price', { amount: formatCurrency(selectedProduct ? getPriceWithTax(getResolvedPrice(selectedProduct).unitPrice, selectedProduct) : 0) })}
            </Text>
            {selectedPS && !selectedProduct?.isService && (
              <Text style={s.modalSubtitle}>{t('createInvoice.available', { count: selectedPS.quantity })}</Text>
            )}
          </View>
        </View>

        <Text style={s.modalLabel}>{t('createInvoice.quantity')}</Text>
        <View style={s.qtyRow}>
          <TouchableOpacity
            style={s.qtyButton}
            onPress={() => {
              const v = Math.max(1, parseInt(quantity, 10) - 1);
              setQuantity(String(isNaN(v) ? 1 : v));
            }}
            accessibilityRole="button"
            accessibilityLabel="-"
          >
            <MinusIcon color={colors.text} />
          </TouchableOpacity>
          <TextInput
            style={s.qtyInput}
            value={quantity}
            onChangeText={setQuantity}
            keyboardType="number-pad"
            textAlign="center"
            selectTextOnFocus
            accessibilityLabel={t('createInvoice.quantity')}
          />
          <TouchableOpacity
            style={s.qtyButton}
            onPress={() => {
              const v = parseInt(quantity, 10) + 1;
              setQuantity(String(isNaN(v) ? 1 : v));
            }}
            accessibilityRole="button"
            accessibilityLabel="+"
          >
            <PlusIcon color={colors.text} />
          </TouchableOpacity>
        </View>
      </BottomSheet>

      <BarcodeScannerModal
        visible={scannerVisible}
        onClose={() => setScannerVisible(false)}
        onScanned={(value) => setSearch(value)}
      />

    </View>
  );
}

// ---------- Step 2: Review ----------

function ReviewStep() {
  const draft = useInvoiceDraftStore();
  const { store } = useAuthStore();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  const invoiceCfg = useConfigStore((st) => st.config?.invoices);
  const pricingCfg = useConfigStore((st) => st.config?.pricing);
  const accountingCfg = useConfigStore((st) => st.config?.accounting);
  const { canApplyDeepDiscount } = useFeatureAccess();
  const taxInclusive = accountingCfg?.tax_inclusive_pricing ?? false;
  const discountApprovalThreshold = invoiceCfg?.discount_approval_threshold ?? null;
  const DUE_DAY_OPTIONS = [15, 30, 45, 60, 90] as const;
  const [selectedDueDays, setSelectedDueDays] = useState<number | null>(null);
  const [editingDiscountIndex, setEditingDiscountIndex] = useState<number | null>(null);
  const [customDiscountValue, setCustomDiscountValue] = useState('');
  const discountEnabled = invoiceCfg?.discount_enabled ?? false;
  const discountType = (invoiceCfg?.discount_type ?? 'percentage') as 'percentage' | 'fixed';
  const predefinedRates = invoiceCfg?.predefined_discount_rates ?? [];
  const discountAppliesTo = (invoiceCfg?.discount_applies_to ?? 'listing_price') as 'listing_price' | 'base_price';

  // Price list picker state
  const [plPickerVisible, setPlPickerVisible] = useState(false);
  const [itemPlPickerIndex, setItemPlPickerIndex] = useState<number | null>(null);
  const [allPriceLists, setAllPriceLists] = useState<PriceList[]>([]);
  const [allPriceListProducts, setAllPriceListProducts] = useState<PriceListProduct[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productStores, setProductStores] = useState<ProductStore[]>([]);
  const storeId = store?.id ?? '';

  const invoiceLayerEnabled = (pricingCfg?.invoice_layer_enabled ?? false) || allPriceLists.length > 0;
  const lineItemLayerEnabled = pricingCfg?.line_item_layer_enabled ?? false;

  useEffect(() => {
    const plSub = database.get<PriceList>('price_lists').query(Q.where('is_active', true)).observe().subscribe(setAllPriceLists);
    const plpSub = database.get<PriceListProduct>('price_list_products').query().observe().subscribe(setAllPriceListProducts);
    const prodSub = database.get<Product>('products').query(Q.where('is_active', true)).observe().subscribe(setProducts);
    const psSub = database.get<ProductStore>('product_stores').query().observe().subscribe(setProductStores);
    return () => {
      plSub.unsubscribe();
      plpSub.unsubscribe();
      prodSub.unsubscribe();
      psSub.unsubscribe();
    };
  }, []);

  const priceListInfos: PriceListInfo[] = useMemo(
    () => allPriceLists.map((pl) => ({
      id: pl.id,
      discount_type: pl.discountType as 'percentage' | 'fixed',
      default_discount: pl.defaultDiscount,
      is_default: pl.isDefault,
    })),
    [allPriceLists]
  );

  const priceListProductInfos: PriceListProductInfo[] = useMemo(
    () => allPriceListProducts.map((plp) => ({
      price_list_id: plp.priceListId,
      product_id: plp.productId,
      store_id: plp.storeId || null,
      price: plp.price,
    })),
    [allPriceListProducts]
  );

  const layerConfig = useMemo(() => ({
    invoice_layer_enabled: invoiceLayerEnabled,
    line_item_layer_enabled: pricingCfg?.line_item_layer_enabled ?? false,
  }), [invoiceLayerEnabled, pricingCfg]);

  const selectedInvoicePL = allPriceLists.find((pl) => pl.id === draft.invoicePriceListId);

  const handleSelectInvoicePriceList = (plId: string | null, cleared?: boolean) => {
    draft.setInvoicePriceList(plId, cleared);
    setPlPickerVisible(false);

    // Recalculate all existing items with new invoice-level price list
    if (draft.items.length > 0) {
      recalculateAllItems(plId, cleared);
    }
  };

  const recalculateAllItems = (newInvoicePlId: string | null, cleared?: boolean) => {
    const pricingRules = pricingCfg?.pricing_rules ?? [];

    for (let i = 0; i < draft.items.length; i++) {
      const item = draft.items[i];
      const product = products.find((p) => p.id === item.productId);
      if (!product) continue;

      const ps = productStores.find((psi) => psi.productId === product.id && psi.storeId === storeId);

      // The effective PL for this item: item-level override > invoice-level
      const effectiveItemPL = item.priceListId ?? null;

      const resolved = resolvePrice(
        product.basePrice,
        product.id,
        storeId,
        ps?.price ?? null,
        newInvoicePlId ?? null,
        effectiveItemPL,
        draft.clientPriceListId,
        layerConfig,
        priceListInfos,
        priceListProductInfos,
        cleared ?? draft.invoicePriceListCleared
      );

      const ruleResult = applyPricingRules(resolved.unitPrice, {
        productId: item.productId,
        productSku: item.sku,
        productCategoryId: product.categoryId,
        productTags: [],
        clientId: draft.clientId,
        clientName: draft.clientName,
        clientType: null,
        clientTags: [],
        quantity: item.quantity,
        invoiceTags: [],
      }, pricingRules);

      const finalPrice = ruleResult.finalPrice;
      const taxAmount = calculateTaxAmount(item.quantity, finalPrice, 0, item.taxRateValue, item.taxRateType);
      const total = calculateLineTotal(item.quantity, finalPrice, 0, taxAmount);

      draft.updateItem(i, {
        unitPrice: finalPrice,
        discountAmount: 0,
        manualDiscountType: null,
        manualDiscountValue: 0,
        taxAmount,
        total,
        sourcePriceListId: resolved.sourcePriceListId,
        hasListPrice: resolved.hasListPrice,
        appliedRulesJson: ruleResult.appliedRules.length > 0 ? JSON.stringify(ruleResult.appliedRules) : null,
      });
    }
  };

  const handleSelectItemPriceList = (index: number, plId: string | null) => {
    const item = draft.items[index];
    const product = products.find((p) => p.id === item.productId);
    if (!product) {
      setItemPlPickerIndex(null);
      return;
    }

    // Update the item's price list
    draft.setItemPriceList(index, plId);

    const psi = productStores.find((ps) => ps.productId === product.id && ps.storeId === storeId);
    const resolved = resolvePrice(
      product.basePrice,
      product.id,
      storeId,
      psi?.price ?? null,
      draft.invoicePriceListId,
      plId,
      draft.clientPriceListId,
      layerConfig,
      priceListInfos,
      priceListProductInfos,
      draft.invoicePriceListCleared
    );

    const pricingRules = pricingCfg?.pricing_rules ?? [];
    const ruleResult = applyPricingRules(resolved.unitPrice, {
      productId: item.productId,
      productSku: item.sku,
      productCategoryId: product.categoryId,
      productTags: [],
      clientId: draft.clientId,
      clientName: draft.clientName,
      clientType: null,
      clientTags: [],
      quantity: item.quantity,
      invoiceTags: [],
    }, pricingRules);

    const finalPrice = ruleResult.finalPrice;
    const taxAmount = calculateTaxAmount(item.quantity, finalPrice, 0, item.taxRateValue, item.taxRateType);
    const total = calculateLineTotal(item.quantity, finalPrice, 0, taxAmount);

    draft.updateItem(index, {
      unitPrice: finalPrice,
      priceListId: plId,
      discountAmount: 0,
      manualDiscountType: null,
      manualDiscountValue: 0,
      taxAmount,
      total,
      sourcePriceListId: resolved.sourcePriceListId,
      hasListPrice: resolved.hasListPrice,
      appliedRulesJson: ruleResult.appliedRules.length > 0 ? JSON.stringify(ruleResult.appliedRules) : null,
    });

    setItemPlPickerIndex(null);
  };

  const getItemPriceListName = (item: typeof draft.items[0]): string | null => {
    if (!item.priceListId) return null;
    const pl = allPriceLists.find((p) => p.id === item.priceListId);
    return pl?.name ?? null;
  };

  const isManualDiscountAllowed = (item: typeof draft.items[0]) => {
    const priceWasModified = item.hasListPrice || (item.appliedRulesJson !== null && item.appliedRulesJson !== '[]');
    return canApplyManualDiscount(discountEnabled, discountAppliesTo, priceWasModified);
  };

  const handleRemoveItem = (index: number) => {
    Alert.alert(t('createInvoice.removeItem'), t('createInvoice.removeItemConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.remove'),
        style: 'destructive',
        onPress: () => draft.removeItem(index)
      }
    ]);
  };

  const recalcLine = (index: number, qty: number, manualType: 'percentage' | 'fixed' | null, manualValue: number) => {
    const item = draft.items[index];
    const discountAmt = calculateDiscountAmount(qty, item.unitPrice, manualType, manualValue, taxInclusive, item.taxRateValue);
    const { discountAmount: cappedDiscountAmt, belowCost } = getEffectiveDiscountAmount(qty, item.unitPrice, discountAmt, item.costPrice, canApplyDeepDiscount);
    const taxAmount = calculateTaxAmount(qty, item.unitPrice, cappedDiscountAmt, item.taxRateValue, item.taxRateType);
    const total = calculateLineTotal(qty, item.unitPrice, cappedDiscountAmt, taxAmount);
    draft.updateItem(index, {
      quantity: qty,
      discountAmount: cappedDiscountAmt,
      manualDiscountType: manualType,
      manualDiscountValue: manualValue,
      taxAmount,
      total,
      belowCost
    });
  };

  const handleChangeQty = (index: number, delta: number) => {
    const item = draft.items[index];
    const newQty = Math.max(1, item.quantity + delta);
    recalcLine(index, newQty, item.manualDiscountType, item.manualDiscountValue);
  };

  const handleToggleDiscount = (index: number, rate: number) => {
    const item = draft.items[index];
    const isActive = item.manualDiscountType === discountType && item.manualDiscountValue === rate;
    if (isActive) {
      // Remove discount
      recalcLine(index, item.quantity, null, 0);
    } else {
      // Apply discount
      recalcLine(index, item.quantity, discountType, rate);
    }
    setEditingDiscountIndex(null);
    setCustomDiscountValue('');
  };

  const handleApplyCustomDiscount = (index: number) => {
    const val = parseFloat(customDiscountValue);
    if (isNaN(val) || val <= 0) return;
    const item = draft.items[index];
    recalcLine(index, item.quantity, discountType, val);
    setEditingDiscountIndex(null);
    setCustomDiscountValue('');
  };

  const handleClearDiscount = (index: number) => {
    const item = draft.items[index];
    recalcLine(index, item.quantity, null, 0);
    setEditingDiscountIndex(null);
    setCustomDiscountValue('');
  };

  return (
    <ScrollView style={s.stepContainer} contentContainerStyle={s.reviewContent} keyboardShouldPersistTaps="handled">
      {/* Client + invoice-level price list, compact */}
      <View style={s.reviewClientBanner}>
        <View style={s.reviewBannerRow}>
          <Text style={s.reviewClientLabel}>{t('invoices.client')}</Text>
          <Text style={s.reviewClientName} numberOfLines={1}>{draft.clientName}</Text>
        </View>
        {invoiceLayerEnabled && (
          <TouchableOpacity
            style={[s.reviewBannerRow, s.reviewBannerDivider]}
            onPress={() => setPlPickerVisible(true)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={t('createInvoice.selectPriceList')}
          >
            <Text style={s.reviewClientLabel}>{t('clients.priceList')}</Text>
            <Text style={[s.reviewClientName, s.reviewPriceListValue, !selectedInvoicePL && s.selectFieldPlaceholder]} numberOfLines={1}>
              {selectedInvoicePL ? selectedInvoicePL.name : t('createInvoice.selectPriceList')}
            </Text>
            <Text style={s.selectFieldArrow}>{'\u25BE'}</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Order Items */}
      <View style={s.reviewSection}>
        <Text style={s.reviewLabel}>{t('invoices.items', { count: draft.items.length })}</Text>

        {draft.items.map((item, index) => (
          <View key={index} style={s.reviewItemCard}>
            {/* Top row: image + info + remove */}
            <View style={s.reviewItemHeader}>
              <Image source={item.productThumbUrl ? { uri: item.productThumbUrl } : PLACEHOLDER_IMAGE} style={s.reviewItemImage} />
              <View style={s.reviewItemMeta}>
                <Text style={s.reviewItemName} numberOfLines={2}>
                  {item.productName}
                </Text>
                {item.sku && <Text style={s.reviewItemSku}>SKU: {item.sku}</Text>}
                <Text style={s.reviewItemUnitPrice}>
                  {formatCurrency(item.unitPrice)}
                  {item.taxRate > 0 ? ` + ${item.taxRate}%` : ''}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => handleRemoveItem(index)}
                style={s.reviewRemoveBtn}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel={`${t('common.remove')} ${item.productName}`}
              >
                <TrashIcon color={colors.textMuted} size={16} />
              </TouchableOpacity>
            </View>

            {/* Bottom row: qty stepper + line total */}
            <View style={s.reviewItemFooter}>
              <View style={s.reviewQtyRow}>
                <TouchableOpacity
                  style={s.reviewQtyBtn}
                  onPress={() => handleChangeQty(index, -1)}
                  accessibilityRole="button"
                  accessibilityLabel={`Decrease ${item.productName}`}
                >
                  <Text style={s.reviewQtyBtnText}>−</Text>
                </TouchableOpacity>
                <Text style={s.reviewQtyValue}>{item.quantity}</Text>
                <TouchableOpacity
                  style={s.reviewQtyBtn}
                  onPress={() => handleChangeQty(index, 1)}
                  accessibilityRole="button"
                  accessibilityLabel={`Increase ${item.productName}`}
                >
                  <Text style={s.reviewQtyBtnText}>+</Text>
                </TouchableOpacity>
              </View>
              <Text style={s.reviewItemTotal}>{formatCurrency(item.total)}</Text>
            </View>

            {/* Line-item price list selector */}
            {lineItemLayerEnabled && (
              <TouchableOpacity
                style={[s.selectField, { marginTop: 8 }]}
                onPress={() => setItemPlPickerIndex(index)}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <Text style={[s.selectFieldText, { fontSize: 13 }, !getItemPriceListName(item) && s.selectFieldPlaceholder]}>
                  {getItemPriceListName(item) || (selectedInvoicePL ? selectedInvoicePL.name : t('createInvoice.selectPriceList'))}
                </Text>
                <Text style={s.selectFieldArrow}>{'\u25BE'}</Text>
              </TouchableOpacity>
            )}

            {/* Discount controls */}
            {isManualDiscountAllowed(item) && discountType === 'percentage' && (
              <View style={s.discountRow}>
                {predefinedRates.filter(rate => canApplyDeepDiscount || discountApprovalThreshold === null || rate <= discountApprovalThreshold).map((rate) => {
                  const isActive = item.manualDiscountType === 'percentage' && item.manualDiscountValue === rate;
                  return (
                    <TouchableOpacity
                      key={rate}
                      style={[s.discountChip, isActive && s.discountChipActive]}
                      onPress={() => handleToggleDiscount(index, rate)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isActive }}
                    >
                      <Text style={[s.discountChipText, isActive && s.discountChipTextActive]}>{`${rate}%`}</Text>
                    </TouchableOpacity>
                  );
                })}
                {item.discountAmount > 0 && (
                  <TouchableOpacity
                    onPress={() => handleClearDiscount(index)}
                    style={s.discountClearBtn}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel={t('createInvoice.clearDiscount')}
                  >
                    <Text style={s.discountApplied}>−{formatCurrency(item.discountAmount)} ×</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
            {isManualDiscountAllowed(item) && discountType === 'fixed' && (
              <View style={s.discountRow}>
                {editingDiscountIndex === index ? (
                  <View style={s.customDiscountRow}>
                    <TextInput
                      style={s.customDiscountInput}
                      value={customDiscountValue}
                      onChangeText={setCustomDiscountValue}
                      keyboardType="numeric"
                      placeholder="$"
                      placeholderTextColor={colors.placeholder}
                      autoFocus
                      returnKeyType="done"
                      onSubmitEditing={() => handleApplyCustomDiscount(index)}
                    />
                    <TouchableOpacity style={s.customDiscountApplyBtn} onPress={() => handleApplyCustomDiscount(index)} accessibilityRole="button">
                      <Text style={s.customDiscountApplyText}>OK</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={s.customDiscountCancelBtn}
                      onPress={() => {
                        setEditingDiscountIndex(null);
                        setCustomDiscountValue('');
                      }}
                      accessibilityRole="button"
                    >
                      <Text style={s.customDiscountCancelText}>×</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={[s.discountChip, item.discountAmount > 0 && s.discountChipActive]}
                    onPress={() => {
                      setEditingDiscountIndex(index);
                      setCustomDiscountValue(item.manualDiscountValue > 0 ? String(item.manualDiscountValue) : '');
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={t('invoices.discount')}
                  >
                    <Text style={[s.discountChipText, item.discountAmount > 0 && s.discountChipTextActive]}>
                      {item.discountAmount > 0 ? formatCurrency(item.manualDiscountValue) : t('invoices.discount')}
                    </Text>
                  </TouchableOpacity>
                )}
                {item.discountAmount > 0 && (
                  <TouchableOpacity
                    onPress={() => handleClearDiscount(index)}
                    style={s.discountClearBtn}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel={t('createInvoice.clearDiscount')}
                  >
                    <Text style={s.discountApplied}>−{formatCurrency(item.discountAmount)} ×</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
            {!discountEnabled && item.discountAmount > 0 && (
              <Text style={s.discountApplied}>
                −{formatCurrency(item.discountAmount)} {t('invoices.discount').toLowerCase()}
              </Text>
            )}
            {item.belowCost && (
              <View style={s.belowCostBadge}>
                <Text style={s.belowCostText}>⚠️ {t('invoices.belowCostWarning')}</Text>
              </View>
            )}
          </View>
        ))}
      </View>

      {/* Totals Summary Card */}
      <View style={s.totalsCard}>
        <View style={s.totalLine}>
          <Text style={s.totalLineLabel}>{t('invoices.subtotal')}</Text>
          <Text style={s.totalLineValue}>{formatCurrency(draft.subtotal)}</Text>
        </View>
        {draft.discountAmount > 0 && (
          <View style={s.totalLine}>
            <Text style={s.totalLineLabel}>{t('invoices.discount')}</Text>
            <Text style={[s.totalLineValue, s.discountValue]}>−{formatCurrency(draft.discountAmount)}</Text>
          </View>
        )}
        <View style={s.totalLine}>
          <Text style={s.totalLineLabel}>{t('invoices.tax')}</Text>
          <Text style={s.totalLineValue}>{formatCurrency(draft.taxAmount)}</Text>
        </View>
        <View style={[s.totalLine, s.grandTotalLine]}>
          <Text style={s.grandTotalLabel}>{t('invoices.total')}</Text>
          <Text style={s.grandTotalValue}>{formatCurrency(draft.total)}</Text>
        </View>
      </View>

      {/* Payment Type */}
      <View style={s.reviewSection}>
        <Text style={s.reviewLabel}>{t('createInvoice.paymentType')}</Text>
        <View style={s.paymentToggle}>
          <TouchableOpacity
            style={[s.paymentOption, draft.paymentType === 'cash' && s.paymentOptionActive]}
            onPress={() => draft.setPaymentType('cash')}
            accessibilityRole="radio"
            accessibilityState={{ selected: draft.paymentType === 'cash' }}
          >
            <Text style={[s.paymentOptionText, draft.paymentType === 'cash' && s.paymentOptionTextActive]}>{t('invoices.cash')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.paymentOption, draft.paymentType === 'credit' && s.paymentOptionActive]}
            onPress={() => draft.setPaymentType('credit')}
            accessibilityRole="radio"
            accessibilityState={{ selected: draft.paymentType === 'credit' }}
          >
            <Text style={[s.paymentOptionText, draft.paymentType === 'credit' && s.paymentOptionTextActive]}>{t('invoices.credit')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Due Days (credit only) */}
      {draft.paymentType === 'credit' && (
        <View style={s.reviewSection}>
          <Text style={s.reviewLabel}>{t('createInvoice.dueDaysLabel')}</Text>
          <View style={s.dueDaysRow}>
            {DUE_DAY_OPTIONS.map((days) => {
              const isSelected = selectedDueDays === days;
              return (
                <TouchableOpacity
                  key={days}
                  style={[s.dueDayChip, isSelected && s.dueDayChipSelected]}
                  onPress={() => {
                    setSelectedDueDays(days);
                    const due = new Date();
                    due.setDate(due.getDate() + days);
                    const yyyy = due.getFullYear();
                    const mm = String(due.getMonth() + 1).padStart(2, '0');
                    const dd = String(due.getDate()).padStart(2, '0');
                    draft.setDueDate(`${yyyy}-${mm}-${dd}`);
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={[s.dueDayChipText, isSelected && s.dueDayChipTextSelected]}>
                    {days} {t('createInvoice.days')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {/* Notes */}
      <View style={s.reviewSection}>
        <Text style={s.reviewLabel}>{t('createInvoice.notesOptional')}</Text>
        <TextInput
          style={[s.input, s.textArea]}
          placeholder={t('createInvoice.notesPlaceholder')}
          placeholderTextColor={colors.placeholder}
          value={draft.notes || ''}
          onChangeText={(text) => draft.setNotes(text || null)}
          multiline
          numberOfLines={3}
          textAlignVertical="top"
          accessibilityLabel={t('invoices.notes')}
        />
      </View>

      {/* Invoice Price List Picker Modal */}
      <Modal visible={plPickerVisible} transparent animationType="fade" onRequestClose={() => setPlPickerVisible(false)}>
        <View style={s.modalOverlay}>
          <View style={s.pickerModalContent}>
            <Text style={s.modalTitle}>{t('createInvoice.selectPriceList')}</Text>
            <FlatList
              data={allPriceLists}
              keyExtractor={(item) => item.id}
              style={s.pickerList}
              renderItem={({ item }) => {
                const selected = draft.invoicePriceListId === item.id;
                return (
                  <TouchableOpacity
                    style={[s.pickerItem, selected && s.pickerItemSelected]}
                    onPress={() => handleSelectInvoicePriceList(item.id)}
                    activeOpacity={0.7}
                  >
                    <Text style={[s.pickerItemText, selected && s.pickerItemTextSelected]}>{item.name}</Text>
                    {selected && <Text style={s.pickerCheck}>{'\u2713'}</Text>}
                  </TouchableOpacity>
                );
              }}
            />
            {/* "Detalle" / Clear option */}
            {draft.invoicePriceListId && (
              <TouchableOpacity
                style={[s.pickerItem, { borderTopWidth: 1, borderTopColor: colors.border }]}
                onPress={() => handleSelectInvoicePriceList(null, true)}
                activeOpacity={0.7}
              >
                <Text style={[s.pickerItemText, { color: colors.danger }]}>{t('createInvoice.clearPriceList')}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={s.pickerCancelBtn} onPress={() => setPlPickerVisible(false)}>
              <Text style={s.modalCancelText}>{t('common.cancel')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Line Item Price List Picker Modal */}
      <Modal visible={itemPlPickerIndex !== null} transparent animationType="fade" onRequestClose={() => setItemPlPickerIndex(null)}>
        <View style={s.modalOverlay}>
          <View style={s.pickerModalContent}>
            <Text style={s.modalTitle}>{t('createInvoice.selectPriceList')}</Text>
            {itemPlPickerIndex !== null && (
              <Text style={[s.modalSubtitle, { marginBottom: 8 }]}>{draft.items[itemPlPickerIndex]?.productName}</Text>
            )}
            <FlatList
              data={allPriceLists}
              keyExtractor={(pl) => pl.id}
              style={s.pickerList}
              renderItem={({ item: pl }) => {
                const currentItemPL = itemPlPickerIndex !== null ? draft.items[itemPlPickerIndex]?.priceListId : null;
                const selected = currentItemPL === pl.id;
                return (
                  <TouchableOpacity
                    style={[s.pickerItem, selected && s.pickerItemSelected]}
                    onPress={() => itemPlPickerIndex !== null && handleSelectItemPriceList(itemPlPickerIndex, pl.id)}
                    activeOpacity={0.7}
                  >
                    <Text style={[s.pickerItemText, selected && s.pickerItemTextSelected]}>{pl.name}</Text>
                    {selected && <Text style={s.pickerCheck}>{'\u2713'}</Text>}
                  </TouchableOpacity>
                );
              }}
            />
            {/* Inherit from invoice level (clear item override) */}
            {itemPlPickerIndex !== null && draft.items[itemPlPickerIndex]?.priceListId && (
              <TouchableOpacity
                style={[s.pickerItem, { borderTopWidth: 1, borderTopColor: colors.border }]}
                onPress={() => itemPlPickerIndex !== null && handleSelectItemPriceList(itemPlPickerIndex, null)}
                activeOpacity={0.7}
              >
                <Text style={[s.pickerItemText, { color: colors.textSecondary }]}>
                  {selectedInvoicePL ? `↑ ${selectedInvoicePL.name}` : t('createInvoice.clearPriceList')}
                </Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={s.pickerCancelBtn} onPress={() => setItemPlPickerIndex(null)}>
              <Text style={s.modalCancelText}>{t('common.cancel')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

// ---------- Step 3: Confirm ----------

function ConfirmStep({ onSave, onCancel, isSaving }: { onSave: () => void; onCancel: () => void; isSaving: boolean }) {
  const draft = useInvoiceDraftStore();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  const { canInvoice, canQuote } = useFeatureAccess();
  const paymentsCfg = useConfigStore((st) => st.config?.payments);
  const showPaymentSection = draft.paymentType === 'cash' && draft.documentType === 'invoice' && paymentsCfg && paymentsCfg.methods.length > 0;
  const [methodPickerVisible, setMethodPickerVisible] = useState(false);
  const [accountPickerVisible, setAccountPickerVisible] = useState(false);

  // Auto-select defaults when payment section becomes visible
  useEffect(() => {
    if (!showPaymentSection || !paymentsCfg) return;
    if (!draft.paymentMethod && paymentsCfg.methods.length > 0) {
      draft.setPaymentMethod(paymentsCfg.methods[0].value);
    }
  }, [showPaymentSection]);

  // Auto-select account based on payment method
  useEffect(() => {
    if (!showPaymentSection || !paymentsCfg || !draft.paymentMethod) return;
    const isCash = draft.paymentMethod === 'cash';
    const isBank = draft.paymentMethod === 'bank_transfer';
    const autoAccount = paymentsCfg.accounts.find((a) =>
      isCash ? a.is_cash_account : isBank ? a.is_bank_account : false
    );
    if (autoAccount) {
      draft.setPaymentAccountId(autoAccount.id);
    } else if (!draft.paymentAccountId && paymentsCfg.accounts.length > 0) {
      draft.setPaymentAccountId(paymentsCfg.accounts[0].id);
    }
  }, [draft.paymentMethod, showPaymentSection]);

  const selectedMethodLabel = paymentsCfg?.methods.find((m) => m.value === draft.paymentMethod)?.label;
  const selectedAccountLabel = paymentsCfg?.accounts.find((a) => a.id === draft.paymentAccountId)?.label;

  return (
    <ScrollView style={s.stepContainer} contentContainerStyle={s.confirmContent} keyboardShouldPersistTaps="handled">

      {/* Document Type Toggle — only show if not editing and both features enabled */}
      {!draft.editingInvoiceId && canInvoice && canQuote && (
        <View style={s.reviewSection}>
          <Text style={s.reviewLabel}>{t('createInvoice.documentType')}</Text>
          <View style={s.paymentToggle}>
            <TouchableOpacity
              style={[s.paymentOption, draft.documentType === 'invoice' && s.paymentOptionActive]}
              onPress={() => draft.setDocumentType('invoice')}
              accessibilityRole="radio"
              accessibilityState={{ selected: draft.documentType === 'invoice' }}
            >
              <Text style={[s.paymentOptionText, draft.documentType === 'invoice' && s.paymentOptionTextActive]}>
                {t('createInvoice.invoiceType')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.paymentOption, draft.documentType === 'quote' && s.paymentOptionActive]}
              onPress={() => draft.setDocumentType('quote')}
              accessibilityRole="radio"
              accessibilityState={{ selected: draft.documentType === 'quote' }}
            >
              <Text style={[s.paymentOptionText, draft.documentType === 'quote' && s.paymentOptionTextActive]}>{t('createInvoice.quoteType')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <View style={s.confirmCard}>
        <View style={s.confirmRow}>
          <Text style={s.confirmLabel}>{t('invoices.client')}</Text>
          <Text style={s.confirmValue}>{draft.clientName}</Text>
        </View>

        <View style={s.confirmRow}>
          <Text style={s.confirmLabel}>{t('invoices.items', { count: draft.items.length })}</Text>
          <Text style={s.confirmValue}>{draft.items.length}</Text>
        </View>

        {draft.documentType === 'invoice' && (
          <View style={s.confirmRow}>
            <Text style={s.confirmLabel}>{t('createInvoice.payment')}</Text>
            <Text style={s.confirmValue}>{draft.paymentType === 'cash' ? t('invoices.cash') : t('invoices.credit')}</Text>
          </View>
        )}

        {draft.documentType === 'invoice' && draft.paymentType === 'credit' && draft.dueDate && (
          <View style={s.confirmRow}>
            <Text style={s.confirmLabel}>{t('createInvoice.dueDateLabel')}</Text>
            <Text style={s.confirmValue}>{draft.dueDate}</Text>
          </View>
        )}
      </View>

      {/* Payment Method & Account (cash invoices only) */}
      {showPaymentSection && paymentsCfg && (
        <View style={s.paymentSection}>
          <View style={s.reviewSection}>
            <Text style={s.reviewLabel}>{t('createInvoice.paymentMethod')}</Text>
            <TouchableOpacity style={s.selectField} onPress={() => setMethodPickerVisible(true)} activeOpacity={0.7} accessibilityRole="button">
              <Text style={[s.selectFieldText, !selectedMethodLabel && s.selectFieldPlaceholder]}>
                {selectedMethodLabel || t('createInvoice.paymentMethod')}
              </Text>
              <Text style={s.selectFieldArrow}>{'\u25BE'}</Text>
            </TouchableOpacity>
          </View>

          <View style={s.reviewSection}>
            <Text style={s.reviewLabel}>{t('createInvoice.paymentAccount')}</Text>
            <TouchableOpacity style={s.selectField} onPress={() => setAccountPickerVisible(true)} activeOpacity={0.7} accessibilityRole="button">
              <Text style={[s.selectFieldText, !selectedAccountLabel && s.selectFieldPlaceholder]}>
                {selectedAccountLabel || t('createInvoice.paymentAccount')}
              </Text>
              <Text style={s.selectFieldArrow}>{'\u25BE'}</Text>
            </TouchableOpacity>
          </View>

          {draft.paymentMethod && draft.paymentMethod !== 'cash' && (
            <View style={s.reviewSection}>
              <Text style={s.reviewLabel}>{t('createInvoice.referenceNumber')}</Text>
              <TextInput
                style={s.input}
                placeholder={t('createInvoice.referencePlaceholder')}
                placeholderTextColor={colors.placeholder}
                value={draft.referenceNumber || ''}
                onChangeText={(text) => draft.setReferenceNumber(text || null)}
                accessibilityLabel={t('createInvoice.referenceNumber')}
              />
            </View>
          )}

          {draft.paymentMethod === 'cash' && (
            <View style={s.reviewSection}>
              <Text style={s.reviewLabel}>{t('createInvoice.cashTendered')}</Text>
              <TextInput
                style={s.input}
                value={draft.cashTendered > 0 ? String(draft.cashTendered) : ''}
                onChangeText={(text) => draft.setCashTendered(parseFloat(text) || 0)}
                keyboardType="numeric"
                accessibilityLabel={t('createInvoice.cashTendered')}
              />
            </View>
          )}
        </View>
      )}

      <View style={s.totalsCard}>
        <View style={s.totalLine}>
          <Text style={s.totalLineLabel}>{t('invoices.subtotal')}</Text>
          <Text style={s.totalLineValue}>{formatCurrency(draft.subtotal)}</Text>
        </View>
        {draft.discountAmount > 0 && (
          <View style={s.totalLine}>
            <Text style={s.totalLineLabel}>{t('invoices.discount')}</Text>
            <Text style={[s.totalLineValue, s.discountValue]}>−{formatCurrency(draft.discountAmount)}</Text>
          </View>
        )}
        <View style={s.totalLine}>
          <Text style={s.totalLineLabel}>{t('invoices.tax')}</Text>
          <Text style={s.totalLineValue}>{formatCurrency(draft.taxAmount)}</Text>
        </View>
        <View style={[s.totalLine, s.grandTotalLine]}>
          <Text style={s.grandTotalLabel}>{t('invoices.total')}</Text>
          <Text style={s.grandTotalValue}>{formatCurrency(draft.total)}</Text>
        </View>
        {draft.documentType === 'invoice' && draft.paymentType === 'cash' && draft.cashTendered > 0 && (
          <>
            <View style={s.totalLine}>
              <Text style={s.totalLineLabel}>{t('createInvoice.cashTendered')}</Text>
              <Text style={s.totalLineValue}>{formatCurrency(draft.cashTendered)}</Text>
            </View>
            <View style={s.totalLine}>
              <Text style={s.totalLineLabel}>{t('invoices.balance')}</Text>
              <Text style={s.totalLineValue}>{formatCurrency(draft.cashTendered - draft.total)}</Text>
            </View>
          </>
        )}
      </View>

      {/* Payment Method Picker Modal */}
      <Modal visible={methodPickerVisible} transparent animationType="fade" onRequestClose={() => setMethodPickerVisible(false)}>
        <View style={s.modalOverlay}>
          <View style={s.pickerModalContent}>
            <Text style={s.modalTitle}>{t('createInvoice.paymentMethod')}</Text>
            <FlatList
              data={paymentsCfg?.methods ?? []}
              keyExtractor={(item) => item.value}
              style={s.pickerList}
              renderItem={({ item }) => {
                const selected = draft.paymentMethod === item.value;
                return (
                  <TouchableOpacity
                    style={[s.pickerItem, selected && s.pickerItemSelected]}
                    onPress={() => {
                      draft.setPaymentMethod(item.value);
                      setMethodPickerVisible(false);
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={[s.pickerItemText, selected && s.pickerItemTextSelected]}>{item.label}</Text>
                    {selected && <Text style={s.pickerCheck}>{'\u2713'}</Text>}
                  </TouchableOpacity>
                );
              }}
            />
            <TouchableOpacity style={s.pickerCancelBtn} onPress={() => setMethodPickerVisible(false)}>
              <Text style={s.modalCancelText}>{t('common.cancel')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Payment Account Picker Modal */}
      <Modal visible={accountPickerVisible} transparent animationType="fade" onRequestClose={() => setAccountPickerVisible(false)}>
        <View style={s.modalOverlay}>
          <View style={s.pickerModalContent}>
            <Text style={s.modalTitle}>{t('createInvoice.paymentAccount')}</Text>
            <FlatList
              data={paymentsCfg?.accounts ?? []}
              keyExtractor={(item) => item.id}
              style={s.pickerList}
              renderItem={({ item }) => {
                const selected = draft.paymentAccountId === item.id;
                return (
                  <TouchableOpacity
                    style={[s.pickerItem, selected && s.pickerItemSelected]}
                    onPress={() => {
                      draft.setPaymentAccountId(item.id);
                      setAccountPickerVisible(false);
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={[s.pickerItemText, selected && s.pickerItemTextSelected]}>{item.label}</Text>
                    {selected && <Text style={s.pickerCheck}>{'\u2713'}</Text>}
                  </TouchableOpacity>
                );
              }}
            />
            <TouchableOpacity style={s.pickerCancelBtn} onPress={() => setAccountPickerVisible(false)}>
              <Text style={s.modalCancelText}>{t('common.cancel')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

// ---------- Main Create Screen ----------

export default function CreateInvoiceScreen() {
  const router = useRouter();
  const draft = useInvoiceDraftStore();
  const authStore = useAuthStore();
  const { t } = useTranslation();
  const { isConnected } = useNetworkStatus();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { canInvoice, canQuote, canApplyDeepDiscount } = useFeatureAccess();
  const [isSaving, setIsSaving] = useState(false);
  const insets = useSafeAreaInsets();
  // Set after a new document is saved; shows the success screen with next actions
  const [saved, setSaved] = useState<{ id: string; type: 'invoice' | 'quote'; number: string; doc: ShareableDocument; phone: string | null } | null>(null);

  const { clientId: preselectedClientId } = useLocalSearchParams<{ clientId?: string }>();

  // Reset draft when mounting fresh (not editing)
  useEffect(() => {
    if (!draft.editingInvoiceId) {
      draft.reset();
      // Default to quote if user can't create invoices
      if (!canInvoice && canQuote) {
        draft.setDocumentType('quote');
      }
      // Started from a client's page: preselect them (same calls as the client step)
      if (preselectedClientId) {
        database.get<Client>('clients').find(preselectedClientId)
          .then((client) => {
            const d = useInvoiceDraftStore.getState();
            d.setClient(client.id, client.name, client.priceListId, client.salesmanId);
            if (client.priceListId) {
              d.setInvoicePriceList(client.priceListId);
            }
            d.setStep(1);
          })
          .catch(() => {
            // client gone; stay on the client step
          });
      }
    }
  }, []);

  const handleSave = async () => {
    if (draft.items.length === 0) return;
    setIsSaving(true);
    const editingId = draft.editingInvoiceId;

    try {
      let savedId = '';
      let savedType = 'invoice' as string;
      let savedNumber = '';

      await database.write(async () => {
        if (editingId) {
          // Edit mode: update existing invoice
          const editPaymentData = draft.paymentType === 'cash' && draft.paymentMethod && draft.paymentAccountId
            ? JSON.stringify({
                method: draft.paymentMethod,
                account_id: draft.paymentAccountId,
                amount: draft.total,
                payment_date: toISODate(),
                reference_number: draft.referenceNumber || null,
                cash_tendered: draft.cashTendered || 0,
              })
            : null;

          const existing = await database.get<Invoice>('invoices').find(editingId);
          await existing.update((inv: any) => {
            inv.clientId = draft.clientId;
            inv.paymentType = draft.paymentType;
            inv.dueDate = draft.dueDate;
            inv.subtotal = draft.subtotal;
            inv.taxAmount = draft.taxAmount;
            inv.discountAmount = draft.discountAmount;
            inv.total = draft.total;
            inv.balance = draft.total;
            inv.notes = draft.notes;
            inv.salesmanId = draft.salesmanId;
            inv.isLocal = true;
            inv.syncErrorJson = null;
            inv.paymentJson = editPaymentData;
            inv.priceListId = draft.invoicePriceListId;
          });

          // Delete old items and create new ones
          const oldItems = await database.get<InvoiceItem>('invoice_items').query(Q.where('invoice_id', editingId)).fetch();
          for (const oldItem of oldItems) {
            await oldItem.markAsDeleted();
          }

          for (const item of draft.items) {
            await database.get<InvoiceItem>('invoice_items').create((ii: any) => {
              ii.invoiceId = editingId;
              ii.productId = item.productId;
              ii.sku = item.sku;
              ii.description = item.description;
              ii.quantity = item.quantity;
              ii.unitPrice = item.unitPrice;
              ii.baseUnitPrice = item.baseUnitPrice;
              ii.costPrice = item.costPrice;
              ii.discountAmount = item.discountAmount;
              ii.taxAmount = item.taxAmount;
              ii.total = item.total;
              ii.taxRateId = item.taxRateId;
              ii.taxRateValue = item.taxRateValue;
              ii.taxRateType = item.taxRateType;
              ii.manualDiscountType = item.manualDiscountType;
              ii.manualDiscountValue = item.manualDiscountValue;
              ii.appliedRulesJson = item.appliedRulesJson;
              ii.priceListId = item.priceListId;
            });
          }

          savedId = editingId;
          savedType = 'invoice';
        } else if (draft.documentType === 'quote') {
          // Create mode: new quote
          const now = new Date();
          const draftNumber = `Cotización-${now.getFullYear()}-${String(now.getDate()).padStart(2, '0')}${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;

          const quote = await database.get<Quote>('quotes').create((q: any) => {
            q.quoteNumber = draftNumber;
            q.clientId = draft.clientId;
            q.storeId = authStore.store?.id ?? '';
            q.status = 'draft';
            q.issueDate = toISODate();
            q.expiryDate = draft.dueDate;
            q.subtotal = draft.subtotal;
            q.taxAmount = draft.taxAmount;
            q.total = draft.total;
            q.notes = draft.notes;
            q.isLocal = true;
            q.serverCreatedAt = Date.now();
          });

          for (const item of draft.items) {
            await database.get<QuoteItem>('quote_items').create((qi: any) => {
              qi.quoteId = quote.id;
              qi.productId = item.productId;
              qi.sku = item.sku;
              qi.description = item.description;
              qi.quantity = item.quantity;
              qi.unitPrice = item.unitPrice;
              qi.discountAmount = item.discountAmount;
              qi.taxAmount = item.taxAmount;
              qi.total = item.total;
            });
          }

          savedId = quote.id;
          savedType = 'quote';
          savedNumber = quote.quoteNumber ?? '';
        } else {
          // Create mode: new invoice
          const now = new Date();
          const draftNumber = `Borrador-${now.getFullYear()}-${String(now.getDate()).padStart(2, '0')}${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;

          const paymentData = draft.paymentType === 'cash' && draft.paymentMethod && draft.paymentAccountId
            ? JSON.stringify({
                method: draft.paymentMethod,
                account_id: draft.paymentAccountId,
                amount: draft.total,
                payment_date: toISODate(),
                reference_number: draft.referenceNumber || null,
                cash_tendered: draft.cashTendered || 0,
              })
            : null;

          const invoice = await database.get<Invoice>('invoices').create((inv: any) => {
            inv.invoiceNumber = draftNumber;
            inv.clientId = draft.clientId;
            inv.storeId = authStore.store?.id ?? '';
            inv.status = 'draft';
            inv.paymentType = draft.paymentType;
            inv.issueDate = toISODate();
            inv.dueDate = draft.dueDate;
            inv.subtotal = draft.subtotal;
            inv.taxAmount = draft.taxAmount;
            inv.discountAmount = draft.discountAmount;
            inv.total = draft.total;
            inv.balance = draft.total;
            inv.notes = draft.notes;
            inv.salesmanId = draft.salesmanId;
            inv.isLocal = true;
            inv.paymentJson = paymentData;
            inv.priceListId = draft.invoicePriceListId;
            inv.serverCreatedAt = Date.now();
          });

          for (const item of draft.items) {
            await database.get<InvoiceItem>('invoice_items').create((ii: any) => {
              ii.invoiceId = invoice.id;
              ii.productId = item.productId;
              ii.sku = item.sku;
              ii.description = item.description;
              ii.quantity = item.quantity;
              ii.unitPrice = item.unitPrice;
              ii.baseUnitPrice = item.baseUnitPrice;
              ii.costPrice = item.costPrice;
              ii.discountAmount = item.discountAmount;
              ii.taxAmount = item.taxAmount;
              ii.total = item.total;
              ii.taxRateId = item.taxRateId;
              ii.taxRateValue = item.taxRateValue;
              ii.taxRateType = item.taxRateType;
              ii.manualDiscountType = item.manualDiscountType;
              ii.manualDiscountValue = item.manualDiscountValue;
              ii.appliedRulesJson = item.appliedRulesJson;
              ii.priceListId = item.priceListId;
            });
          }

          savedId = invoice.id;
          savedType = 'invoice';
          savedNumber = draftNumber;
        }
      });

      // Snapshot what the success screen needs before the draft is cleared
      const snapshot: ShareableDocument = {
        title: `${savedType === 'quote' ? t('createInvoice.quoteType') : t('invoices.invoice')} ${savedNumber}`.trim(),
        clientName: draft.clientName ?? undefined,
        issueDate: toISODate(),
        dueDate: draft.dueDate,
        items: draft.items.map((i) => ({ name: i.productName, quantity: i.quantity, total: i.total })),
        total: draft.total,
        totalLabel: t('invoices.total'),
      };
      let clientPhone: string | null = null;
      if (!editingId && draft.clientId) {
        try {
          const client = await database.get<Client>('clients').find(draft.clientId);
          clientPhone = client.phone ?? null;
        } catch {
          // client not found locally; WhatsApp falls back to the contact picker
        }
      }

      draft.reset();
      showToast(t('common.success'), 'success');
      if (isConnected) {
        runSync().catch((e) => console.warn('[sync] post-save sync failed:', e.message));
      }
      if (!editingId) {
        setSaved({ id: savedId, type: savedType as 'invoice' | 'quote', number: savedNumber, doc: snapshot, phone: clientPhone });
        return;
      }
      if (savedType === 'quote') {
        router.replace(`/(tabs)/invoices/quote/${savedId}`);
      } else {
        router.replace(`/(tabs)/invoices/${savedId}`);
      }
    } catch (error) {
      if (__DEV__) console.warn('Failed to save invoice:', error);
      Alert.alert(t('common.error'), draft.documentType === 'quote' ? t('createInvoice.saveQuoteFailed') : t('createInvoice.saveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    Alert.alert(t('createInvoice.discardTitle'), t('createInvoice.discardMessage'), [
      { text: t('createInvoice.keepEditing'), style: 'cancel' },
      {
        text: t('common.discard'),
        style: 'destructive',
        onPress: () => {
          draft.reset();
          router.back();
        }
      }
    ]);
  };

  const canGoNext = () => {
    switch (draft.step) {
      case 0:
        return !!draft.clientId;
      case 1:
        return draft.items.length > 0;
      case 2:
        if (draft.items.length === 0) return false;
        if (draft.paymentType === 'credit' && !draft.dueDate) return false;
        return true;
      default:
        return true;
    }
  };

  const handleNext = () => {
    if (draft.step === 2) {
      const invoiceCfg = useConfigStore.getState().config?.invoices;
      const threshold = invoiceCfg?.discount_approval_threshold;
      if (threshold !== undefined && threshold !== null && !canApplyDeepDiscount) {
        for (const item of draft.items) {
          if (item.discountAmount > 0) {
            const lineSubtotal = item.quantity * item.unitPrice;
            if (lineSubtotal > 0) {
              const effectivePercent = (item.discountAmount / lineSubtotal) * 100;
              if (effectivePercent > threshold + 0.001) {
                Alert.alert(
                  t('common.validation') || 'Validación',
                  t('invoices.discountExceedsThreshold', {
                    productName: item.productName,
                    effective: effectivePercent.toFixed(1),
                    threshold: String(threshold),
                  })
                );
                return;
              }
            }
          }
        }
      }
    }
    draft.nextStep();
  };

  const viewSaved = () => {
    if (!saved) return;
    if (saved.type === 'quote') {
      router.replace(`/(tabs)/invoices/quote/${saved.id}`);
    } else {
      router.replace(`/(tabs)/invoices/${saved.id}`);
    }
  };

  const reviewTotal = formatCurrency(draft.total);
  const isQuote = draft.documentType === 'quote';

  const renderBottomBar = () => {
    let label = t('common.next');
    let onPress = handleNext;
    let disabled = !canGoNext();
    if (draft.step === 1) {
      label = t('createInvoice.reviewWithTotal', { total: reviewTotal });
    } else if (draft.step === 2) {
      label = isQuote
        ? t('createInvoice.confirmQuoteWithTotal', { total: reviewTotal })
        : t('createInvoice.confirmWithTotal', { total: reviewTotal });
    } else if (draft.step === 3) {
      label = isSaving ? t('common.saving') : t('createInvoice.save');
      onPress = handleSave;
      disabled = isSaving || draft.items.length === 0;
    }

    return (
      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {/* Mini-cart: visible once products are added */}
        {draft.step === 1 && draft.items.length > 0 && (
          <View style={styles.miniCart}>
            <Text style={styles.miniCartText}>{t('createInvoice.itemCount', { count: draft.items.length })}</Text>
            <Text style={styles.miniCartTotal}>{reviewTotal}</Text>
          </View>
        )}
        <View style={styles.bottomBarRow}>
          {draft.step > 0 && (
            <TouchableOpacity style={styles.barBackButton} onPress={draft.prevStep} accessibilityRole="button" accessibilityLabel={t('common.back')}>
              <Text style={styles.backButtonText}>{t('common.back')}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={[styles.barPrimaryButton, disabled && styles.nextButtonDisabled]}
            onPress={onPress}
            disabled={disabled}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={label}
          >
            <Text style={styles.nextButtonText} numberOfLines={1} adjustsFontSizeToFit>{label}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  if (saved) {
    return (
      <View style={styles.flex}>
        <Stack.Screen options={{ title: saved.number || t('createInvoice.title'), headerLeft: () => null, gestureEnabled: false }} />
        <View style={[styles.successContainer, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.successCard}>
            <View style={styles.successCheck}>
              <Text style={styles.successCheckText}>{'\u2713'}</Text>
            </View>
            <Text style={styles.successTitle}>{saved.type === 'quote' ? t('invoices.quoteCreated') : t('invoices.created')}</Text>
            {!!saved.number && <Text style={styles.successNumber}>{saved.number}</Text>}
            {!!saved.doc.clientName && <Text style={styles.successNumber}>{saved.doc.clientName}</Text>}
            <Text style={styles.successTotal}>{formatCurrency(saved.doc.total)}</Text>
            <Text style={styles.successHint}>{t('invoices.createdHint')}</Text>
          </View>
          <View style={styles.successActions}>
            <TouchableOpacity style={styles.barPrimaryButton} onPress={() => sendDocumentByWhatsApp(saved.doc, saved.phone)} accessibilityRole="button">
              <Text style={styles.nextButtonText}>{t('invoices.sendWhatsApp')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={() => shareDocument(saved.doc)} accessibilityRole="button">
              <Text style={styles.secondaryButtonText}>{t('invoices.shareSummary')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={viewSaved} accessibilityRole="button">
              <Text style={styles.secondaryButtonText}>{saved.type === 'quote' ? t('invoices.viewQuote') : t('invoices.viewInvoice')}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.textButton} onPress={() => router.back()} accessibilityRole="button">
              <Text style={styles.textButtonText}>{t('invoices.done')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  const renderStep = () => {
    switch (draft.step) {
      case 0:
        return <SelectClientStep />;
      case 1:
        return <AddProductsStep />;
      case 2:
        return <ReviewStep />;
      case 3:
        return <ConfirmStep onSave={handleSave} onCancel={handleCancel} isSaving={isSaving} />;
      default:
        return null;
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.flex}>
        <Stack.Screen
          options={{
            title: draft.editingInvoiceId
              ? t('invoices.editInvoice')
              : !canInvoice && canQuote
                ? t('createInvoice.newQuoteTitle')
                : t('createInvoice.title'),
            headerLeft: () => (
              <TouchableOpacity
                onPress={() => {
                  if (draft.step > 0 || draft.items.length > 0) {
                    const discardTitle = draft.documentType === 'quote' ? t('createInvoice.discardQuoteTitle') : t('createInvoice.discardTitle');
                    Alert.alert(discardTitle, t('createInvoice.discardMessage'), [
                      { text: t('createInvoice.keepEditing'), style: 'cancel' },
                      {
                        text: t('common.discard'),
                        style: 'destructive',
                        onPress: () => {
                          draft.reset();
                          router.back();
                        }
                      }
                    ]);
                  } else {
                    router.back();
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={t('common.cancel')}
              >
                <Text style={styles.cancelButton}>{t('common.cancel')}</Text>
              </TouchableOpacity>
            )
          }}
        />

        <StepIndicator currentStep={draft.step} />

        {renderStep()}

        {renderBottomBar()}
      </View>
    </KeyboardAvoidingView>
  );
}

// ---------- Styles ----------

const createStyles = (c: Colors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
      backgroundColor: c.bgSecondary
    },
    cancelButton: {
      fontSize: 16,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.danger,
      paddingLeft: 4
    },
    stepContainer: {
      flex: 1,
      paddingHorizontal: 16,
      paddingTop: 12
    },
    stepHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 12,
      marginBottom: 8
    },
    stepTitle: {
      fontSize: 20,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.text,
      marginBottom: 12,
      letterSpacing: -0.8
    },
    quickCreateButton: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      backgroundColor: c.badge,
      borderRadius: 8
    },
    quickCreateText: {
      fontSize: 13,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.primary
    },
    searchInput: {
      backgroundColor: c.bgSecondary,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 16,
      paddingVertical: 12,
      fontSize: 15,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.text,
      marginBottom: 12
    },
    selectedBanner: {
      backgroundColor: c.badge,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 8,
      marginBottom: 12
    },
    selectedBannerText: {
      fontSize: 14,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.statusActive
    },
    clientList: {
      paddingBottom: 16
    },
    clientCard: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 64,
      paddingVertical: 10,
      paddingHorizontal: 4,
      borderBottomWidth: 1,
      borderBottomColor: c.borderLight
    },
    clientCardSelected: {
      backgroundColor: c.badge,
      borderRadius: 14,
      paddingHorizontal: 10,
      borderBottomColor: 'transparent'
    },
    clientAvatar: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: c.primary,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 12
    },
    clientAvatarText: {
      fontSize: 14,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.primaryText
    },
    clientInfo: {
      flex: 1,
      minWidth: 0
    },
    clientCardName: {
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text,
      marginBottom: 2
    },
    clientCardDetail: {
      fontSize: 13,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textSecondary
    },
    checkmark: {
      fontSize: 20,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.primary,
      marginLeft: 8
    },
    itemsSummary: {
      backgroundColor: c.badge,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 8,
      marginBottom: 12
    },
    itemsSummaryText: {
      fontSize: 14,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.primary,
      textAlign: 'center'
    },
    productList: {
      gap: 8,
      paddingBottom: 16
    },
    productCard: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 72,
      backgroundColor: c.card,
      borderRadius: 20,
      paddingVertical: 10,
      paddingHorizontal: 12,
      gap: 10,
      borderWidth: 1,
      borderColor: c.border
    },
    productCardAdded: {
      borderWidth: 2,
      borderColor: c.statusActive,
      backgroundColor: c.badge
    },
    productCardImage: {
      width: 48,
      height: 48,
      borderRadius: 14,
      backgroundColor: c.bgSecondary
    },
    productCardInfo: {
      flex: 1,
      minWidth: 0,
      gap: 2
    },
    productCardName: {
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text,
      marginBottom: 2
    },
    productCardSku: {
      fontSize: 12,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      flexShrink: 1
    },
    productCardMeta: {
      flexDirection: 'row',
      gap: 10,
      alignItems: 'center'
    },
    productCardPrice: {
      fontSize: 15,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.primary
    },
    productCardStock: {
      fontSize: 12,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textSecondary
    },
    outOfStockText: {
      color: c.danger
    },
    addedBadge: {
      backgroundColor: c.badge,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 20,
      marginLeft: 8
    },
    addedBadgeText: {
      fontSize: 11,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.statusActive,
      letterSpacing: 0.66
    },
    emptySmall: {
      alignItems: 'center',
      paddingVertical: 40
    },
    emptySmallText: {
      fontSize: 14,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted
    },

    // Quantity Modal
    modalOverlay: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 32
    },
    modalContent: {
      backgroundColor: c.card,
      borderRadius: 20,
      padding: 24,
      width: '100%',
      maxWidth: 360,
      borderWidth: 1,
      borderColor: c.border
    },
    modalProductImage: {
      width: 56,
      height: 56,
      borderRadius: 14,
      backgroundColor: c.bgSecondary
    },
    modalTitle: {
      fontSize: 14,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text,
      marginBottom: 4,
      textAlign: 'center' as const
    },
    modalSubtitle: {
      fontSize: 13,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textSecondary,
      marginBottom: 4
    },
    modalPrice: {
      fontSize: 16,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.primary,
      marginBottom: 2
    },
    modalLabel: {
      fontSize: 11,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.88,
      marginBottom: 8
    },
    qtyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginBottom: 16
    },
    qtyButton: {
      width: 44,
      height: 44,
      borderRadius: 14,
      backgroundColor: c.bgSecondary,
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: c.border
    },
    qtyButtonText: {
      fontSize: 22,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.textSecondary
    },
    qtyInput: {
      flex: 1,
      backgroundColor: c.bg,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      paddingVertical: 10,
      paddingHorizontal: 16,
      fontSize: 18,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text
    },
    modalActions: {
      flexDirection: 'row',
      gap: 12
    },
    modalCancelButton: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: 18,
      backgroundColor: c.bgSecondary,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: c.border
    },
    modalCancelText: {
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.textSecondary
    },
    modalAddButton: {
      height: 56,
      borderRadius: 18,
      backgroundColor: c.primary,
      alignItems: 'center',
      justifyContent: 'center'
    },
    modalAddText: {
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.primaryText
    },

    // Review Step
    reviewContent: {
      paddingBottom: 32
    },
    reviewClientBanner: {
      backgroundColor: c.card,
      borderRadius: 14,
      paddingHorizontal: 14,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: c.border
    },
    reviewClientLabel: {
      fontSize: 13,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textSecondary,
      marginRight: 8
    },
    reviewClientName: {
      fontSize: 15,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.text,
      flex: 1
    },
    reviewSection: {
      marginBottom: 16
    },
    reviewLabel: {
      fontSize: 11,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.88,
      marginBottom: 10
    },
    reviewItemCard: {
      backgroundColor: c.card,
      borderRadius: 20,
      padding: 12,
      marginBottom: 8,
      borderWidth: 1,
      borderColor: c.border
    },
    reviewItemHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start'
    },
    reviewItemImage: {
      width: 44,
      height: 44,
      borderRadius: 14,
      backgroundColor: c.bgSecondary
    },
    reviewItemMeta: {
      flex: 1,
      marginLeft: 12,
      marginRight: 8
    },
    reviewItemName: {
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text,
      marginBottom: 2
    },
    reviewItemSku: {
      fontSize: 12,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      marginBottom: 2
    },
    reviewItemUnitPrice: {
      fontSize: 13,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textSecondary
    },
    reviewRemoveBtn: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: c.bgSecondary,
      alignItems: 'center',
      justifyContent: 'center'
    },
    reviewRemoveText: {
      fontSize: 18,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.textMuted,
      lineHeight: 20
    },
    reviewItemFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 8,
      paddingTop: 8,
      borderTopWidth: 1,
      borderTopColor: c.borderLight
    },
    reviewQtyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.bgSecondary,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.border
    },
    reviewQtyBtn: {
      width: 40,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center'
    },
    reviewQtyBtnText: {
      fontSize: 18,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text
    },
    reviewQtyValue: {
      fontSize: 15,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.text,
      minWidth: 32,
      textAlign: 'center',
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderColor: c.border,
      paddingVertical: 6
    },
    reviewItemTotal: {
      fontSize: 17,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.text
    },
    discountRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 6,
      marginTop: 10,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: c.borderLight
    },
    discountChip: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 20,
      backgroundColor: c.bgSecondary,
      borderWidth: 1,
      borderColor: c.border
    },
    discountChipActive: {
      backgroundColor: c.primary,
      borderColor: c.primary
    },
    discountChipText: {
      fontSize: 12,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.textSecondary
    },
    discountChipTextActive: {
      color: c.primaryText
    },
    discountApplied: {
      fontSize: 12,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.danger
    },
    belowCostBadge: {
      marginTop: 6,
      paddingVertical: 4,
      paddingHorizontal: 8,
      borderRadius: 4,
      backgroundColor: c.danger + '20',
      alignSelf: 'flex-start'
    },
    belowCostText: {
      fontSize: 11,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.danger
    },
    customDiscountRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4
    },
    customDiscountInput: {
      width: 56,
      height: 30,
      borderRadius: 15,
      borderWidth: 1,
      borderColor: c.primary,
      backgroundColor: c.bgSecondary,
      paddingHorizontal: 8,
      fontSize: 12,
      fontFamily: 'DMSans_600SemiBold',
      color: c.text,
      textAlign: 'center'
    },
    customDiscountApplyBtn: {
      height: 30,
      paddingHorizontal: 10,
      borderRadius: 15,
      backgroundColor: c.primary,
      alignItems: 'center',
      justifyContent: 'center'
    },
    customDiscountApplyText: {
      fontSize: 12,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.primaryText
    },
    customDiscountCancelBtn: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: c.bgSecondary,
      alignItems: 'center',
      justifyContent: 'center'
    },
    customDiscountCancelText: {
      fontSize: 16,
      color: c.textSecondary
    },
    discountClearBtn: {
      marginLeft: 2
    },
    paymentToggle: {
      flexDirection: 'row',
      gap: 12
    },
    paymentOption: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: 18,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center'
    },
    paymentOptionActive: {
      backgroundColor: c.primary,
      borderColor: c.primary
    },
    paymentOptionText: {
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.textSecondary
    },
    paymentOptionTextActive: {
      color: c.primaryText
    },
    input: {
      backgroundColor: c.bgSecondary,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 16,
      paddingVertical: 12,
      fontSize: 15,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.text
    },
    textArea: {
      minHeight: 80,
      paddingTop: 12
    },
    helperText: {
      fontSize: 12,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      marginTop: 4
    },
    dueDaysRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginTop: 4
    },
    dueDayChip: {
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.card
    },
    dueDayChipSelected: {
      backgroundColor: c.primary,
      borderColor: c.primary
    },
    dueDayChipText: {
      fontSize: 14,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.text
    },
    dueDayChipTextSelected: {
      color: c.primaryText
    },
    totalsCard: {
      backgroundColor: c.card,
      borderRadius: 20,
      padding: 16,
      marginBottom: 16,
      borderWidth: 1,
      borderColor: c.border
    },
    totalLine: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 8
    },
    totalLineLabel: {
      fontSize: 14,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textSecondary
    },
    totalLineValue: {
      fontSize: 14,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.text
    },
    discountValue: {
      color: c.danger
    },
    grandTotalLine: {
      marginTop: 4,
      paddingTop: 12,
      borderTopWidth: 2,
      borderTopColor: c.border
    },
    grandTotalLabel: {
      fontSize: 16,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.text
    },
    grandTotalValue: {
      fontSize: 22,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.primary,
      letterSpacing: -0.88
    },

    // Confirm Step
    confirmContent: {
      paddingBottom: 32
    },
    confirmCard: {
      backgroundColor: c.card,
      borderRadius: 20,
      padding: 20,
      borderWidth: 1,
      borderColor: c.border,
      marginBottom: 16
    },
    confirmDraftNumber: {
      fontSize: 18,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.text,
      marginBottom: 16,
      textAlign: 'center',
      letterSpacing: -0.8
    },
    confirmRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: c.borderLight
    },
    confirmLabel: {
      fontSize: 14,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textSecondary
    },
    confirmValue: {
      fontSize: 14,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.text
    },
    paymentSection: {
      marginBottom: 8
    },
    selectField: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: c.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 16,
      paddingVertical: 14,
      marginTop: 4
    },
    selectFieldText: {
      fontSize: 15,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.text,
      flex: 1
    },
    selectFieldPlaceholder: {
      color: c.placeholder
    },
    selectFieldArrow: {
      fontSize: 14,
      color: c.textMuted,
      marginLeft: 8
    },
    pickerModalContent: {
      backgroundColor: c.card,
      borderRadius: 22,
      padding: 20,
      width: '85%',
      maxHeight: '60%'
    },
    pickerList: {
      marginTop: 12,
      marginBottom: 12
    },
    pickerItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 14,
      paddingHorizontal: 12,
      borderRadius: 12,
      marginBottom: 4
    },
    pickerItemSelected: {
      backgroundColor: c.badge
    },
    pickerItemText: {
      fontSize: 15,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.text,
      flex: 1
    },
    pickerItemTextSelected: {
      color: c.primary,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600'
    },
    pickerCheck: {
      fontSize: 16,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.primary,
      marginLeft: 8
    },
    pickerCancelBtn: {
      alignItems: 'center',
      paddingVertical: 12
    },
    confirmTotalRow: {
      borderBottomWidth: 0,
      marginTop: 4,
      paddingTop: 12,
      borderTopWidth: 2,
      borderTopColor: c.border
    },
    confirmTotalLabel: {
      fontSize: 16,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.text
    },
    confirmTotalValue: {
      fontSize: 22,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.primary,
      letterSpacing: -0.88
    },
    confirmNote: {
      backgroundColor: c.badge,
      borderRadius: 14,
      padding: 16,
      marginBottom: 24
    },
    confirmNoteText: {
      fontSize: 13,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.primary,
      lineHeight: 20,
      textAlign: 'center'
    },
    saveButton: {
      backgroundColor: c.primary,
      borderRadius: 18,
      paddingVertical: 18,
      alignItems: 'center',
      marginTop: 16
    },
    saveButtonDisabled: {
      opacity: 0.5
    },
    saveButtonText: {
      color: c.primaryText,
      fontSize: 16,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600'
    },
    confirmBottomActions: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 16,
      marginTop: 20
    },
    confirmBackBtn: {
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderRadius: 18,
      backgroundColor: c.bgSecondary,
      borderWidth: 1,
      borderColor: c.border
    },
    confirmBackBtnText: {
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.textSecondary
    },
    confirmCancelBtn: {
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderRadius: 18
    },
    confirmCancelBtnText: {
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.danger
    },

    listLabel: {
      fontSize: 11,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.88
    },
    listSpacer: {
      height: 12
    },
    flexShrink: {
      flexShrink: 1
    },
    addAction: {
      width: 36,
      height: 36,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.bgSecondary,
      alignItems: 'center',
      justifyContent: 'center'
    },
    addActionAdded: {
      backgroundColor: c.statusActive,
      borderColor: c.statusActive
    },
    sheetProductRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginBottom: 16
    },
    reviewBannerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12
    },
    reviewBannerDivider: {
      borderTopWidth: 1,
      borderTopColor: c.borderLight
    },
    reviewPriceListValue: {
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      textAlign: 'right',
      marginRight: 8
    },

    // Sticky bottom bar
    bottomBar: {
      paddingHorizontal: 16,
      paddingTop: 10,
      backgroundColor: c.bg,
      borderTopWidth: 1,
      borderTopColor: c.border,
      gap: 8
    },
    miniCart: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center'
    },
    miniCartText: {
      fontSize: 13,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.textSecondary
    },
    miniCartTotal: {
      fontSize: 15,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.text
    },
    bottomBarRow: {
      flexDirection: 'row',
      gap: 10
    },
    barBackButton: {
      height: 56,
      paddingHorizontal: 18,
      borderRadius: 18,
      backgroundColor: c.bgSecondary,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center',
      justifyContent: 'center'
    },
    barPrimaryButton: {
      flex: 1,
      height: 56,
      borderRadius: 18,
      backgroundColor: c.primary,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12
    },

    // Success
    successContainer: {
      flex: 1,
      paddingHorizontal: 16,
      justifyContent: 'center'
    },
    successCard: {
      backgroundColor: c.card,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: c.border,
      padding: 20,
      alignItems: 'center',
      gap: 6
    },
    successCheck: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: c.statusActive,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 8
    },
    successCheckText: {
      fontSize: 26,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.primaryText
    },
    successTitle: {
      fontSize: 20,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.text,
      letterSpacing: -0.8
    },
    successNumber: {
      fontSize: 14,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.textSecondary
    },
    successTotal: {
      fontSize: 28,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.text,
      letterSpacing: -1.12,
      marginTop: 4
    },
    successHint: {
      fontSize: 13,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      textAlign: 'center',
      marginTop: 4
    },
    successActions: {
      gap: 10,
      marginTop: 16
    },
    secondaryButton: {
      height: 56,
      borderRadius: 18,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center',
      justifyContent: 'center'
    },
    secondaryButtonText: {
      fontSize: 16,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text
    },
    textButton: {
      paddingVertical: 14,
      alignItems: 'center'
    },
    textButtonText: {
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.textSecondary
    },

    // Navigation Bar
    navBar: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 28,
      paddingVertical: 12,
      backgroundColor: c.card,
      borderTopWidth: 1,
      borderTopColor: c.border
    },
    backButton: {
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderRadius: 18,
      backgroundColor: c.bgSecondary,
      borderWidth: 1,
      borderColor: c.border
    },
    backButtonText: {
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.textSecondary
    },
    nextButton: {
      paddingHorizontal: 32,
      paddingVertical: 14,
      borderRadius: 18,
      backgroundColor: c.primary
    },
    nextButtonDisabled: {
      opacity: 0.4
    },
    nextButtonText: {
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.primaryText
    }
  });
