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
import { Stack, useRouter } from 'expo-router';
import { database } from '@/db';
import { Q } from '@nozbe/watermelondb';
import { useInvoiceDraftStore } from '@/stores/invoice-draft';
import { useAuthStore } from '@/stores/auth';
import { useConfigStore } from '@/stores/config';
import { formatCurrency, toISODate, calculateTaxAmount, calculateLineTotal, matchesKeywords } from '@/shared/utils';
import { calculateDiscountAmount } from '@/shared/utils/calculations';
import { resolveProductPrice } from '@/shared/utils/calculations';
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

const PLACEHOLDER_IMAGE = require('@/../assets/img/placeholder.png');

// ---------- Step Indicator ----------

function StepIndicator({ currentStep }: { currentStep: number }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const stepStl = useMemo(() => createStepStyles(colors), [colors]);
  const steps = [t('createInvoice.stepClient'), t('createInvoice.stepProducts'), t('createInvoice.stepReview'), t('createInvoice.stepConfirm')];

  return (
    <View style={stepStl.container}>
      {steps.map((label, index) => (
        <View key={label} style={stepStl.stepWrapper}>
          <View style={[stepStl.dot, index <= currentStep && stepStl.dotActive, index < currentStep && stepStl.dotCompleted]}>
            <Text style={[stepStl.dotText, index <= currentStep && stepStl.dotTextActive]}>{index < currentStep ? '\u2713' : String(index + 1)}</Text>
          </View>
          <Text style={[stepStl.label, index <= currentStep && stepStl.labelActive]}>{label}</Text>
          {index < steps.length - 1 && <View style={[stepStl.connector, index < currentStep && stepStl.connectorActive]} />}
        </View>
      ))}
    </View>
  );
}

const createStepStyles = (c: Colors) =>
  StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 16,
      paddingHorizontal: 28,
      backgroundColor: c.card,
      borderBottomWidth: 1,
      borderBottomColor: c.border
    },
    stepWrapper: {
      flexDirection: 'row',
      alignItems: 'center'
    },
    dot: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: c.border,
      justifyContent: 'center',
      alignItems: 'center'
    },
    dotActive: {
      backgroundColor: c.primary
    },
    dotCompleted: {
      backgroundColor: c.statusActive
    },
    dotText: {
      fontSize: 12,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.textMuted
    },
    dotTextActive: {
      color: c.primaryText
    },
    label: {
      fontSize: 11,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.textMuted,
      marginLeft: 4,
      letterSpacing: 0.66
    },
    labelActive: {
      color: c.text
    },
    connector: {
      width: 16,
      height: 2,
      backgroundColor: c.border,
      marginHorizontal: 4
    },
    connectorActive: {
      backgroundColor: c.statusActive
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
    draft.nextStep();
  };

  return (
    <View style={s.stepContainer}>
      <View style={s.stepHeader}>
        <Text style={s.stepTitle}>{t('createInvoice.selectClient')}</Text>
        <TouchableOpacity
          style={s.quickCreateButton}
          onPress={() => router.push('/(tabs)/clients/create')}
          accessibilityRole="button"
          accessibilityLabel={t('createInvoice.newClientQuick')}
        >
          <Text style={s.quickCreateText}>{t('createInvoice.newClientQuick')}</Text>
        </TouchableOpacity>
      </View>

      <TextInput
        style={s.searchInput}
        placeholder={t('createInvoice.searchClients')}
        placeholderTextColor={colors.placeholder}
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        accessibilityLabel={t('createInvoice.searchClients')}
      />

      {draft.clientId && (
        <View style={s.selectedBanner}>
          <Text style={s.selectedBannerText}>{t('createInvoice.selected', { name: draft.clientName ?? '' })}</Text>
        </View>
      )}

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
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
              <Text style={s.clientCardName}>{item.name}</Text>
              {item.phone && <Text style={s.clientCardDetail}>{item.phone}</Text>}
              {item.email && (
                <Text style={s.clientCardDetail} numberOfLines={1}>
                  {item.email}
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
  const [products, setProducts] = useState<Product[]>([]);
  const [productStores, setProductStores] = useState<ProductStore[]>([]);
  const [taxRates, setTaxRates] = useState<TaxRate[]>([]);
  const [priceListProducts, setPriceListProducts] = useState<PriceListProduct[]>([]);
  const [search, setSearch] = useState('');
  const [qtyModalVisible, setQtyModalVisible] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedPS, setSelectedPS] = useState<ProductStore | null>(null);
  const [quantity, setQuantity] = useState('1');

  useEffect(() => {
    const prodSub = database.get<Product>('products').query(Q.where('is_active', true)).observe().subscribe(setProducts);

    const psSub = database.get<ProductStore>('product_stores').query().observe().subscribe(setProductStores);

    const taxSub = database.get<TaxRate>('tax_rates').query().observe().subscribe(setTaxRates);

    return () => {
      prodSub.unsubscribe();
      psSub.unsubscribe();
      taxSub.unsubscribe();
    };
  }, []);

  // Load price list products when we have a client with a price list
  useEffect(() => {
    if (!draft.clientPriceListId) {
      setPriceListProducts([]);
      return;
    }

    const plpSub = database
      .get<PriceListProduct>('price_list_products')
      .query(Q.where('price_list_id', draft.clientPriceListId))
      .observe()
      .subscribe((results) => {
        setPriceListProducts(results);
      });

    return () => plpSub.unsubscribe();
  }, [draft.clientPriceListId]);

  const getProductStoreInfo = (productId: string): ProductStore | undefined => {
    return productStores.find((ps) => ps.productId === productId && ps.storeId === store?.id);
  };

  const getPriceListProduct = (productId: string): PriceListProduct | undefined => {
    return priceListProducts.find((plp) => plp.productId === productId);
  };

  const getTaxRate = (taxRateId: string | null): TaxRate | undefined => {
    if (!taxRateId) return undefined;
    return taxRates.find((tr) => tr.id === taxRateId);
  };

  // Resolve the effective price for a product using the 4-level waterfall
  const getResolvedPrice = (product: Product): { price: number; fromPriceList: boolean } => {
    const ps = getProductStoreInfo(product.id);
    const plp = getPriceListProduct(product.id);
    const result = resolveProductPrice({ base_price: product.basePrice }, ps ? { price: ps.price } : null, plp ? { price: plp.price } : null);
    return result;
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
      const { price: unitPrice } = getResolvedPrice(selectedProduct);
      const tax = getTaxRate(selectedProduct.taxRateId);
      const taxRateValue = tax ? tax.taxRate : 0;
      const taxRateType = (tax?.calculationType as 'percentage' | 'fixed') || 'percentage';

      const taxAmount = calculateTaxAmount(qty, unitPrice, 0, taxRateValue, taxRateType);
      const total = calculateLineTotal(qty, unitPrice, 0, taxAmount);

      draft.addItem({
        productId: selectedProduct.id,
        productName: selectedProduct.name,
        productThumbUrl: selectedProduct.thumbUrl,
        sku: selectedProduct.sku,
        description: selectedProduct.description,
        quantity: qty,
        unitPrice,
        baseUnitPrice: selectedProduct.basePrice,
        costPrice: ps?.cost ?? selectedProduct.baseCost,
        discountAmount: 0,
        taxAmount,
        taxRate: taxRateValue,
        taxRateId: selectedProduct.taxRateId,
        taxRateValue,
        taxRateType,
        manualDiscountType: null,
        manualDiscountValue: 0,
        total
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
      <Text style={s.stepTitle}>{t('createInvoice.addProducts')}</Text>

      {/* Current items summary */}
      {draft.items.length > 0 && (
        <View style={s.itemsSummary}>
          <Text style={s.itemsSummaryText}>
            {t('createInvoice.itemsAdded', { count: draft.items.length })}
            {' \u2022 '}
            {formatCurrency(draft.total)}
          </Text>
        </View>
      )}

      <TextInput
        style={s.searchInput}
        placeholder={t('createInvoice.searchProducts')}
        placeholderTextColor={colors.placeholder}
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        accessibilityLabel={t('createInvoice.searchProducts')}
      />

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.productList}
        renderItem={({ item }) => {
          const ps = getProductStoreInfo(item.id);
          const { price: displayPrice } = getResolvedPrice(item);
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
                <Text style={s.productCardName} numberOfLines={1}>
                  {item.name}
                </Text>
                {item.sku && <Text style={s.productCardSku}>{item.sku}</Text>}
                <View style={s.productCardMeta}>
                  <Text style={s.productCardPrice}>{formatCurrency(displayPrice)}</Text>
                  {ps && !item.isService && (
                    <Text style={[s.productCardStock, ps.quantity <= 0 && s.outOfStockText]}>
                      {t('createInvoice.stockLabel', { count: ps.quantity })}
                    </Text>
                  )}
                </View>
              </View>
              {added && (
                <View style={s.addedBadge}>
                  <Text style={s.addedBadgeText}>{t('createInvoice.added')}</Text>
                </View>
              )}
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={
          <View style={s.emptySmall}>
            <Text style={s.emptySmallText}>{t('createInvoice.noProductsFound')}</Text>
          </View>
        }
      />

      {/* Quantity Modal */}
      <Modal visible={qtyModalVisible} transparent animationType="fade" onRequestClose={() => setQtyModalVisible(false)}>
        <View style={s.modalOverlay}>
          <View style={s.modalContent}>
            {selectedProduct && (
              <Image source={selectedProduct.thumbUrl ? { uri: selectedProduct.thumbUrl } : PLACEHOLDER_IMAGE} style={s.modalProductImage} />
            )}
            <Text style={s.modalTitle}>{selectedProduct?.name}</Text>
            {selectedPS && !selectedProduct?.isService && (
              <Text style={s.modalSubtitle}>{t('createInvoice.available', { count: selectedPS.quantity })}</Text>
            )}
            <Text style={s.modalPrice}>
              {t('createInvoice.price', { amount: formatCurrency(selectedProduct ? getResolvedPrice(selectedProduct).price : 0) })}
            </Text>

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
                <Text style={s.qtyButtonText}>-</Text>
              </TouchableOpacity>
              <TextInput
                style={s.qtyInput}
                value={quantity}
                onChangeText={setQuantity}
                keyboardType="number-pad"
                textAlign="center"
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
                <Text style={s.qtyButtonText}>+</Text>
              </TouchableOpacity>
            </View>

            <View style={s.modalActions}>
              <TouchableOpacity style={s.modalCancelButton} onPress={() => setQtyModalVisible(false)} accessibilityRole="button">
                <Text style={s.modalCancelText}>{t('common.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.modalAddButton} onPress={handleAddItem} accessibilityRole="button">
                <Text style={s.modalAddText}>{t('createInvoice.add')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ---------- Step 2: Review ----------

function ReviewStep() {
  const draft = useInvoiceDraftStore();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  const invoiceCfg = useConfigStore((st) => st.config?.invoices);
  const DUE_DAY_OPTIONS = [15, 30, 45, 60, 90] as const;
  const [selectedDueDays, setSelectedDueDays] = useState<number | null>(null);
  const [editingDiscountIndex, setEditingDiscountIndex] = useState<number | null>(null);
  const [customDiscountValue, setCustomDiscountValue] = useState('');
  const discountEnabled = invoiceCfg?.discount_enabled ?? false;
  const discountType = (invoiceCfg?.discount_type ?? 'percentage') as 'percentage' | 'fixed';
  const predefinedRates = invoiceCfg?.predefined_discount_rates ?? [];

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

  const recalcLine = (index: number, qty: number, discountAmt: number, manualType: 'percentage' | 'fixed' | null, manualValue: number) => {
    const item = draft.items[index];
    const taxAmount = calculateTaxAmount(qty, item.unitPrice, discountAmt, item.taxRateValue, item.taxRateType);
    const total = calculateLineTotal(qty, item.unitPrice, discountAmt, taxAmount);
    draft.updateItem(index, {
      quantity: qty,
      discountAmount: discountAmt,
      manualDiscountType: manualType,
      manualDiscountValue: manualValue,
      taxAmount,
      total
    });
  };

  const handleChangeQty = (index: number, delta: number) => {
    const item = draft.items[index];
    const newQty = Math.max(1, item.quantity + delta);
    const discountAmt = calculateDiscountAmount(newQty, item.unitPrice, item.manualDiscountType, item.manualDiscountValue);
    recalcLine(index, newQty, discountAmt, item.manualDiscountType, item.manualDiscountValue);
  };

  const handleToggleDiscount = (index: number, rate: number) => {
    const item = draft.items[index];
    const isActive = item.manualDiscountType === discountType && item.manualDiscountValue === rate;
    if (isActive) {
      // Remove discount
      recalcLine(index, item.quantity, 0, null, 0);
    } else {
      // Apply discount
      const discountAmt = calculateDiscountAmount(item.quantity, item.unitPrice, discountType, rate);
      recalcLine(index, item.quantity, discountAmt, discountType, rate);
    }
    setEditingDiscountIndex(null);
    setCustomDiscountValue('');
  };

  const handleApplyCustomDiscount = (index: number) => {
    const val = parseFloat(customDiscountValue);
    if (isNaN(val) || val <= 0) return;
    const item = draft.items[index];
    const discountAmt = calculateDiscountAmount(item.quantity, item.unitPrice, discountType, val);
    recalcLine(index, item.quantity, discountAmt, discountType, val);
    setEditingDiscountIndex(null);
    setCustomDiscountValue('');
  };

  const handleClearDiscount = (index: number) => {
    const item = draft.items[index];
    recalcLine(index, item.quantity, 0, null, 0);
    setEditingDiscountIndex(null);
    setCustomDiscountValue('');
  };

  return (
    <ScrollView style={s.stepContainer} contentContainerStyle={s.reviewContent} keyboardShouldPersistTaps="handled">
      {/* Client Banner */}
      <View style={s.reviewClientBanner}>
        <Text style={s.reviewClientLabel}>{t('invoices.client')}</Text>
        <Text style={s.reviewClientName}>{draft.clientName}</Text>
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
                <Text style={s.reviewRemoveText}>×</Text>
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

            {/* Discount controls */}
            {discountEnabled && discountType === 'percentage' && (
              <View style={s.discountRow}>
                {predefinedRates.map((rate) => {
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
            {discountEnabled && discountType === 'fixed' && (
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
      <Text style={s.stepTitle}>{draft.documentType === 'quote' ? t('createInvoice.confirmQuote') : t('createInvoice.confirmInvoice')}</Text>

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
      </View>

      <TouchableOpacity
        style={[s.saveButton, isSaving && s.saveButtonDisabled]}
        onPress={onSave}
        disabled={isSaving}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={t('createInvoice.save')}
      >
        <Text style={s.saveButtonText}>{isSaving ? t('common.saving') : t('createInvoice.save')}</Text>
      </TouchableOpacity>

      <View style={s.confirmBottomActions}>
        <TouchableOpacity style={s.confirmBackBtn} onPress={draft.prevStep} accessibilityRole="button" accessibilityLabel={t('common.back')}>
          <Text style={s.confirmBackBtnText}>{t('common.back')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={s.confirmCancelBtn} onPress={onCancel} accessibilityRole="button" accessibilityLabel={t('common.cancel')}>
          <Text style={s.confirmCancelBtnText}>{t('common.cancel')}</Text>
        </TouchableOpacity>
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
  const { canInvoice, canQuote } = useFeatureAccess();
  const [isSaving, setIsSaving] = useState(false);

  // Reset draft when mounting fresh (not editing)
  useEffect(() => {
    if (!draft.editingInvoiceId) {
      draft.reset();
      // Default to quote if user can't create invoices
      if (!canInvoice && canQuote) {
        draft.setDocumentType('quote');
      }
    }
  }, []);

  const handleSave = async () => {
    if (draft.items.length === 0) return;
    setIsSaving(true);
    const editingId = draft.editingInvoiceId;

    try {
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
            });
          }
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
            });
          }
        }
      });

      draft.reset();
      showToast(t('common.success'), 'success');
      if (isConnected) {
        runSync().catch(() => {});
      }
      router.replace('/(tabs)/invoices');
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

        {/* Navigation Buttons */}
        {draft.step < 3 && (
          <View style={styles.navBar}>
            {draft.step > 0 ? (
              <TouchableOpacity style={styles.backButton} onPress={draft.prevStep} accessibilityRole="button" accessibilityLabel={t('common.back')}>
                <Text style={styles.backButtonText}>{t('common.back')}</Text>
              </TouchableOpacity>
            ) : (
              <View />
            )}
            <TouchableOpacity
              style={[styles.nextButton, !canGoNext() && styles.nextButtonDisabled]}
              onPress={draft.nextStep}
              disabled={!canGoNext()}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={t('common.next')}
            >
              <Text style={styles.nextButtonText}>{t('common.next')}</Text>
            </TouchableOpacity>
          </View>
        )}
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
      paddingHorizontal: 28,
      paddingTop: 16
    },
    stepHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 12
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
      gap: 8,
      paddingBottom: 16
    },
    clientCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.card,
      borderRadius: 22,
      padding: 14,
      borderWidth: 1,
      borderColor: c.border
    },
    clientCardSelected: {
      backgroundColor: c.badge,
      borderWidth: 2,
      borderColor: c.primary
    },
    clientAvatar: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: c.primary,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 12
    },
    clientAvatarText: {
      fontSize: 16,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.primaryText
    },
    clientInfo: {
      flex: 1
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
      backgroundColor: c.card,
      borderRadius: 22,
      padding: 14,
      borderWidth: 1,
      borderColor: c.border
    },
    productCardAdded: {
      borderWidth: 2,
      borderColor: c.statusActive,
      backgroundColor: c.badge
    },
    productCardImage: {
      width: 44,
      height: 44,
      borderRadius: 14,
      backgroundColor: c.bgSecondary,
      marginRight: 12
    },
    productCardInfo: {
      flex: 1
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
      marginBottom: 4
    },
    productCardMeta: {
      flexDirection: 'row',
      gap: 12,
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
      width: 200,
      height: 200,
      borderRadius: 16,
      backgroundColor: c.bgSecondary,
      alignSelf: 'center' as const,
      marginBottom: 12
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
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.primary,
      marginBottom: 20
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
      marginBottom: 24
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
      flex: 1,
      paddingVertical: 14,
      borderRadius: 18,
      backgroundColor: c.primary,
      alignItems: 'center'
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
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.card,
      borderRadius: 14,
      padding: 14,
      marginBottom: 20,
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
      marginBottom: 20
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
      padding: 14,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: c.border
    },
    reviewItemHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start'
    },
    reviewItemImage: {
      width: 56,
      height: 56,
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
      marginTop: 12,
      paddingTop: 12,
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
      width: 36,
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
      marginTop: 8,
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
