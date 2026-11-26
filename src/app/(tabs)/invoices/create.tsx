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
import { formatCurrency, matchesKeywords } from '@/shared/utils';
import { canApplyManualDiscount } from '@/shared/utils/calculations';
import { exceedsDiscountThreshold } from '@/shared/pricing/line_discounts';
import { accountForMethod, accountsForMethod, buildEmbeddedPayment, changeDue, tenderProblem } from '@/shared/utils/payments';
import { addDays, businessDate, daysBetween } from '@/shared/checkout/businessDate';
import { creditRefusal, creditSettings, selectableTerms, type CreditClient } from '@/shared/checkout/credit';
import { allowedSalesman, initialSalesman } from '@/shared/checkout/salesman';
import { defaultInvoiceType, findInvoiceType, postsAccountAtCreation, takesStockAtCreation, typeDefaults } from '@/shared/checkout/invoiceTypes';
import { availableStock, exceedsStock } from '@/shared/checkout/stock';
import { typedBelowCost, typedUnitPrice } from '@/shared/checkout/typedPrice';
import { ITEM_PRICE_LIST_NONE } from '@/shared/pricing/pricing_calculator';
import { cashAccountFor, registerDecision } from '@/shared/checkout/register';
import { useRegisterStore } from '@/stores/register';
import { usePricingEngine } from '@/hooks/usePricingEngine';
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
    // An inactive client cannot be sold to: the push refuses it as client_not_found.
    const sub = database.get<Client>('clients').query(Q.where('is_active', true)).observe().subscribe(setClients);
    return () => sub.unsubscribe();
  }, []);

  // A new sale starts on the client the company preselects (usually "Consumidor Final"), as on
  // the web; the seller can still pick another (contract B §2).
  useEffect(() => {
    if (draft.clientId || draft.editingInvoiceId) return;
    const preselected = clients.find((c) => c.isPreselected) ?? null;
    if (preselected) draft.setClient(preselected.id, preselected.name, preselected.priceListId, preselected.salesmanId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clients]);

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
  const [products, setProducts] = useState<Product[]>([]);
  const [productStores, setProductStores] = useState<ProductStore[]>([]);
  const [search, setSearch] = useState('');
  const [qtyModalVisible, setQtyModalVisible] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedPS, setSelectedPS] = useState<ProductStore | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [scannerVisible, setScannerVisible] = useState(false);
  const storeId = store?.id ?? '';
  const takesStock = useSaleTakesStock();

  useEffect(() => {
    const prodSub = database.get<Product>('products').query(Q.where('is_active', true)).observe().subscribe(setProducts);
    const psSub = database.get<ProductStore>('product_stores').query(Q.where('store_id', storeId)).observe().subscribe(setProductStores);
    return () => {
      prodSub.unsubscribe();
      psSub.unsubscribe();
    };
  }, [storeId]);

  const getProductStoreInfo = (productId: string): ProductStore | undefined => {
    return productStores.find((ps) => ps.productId === productId);
  };

  // One unit at what this draft would charge for it (client, lists, rules), tax included.
  const getDisplayPrice = (product: Product): number => {
    return draft.previewLine(product.id)?.total ?? product.basePrice;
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

    // Available is on hand less reserved, counted across the cart (the line merges).
    const already = draft.items.find((item) => item.productId === selectedProduct.id)?.quantity ?? 0;
    const available = availableStock(selectedPS);
    if (exceedsStock({ wanted: already + qty, available, isService: selectedProduct.isService, takesStock })) {
      Alert.alert(t('common.validation'), t('createInvoice.notEnoughStock', { available: String(available), product: selectedProduct.name }));
      return;
    }

    // Lines of the same product merge; the engine re-prices the whole cart (volume rules included).
    draft.addLine({
      productId: selectedProduct.id,
      productName: selectedProduct.name,
      productThumbUrl: selectedProduct.thumbUrl,
      sku: selectedProduct.sku,
      description: selectedProduct.description,
      quantity: qty,
      basePrice: selectedProduct.basePrice,
    });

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
          const displayPrice = getDisplayPrice(item);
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
                    <Text style={[s.productCardStock, availableStock(ps) <= 0 && s.outOfStockText]} numberOfLines={1}>
                      {t('createInvoice.stockLabel', { count: availableStock(ps) })}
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
              {t('createInvoice.price', { amount: formatCurrency(selectedProduct ? getDisplayPrice(selectedProduct) : 0) })}
            </Text>
            {selectedPS && !selectedProduct?.isService && (
              <Text style={s.modalSubtitle}>{t('createInvoice.available', { count: availableStock(selectedPS) })}</Text>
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

/**
 * Whether this sale takes stock when created: quotes never do, and an invoice does unless its
 * type defers stock to a later step. The push checks stock only then (contract A §6).
 */
function useSaleTakesStock(): boolean {
  const documentType = useInvoiceDraftStore((st) => st.documentType);
  const invoiceTypeId = useInvoiceDraftStore((st) => st.invoiceTypeId);
  const types = useConfigStore((st) => st.config?.invoices?.types);
  if (documentType !== 'invoice') return false;
  return takesStockAtCreation(findInvoiceType(types, invoiceTypeId) ?? defaultInvoiceType(types));
}

/** Units of each cart product this store can still sell, and which products are services. */
function useCartStock(productIds: string[]): Map<string, { available: number; isService: boolean }> {
  const storeId = useAuthStore((st) => st.store?.id ?? '');
  const [rows, setRows] = useState<ProductStore[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const key = [...new Set(productIds)].sort().join(',');
  useEffect(() => {
    const ids = key ? key.split(',') : [];
    if (ids.length === 0) {
      setRows([]);
      setProducts([]);
      return;
    }
    const a = database.get<ProductStore>('product_stores')
      .query(Q.where('store_id', storeId), Q.where('product_id', Q.oneOf(ids))).observe().subscribe(setRows);
    const b = database.get<Product>('products').query(Q.where('id', Q.oneOf(ids))).observe().subscribe(setProducts);
    return () => {
      a.unsubscribe();
      b.unsubscribe();
    };
  }, [key, storeId]);
  return useMemo(() => {
    const map = new Map<string, { available: number; isService: boolean }>();
    for (const p of products) {
      const row = rows.find((r) => r.productId === p.id);
      map.set(p.id, { available: availableStock(row), isService: p.isService });
    }
    return map;
  }, [rows, products]);
}

/** The client on the draft, and the record its credit is read from (its parent, for a contact). */
function useDraftClient(clientId: string | null): { client: Client | null; billing: Client | null } {
  const [client, setClient] = useState<Client | null>(null);
  const [billing, setBilling] = useState<Client | null>(null);
  useEffect(() => {
    if (!clientId) {
      setClient(null);
      return;
    }
    const sub = database.get<Client>('clients').findAndObserve(clientId).subscribe({
      next: setClient,
      error: () => setClient(null),
    });
    return () => sub.unsubscribe();
  }, [clientId]);
  useEffect(() => {
    const parentId = client?.parentId;
    if (!parentId) {
      setBilling(null);
      return;
    }
    const sub = database.get<Client>('clients').findAndObserve(parentId).subscribe({
      next: setBilling,
      error: () => setBilling(null),
    });
    return () => sub.unsubscribe();
  }, [client?.parentId]);
  return { client, billing };
}

/** A line's discount split into what pricing rules took and what the seller typed. */
function discountParts(item: { appliedRulesJson: string | null; discountAmount: number }): {
  rules: number;
  manual: number;
  ruleNames: string[];
} {
  let applied: Array<{ rule_type?: string; rule_name?: string; discount_amount?: number }> = [];
  try {
    applied = item.appliedRulesJson ? JSON.parse(item.appliedRulesJson) : [];
  } catch {
    applied = [];
  }
  const isManual = (type?: string) => type === 'manual_percentage' || type === 'manual_fixed';
  const rules = applied.filter((r) => !isManual(r.rule_type));
  const ruleTotal = rules.reduce((sum, r) => sum + Math.max(Number(r.discount_amount ?? 0), 0), 0);
  // The line's discount is capped at the line and by the cost floor; whatever survives the rules is typed.
  const ruleShare = Math.min(ruleTotal, item.discountAmount);
  return {
    rules: ruleShare,
    manual: Math.max(item.discountAmount - ruleShare, 0),
    ruleNames: rules.filter((r) => Number(r.discount_amount ?? 0) > 0).map((r) => r.rule_name ?? '').filter(Boolean),
  };
}

function toCreditClient(c: Client): CreditClient {
  let address: Record<string, unknown> | null = null;
  try {
    address = c.addressJson ? JSON.parse(c.addressJson) : null;
  } catch {
    address = null;
  }
  return {
    phone: c.phone,
    address,
    creditAllowed: c.creditAllowed,
    creditLimit: c.creditLimit,
    balance: Number(c.balance ?? 0),
  };
}

function ReviewStep() {
  const draft = useInvoiceDraftStore();
  const { store } = useAuthStore();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = useMemo(() => createStyles(colors), [colors]);
  const invoiceCfg = useConfigStore((st) => st.config?.invoices);
  const pricingCfg = useConfigStore((st) => st.config?.pricing);
  const {
    canApplyDeepDiscount, canApplyDiscount, canSetPaymentType, canSetCreditDays, canChangeSalesman,
    canEditInvoicePrice, canEditQuotePrice, canSellBelowCost,
  } = useFeatureAccess();
  const salesmanCfg = useConfigStore((st) => st.config?.salesman);
  const saleTypes = invoiceCfg?.types ?? [];
  const saleType = findInvoiceType(saleTypes, draft.invoiceTypeId) ?? defaultInvoiceType(saleTypes);
  const canEditPrice = draft.documentType === 'quote' ? canEditQuotePrice : canEditInvoicePrice;
  const [salesmanPickerVisible, setSalesmanPickerVisible] = useState(false);
  const takesStock = useSaleTakesStock();
  const cartStock = useCartStock(draft.items.map((item) => item.productId));
  const [editingPriceIndex, setEditingPriceIndex] = useState<number | null>(null);
  const [typedPriceValue, setTypedPriceValue] = useState('');
  const discountApprovalThreshold = invoiceCfg?.discount_approval_threshold ?? null;
  const tenantTimezone = useConfigStore((st) => st.config?.accounting?.timezone ?? null);
  const credit = useMemo(() => creditSettings(invoiceCfg?.credit), [invoiceCfg?.credit]);
  const dueDayOptions = selectableTerms(credit, canSetCreditDays);
  const today = businessDate(new Date(), tenantTimezone);
  const selectedDueDays = draft.dueDate ? daysBetween(today, draft.dueDate) : null;
  const { client: saleClient, billing: billingClient } = useDraftClient(draft.clientId);
  const creditBlock = creditRefusal({
    canSetPaymentType,
    typedName: !!draft.typedClientName,
    accountDeferred: !postsAccountAtCreation(saleType),
    credit,
    client: saleClient ? toCreditClient(saleClient) : null,
    billing: billingClient ? toCreditClient(billingClient) : null,
    total: draft.total,
  });

  // A sale the push would refuse on credit goes back to cash, and a credit sale always has a term.
  useEffect(() => {
    if (draft.paymentType === 'credit' && creditBlock) draft.setPaymentType('cash');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [creditBlock, draft.paymentType]);

  // Picking a sale type fills its defaults (price list, payment type, term), as the web form does;
  // the push files the sale under the type but does not apply them.
  const applySaleType = (id: string) => {
    draft.setInvoiceType(id);
    const defaults = typeDefaults(findInvoiceType(saleTypes, id), canSetPaymentType);
    if (defaults.priceListId) draft.setInvoicePriceList(defaults.priceListId);
    if (defaults.paymentType === 'cash') draft.setPaymentType('cash');
    if (defaults.paymentType === 'credit' && !creditBlock) {
      draft.setPaymentType('credit');
      if (defaults.dueInDays) draft.setDueDate(addDays(today, defaults.dueInDays));
    }
  };

  // A new sale starts on the default type, with its defaults.
  useEffect(() => {
    if (!draft.editingInvoiceId && !draft.invoiceTypeId && saleTypes.length > 0) {
      const initial = defaultInvoiceType(saleTypes);
      if (initial) applySaleType(initial.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saleTypes.length]);

  // The salesman follows the client unless the user may not choose one (contract B §5.4).
  useEffect(() => {
    if (draft.editingInvoiceId) return;
    draft.setSalesmanId(initialSalesman(salesmanCfg, canChangeSalesman, draft.clientSalesmanId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.clientId, salesmanCfg?.enabled, canChangeSalesman]);
  const salesmanName = salesmanCfg?.salesmen.find((m) => m.id === draft.salesmanId)?.name
    ?? (salesmanCfg?.default_for_current_user?.id === draft.salesmanId ? salesmanCfg?.default_for_current_user?.name : null);

  // A typed price is with tax under tax-inclusive pricing, stored net rounded up; below the line's
  // net cost it needs invoices:sell_below_cost. The push checks none of this.
  const applyTypedPrice = (index: number) => {
    const value = parseFloat(typedPriceValue);
    if (isNaN(value) || value <= 0) return;
    const item = draft.items[index];
    const rate = item.taxRateType === 'percentage' ? item.taxRateValue : 0;
    const net = typedUnitPrice(value, rate, draft.taxInclusive);
    if (!canSellBelowCost && typedBelowCost(net, item.costPrice || null)) {
      Alert.alert(t('common.validation'), t('createInvoice.typedPriceBelowCost'));
      return;
    }
    draft.setItemTypedPrice(index, net);
    setEditingPriceIndex(null);
    setTypedPriceValue('');
  };

  const chooseCredit = () => {
    if (creditBlock) return;
    draft.setPaymentType('credit');
    if (!draft.dueDate && credit.default) draft.setDueDate(addDays(today, credit.default));
  };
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

  const invoiceLayerEnabled = (pricingCfg?.invoice_layer_enabled ?? false) || allPriceLists.length > 0;
  const lineItemLayerEnabled = pricingCfg?.line_item_layer_enabled ?? false;

  useEffect(() => {
    const plSub = database.get<PriceList>('price_lists').query(Q.where('is_active', true)).observe().subscribe(setAllPriceLists);
    return () => plSub.unsubscribe();
  }, []);

  const selectedInvoicePL = allPriceLists.find((pl) => pl.id === draft.invoicePriceListId);

  // The draft re-prices every line through the pricing engine when the list changes.
  const handleSelectInvoicePriceList = (plId: string | null, cleared?: boolean) => {
    draft.setInvoicePriceList(plId, cleared);
    setPlPickerVisible(false);
  };

  const handleSelectItemPriceList = (index: number, plId: string | null) => {
    draft.setItemPriceList(index, plId);
    setItemPlPickerIndex(null);
  };

  const getItemPriceListName = (item: typeof draft.items[0]): string | null => {
    if (!item.priceListId) return null;
    if (item.priceListId === ITEM_PRICE_LIST_NONE) return t('createInvoice.noPriceListLine');
    const pl = allPriceLists.find((p) => p.id === item.priceListId);
    return pl?.name ?? null;
  };

  // Without invoices:apply_discount a typed discount gets the push refused (decision 3): hide it.
  const isManualDiscountAllowed = (item: typeof draft.items[0]) => {
    if (!canApplyDiscount) return false;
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

  // Only the seller's inputs change here; the engine prices the line (rules, cap at the line, cost floor).
  const recalcLine = (index: number, qty: number, manualType: 'percentage' | 'fixed' | null, manualValue: number) => {
    draft.updateItem(index, {
      quantity: qty,
      manualDiscountType: manualType,
      manualDiscountValue: manualValue,
    });
  };

  const handleChangeQty = (index: number, delta: number) => {
    const item = draft.items[index];
    const newQty = Math.max(1, item.quantity + delta);
    const stock = cartStock.get(item.productId);
    if (delta > 0 && stock && exceedsStock({ wanted: newQty, available: stock.available, isService: stock.isService, takesStock })) {
      Alert.alert(t('common.validation'), t('createInvoice.notEnoughStock', { available: String(stock.available), product: item.productName }));
      return;
    }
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
        {saleClient?.isWalkIn && (
          <View style={[s.reviewBannerRow, s.reviewBannerDivider]}>
            <TextInput
              style={[s.input, s.flexShrink, { flex: 1 }]}
              placeholder={t('createInvoice.typedNamePlaceholder')}
              placeholderTextColor={colors.placeholder}
              value={draft.typedClientName ?? ''}
              onChangeText={(text) => draft.setTypedClientName(text)}
              accessibilityLabel={t('createInvoice.typedNamePlaceholder')}
            />
          </View>
        )}
        {salesmanCfg?.enabled && (
          <TouchableOpacity
            style={[s.reviewBannerRow, s.reviewBannerDivider]}
            onPress={() => canChangeSalesman && setSalesmanPickerVisible(true)}
            disabled={!canChangeSalesman}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={t('clients.salesman')}
          >
            <Text style={s.reviewClientLabel}>{t('clients.salesman')}</Text>
            <Text style={[s.reviewClientName, s.reviewPriceListValue, !salesmanName && s.selectFieldPlaceholder]} numberOfLines={1}>
              {salesmanName ?? t('clients.noSalesman')}
            </Text>
            {canChangeSalesman && <Text style={s.selectFieldArrow}>{'\u25BE'}</Text>}
          </TouchableOpacity>
        )}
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

      {/* Sale type, when the user may sell under more than one */}
      {draft.documentType === 'invoice' && saleTypes.length > 1 && (
        <View style={s.reviewSection}>
          <Text style={s.reviewLabel}>{t('createInvoice.saleType')}</Text>
          <View style={s.dueDaysRow}>
            {saleTypes.map((type) => {
              const selected = saleType?.id === type.id;
              return (
                <TouchableOpacity
                  key={type.id}
                  style={[s.dueDayChip, selected && s.dueDayChipSelected]}
                  onPress={() => applySaleType(type.id)}
                  activeOpacity={0.7}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                >
                  <Text style={[s.dueDayChipText, selected && s.dueDayChipTextSelected]}>{type.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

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
                {editingPriceIndex === index ? (
                  <View style={s.customDiscountRow}>
                    <TextInput
                      style={s.customDiscountInput}
                      value={typedPriceValue}
                      onChangeText={setTypedPriceValue}
                      keyboardType="numeric"
                      placeholder={draft.taxInclusive ? t('createInvoice.priceWithTax') : t('createInvoice.price', { amount: '' })}
                      placeholderTextColor={colors.placeholder}
                      autoFocus
                      returnKeyType="done"
                      onSubmitEditing={() => applyTypedPrice(index)}
                    />
                    <TouchableOpacity style={s.customDiscountApplyBtn} onPress={() => applyTypedPrice(index)} accessibilityRole="button">
                      <Text style={s.customDiscountApplyText}>OK</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={s.customDiscountCancelBtn} onPress={() => setEditingPriceIndex(null)} accessibilityRole="button">
                      <Text style={s.customDiscountCancelText}>×</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity
                    disabled={!canEditPrice}
                    onPress={() => {
                      setEditingPriceIndex(index);
                      setTypedPriceValue('');
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={t('createInvoice.editPrice')}
                  >
                    <Text style={s.reviewItemUnitPrice}>
                      {formatCurrency(item.unitPrice)}
                      {item.taxRate > 0 ? ` + ${item.taxRate}%` : ''}
                      {canEditPrice ? ' \u270E' : ''}
                    </Text>
                  </TouchableOpacity>
                )}
                {item.typedUnitPrice !== null && item.typedUnitPrice !== undefined && (
                  <TouchableOpacity onPress={() => draft.setItemTypedPrice(index, null)} accessibilityRole="button">
                    <Text style={s.discountApplied}>{t('createInvoice.priceTyped')} ×</Text>
                  </TouchableOpacity>
                )}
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
                {discountParts(item).manual > 0 && (
                  <TouchableOpacity
                    onPress={() => handleClearDiscount(index)}
                    style={s.discountClearBtn}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel={t('createInvoice.clearDiscount')}
                  >
                    <Text style={s.discountApplied}>−{formatCurrency(discountParts(item).manual)} ×</Text>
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
                    style={[s.discountChip, discountParts(item).manual > 0 && s.discountChipActive]}
                    onPress={() => {
                      setEditingDiscountIndex(index);
                      setCustomDiscountValue(item.manualDiscountValue > 0 ? String(item.manualDiscountValue) : '');
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={t('invoices.discount')}
                  >
                    <Text style={[s.discountChipText, discountParts(item).manual > 0 && s.discountChipTextActive]}>
                      {discountParts(item).manual > 0 ? formatCurrency(item.manualDiscountValue) : t('invoices.discount')}
                    </Text>
                  </TouchableOpacity>
                )}
                {discountParts(item).manual > 0 && (
                  <TouchableOpacity
                    onPress={() => handleClearDiscount(index)}
                    style={s.discountClearBtn}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel={t('createInvoice.clearDiscount')}
                  >
                    <Text style={s.discountApplied}>−{formatCurrency(discountParts(item).manual)} ×</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
            {/* What pricing rules took off: shown, not clearable; the seller's own discount is above. */}
            {discountParts(item).rules > 0 && (
              <Text style={s.discountApplied}>
                −{formatCurrency(discountParts(item).rules)} {discountParts(item).ruleNames.join(', ') || t('invoices.discount').toLowerCase()}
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
          {canSetPaymentType && (
            <TouchableOpacity
              style={[s.paymentOption, draft.paymentType === 'credit' && s.paymentOptionActive, !!creditBlock && s.paymentOptionDisabled]}
              onPress={chooseCredit}
              disabled={!!creditBlock}
              accessibilityRole="radio"
              accessibilityState={{ selected: draft.paymentType === 'credit', disabled: !!creditBlock }}
            >
              <Text style={[s.paymentOptionText, draft.paymentType === 'credit' && s.paymentOptionTextActive]}>{t('invoices.credit')}</Text>
            </TouchableOpacity>
          )}
        </View>
        {canSetPaymentType && creditBlock && creditBlock !== 'not_permitted' && (
          <Text style={s.helperText}>{t(`createInvoice.creditRefused.${creditBlock}`)}</Text>
        )}
      </View>

      {/* Due Days (credit only) */}
      {draft.paymentType === 'credit' && (
        <View style={s.reviewSection}>
          <Text style={s.reviewLabel}>{t('createInvoice.dueDaysLabel')}</Text>
          <View style={s.dueDaysRow}>
            {dueDayOptions.map((days) => {
              const isSelected = selectedDueDays === days;
              return (
                <TouchableOpacity
                  key={days}
                  style={[s.dueDayChip, isSelected && s.dueDayChipSelected]}
                  // Counted from the tenant's day, the same day the sale is issued on.
                  onPress={() => draft.setDueDate(addDays(today, days))}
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

      {/* Salesman Picker Modal */}
      <Modal visible={salesmanPickerVisible} transparent animationType="fade" onRequestClose={() => setSalesmanPickerVisible(false)}>
        <View style={s.modalOverlay}>
          <View style={s.pickerModalContent}>
            <Text style={s.modalTitle}>{t('clients.selectSalesman')}</Text>
            <FlatList
              data={salesmanCfg?.salesmen ?? []}
              keyExtractor={(m) => m.id}
              style={s.pickerList}
              renderItem={({ item: m }) => {
                const selected = draft.salesmanId === m.id;
                return (
                  <TouchableOpacity
                    style={[s.pickerItem, selected && s.pickerItemSelected]}
                    onPress={() => {
                      draft.setSalesmanId(m.id);
                      setSalesmanPickerVisible(false);
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={[s.pickerItemText, selected && s.pickerItemTextSelected]}>{m.name}</Text>
                    {selected && <Text style={s.pickerCheck}>{'\u2713'}</Text>}
                  </TouchableOpacity>
                );
              }}
            />
            <TouchableOpacity style={s.pickerCancelBtn} onPress={() => setSalesmanPickerVisible(false)}>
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
            {/* "Detalle": this line ignores every price list (store price, else base) */}
            {itemPlPickerIndex !== null && (
              <TouchableOpacity
                style={[s.pickerItem, { borderTopWidth: 1, borderTopColor: colors.border }]}
                onPress={() => itemPlPickerIndex !== null && handleSelectItemPriceList(itemPlPickerIndex, ITEM_PRICE_LIST_NONE)}
                activeOpacity={0.7}
              >
                <Text style={[s.pickerItemText, draft.items[itemPlPickerIndex]?.priceListId === ITEM_PRICE_LIST_NONE && s.pickerItemTextSelected]}>
                  {t('createInvoice.noPriceListLine')}
                </Text>
              </TouchableOpacity>
            )}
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
  const { canInvoice, canQuote, canAddPayment } = useFeatureAccess();
  const paymentsCfg = useConfigStore((st) => st.config?.payments);
  // Without invoices:add_payment the sale is pushed unpaid: an embedded payment gets it refused.
  const showPaymentSection = canAddPayment && draft.paymentType === 'cash' && draft.documentType === 'invoice' && paymentsCfg && paymentsCfg.methods.length > 0;
  const registerStatus = useRegisterStore((st) => st.status);
  const register = registerDecision(registerStatus);
  // Cash goes into an open register: with none, the cash method is not offered (contract D §4.6).
  const paymentMethods = (paymentsCfg?.methods ?? []).filter((m) => m.value !== 'cash' || register.cashAllowed);
  const cashRegister = register.cashRegisters.find((r) => r.id === (draft.cashSessionId ?? register.defaultSessionId)) ?? null;
  const methodAccounts = draft.paymentMethod === 'cash' && cashRegister?.drawer?.deposit_account_id
    ? (paymentsCfg?.accounts ?? []).filter((a) => a.id === cashRegister.drawer?.deposit_account_id)
    : accountsForMethod(paymentsCfg, draft.paymentMethod);
  const [methodPickerVisible, setMethodPickerVisible] = useState(false);
  const [accountPickerVisible, setAccountPickerVisible] = useState(false);

  // Auto-select defaults when payment section becomes visible
  useEffect(() => {
    if (!showPaymentSection || !paymentsCfg) return;
    const current = paymentMethods.find((m) => m.value === draft.paymentMethod);
    if (!current && paymentMethods.length > 0) {
      draft.setPaymentMethod(paymentMethods[0].value);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showPaymentSection, register.cashAllowed]);

  // Auto-select account based on payment method
  useEffect(() => {
    if (!showPaymentSection || !paymentsCfg || !draft.paymentMethod) return;
    // Re-pick on every method change: a card payment left on the cash account is refused.
    // Cash posts to the register's own deposit account.
    draft.setPaymentAccountId(
      draft.paymentMethod === 'cash'
        ? cashAccountFor(cashRegister, accountForMethod(paymentsCfg, 'cash', draft.paymentAccountId))
        : accountForMethod(paymentsCfg, draft.paymentMethod, draft.paymentAccountId)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.paymentMethod, showPaymentSection, cashRegister?.id]);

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
      {register.mustOpenOwnRegister && draft.documentType === 'invoice' && (
        <Text style={[s.helperText, { color: colors.danger }]}>{t('register.blockedBody')}</Text>
      )}
      {!register.cashInvoiceAllowed && draft.documentType === 'invoice' && draft.paymentType === 'cash' && (
        <Text style={[s.helperText, { color: colors.danger }]}>{t('register.cashInvoiceNeedsRegister')}</Text>
      )}
      {showPaymentSection && !register.cashAllowed && (
        <Text style={s.helperText}>{t('register.cashNeedsRegister')}</Text>
      )}
      {showPaymentSection && paymentsCfg && (
        <View style={s.paymentSection}>
          {draft.paymentMethod === 'cash' && register.cashRegisters.length > 1 && (
            <View style={s.reviewSection}>
              <Text style={s.reviewLabel}>{t('register.pick')}</Text>
              <View style={s.dueDaysRow}>
                {register.cashRegisters.map((r) => {
                  const selected = cashRegister?.id === r.id;
                  return (
                    <TouchableOpacity
                      key={r.id}
                      style={[s.dueDayChip, selected && s.dueDayChipSelected]}
                      onPress={() => draft.setCashSessionId(r.id)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                    >
                      <Text style={[s.dueDayChipText, selected && s.dueDayChipTextSelected]}>{r.drawer?.name ?? r.session_number}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}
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
            {tenderProblem(draft.paymentMethod, draft.cashTendered, draft.total) ? (
              <View style={s.totalLine}>
                <Text style={[s.totalLineLabel, s.discountValue]}>{t('createInvoice.cashMissing')}</Text>
                <Text style={[s.totalLineValue, s.discountValue]}>{formatCurrency(draft.total - draft.cashTendered)}</Text>
              </View>
            ) : (
              <View style={s.totalLine}>
                <Text style={s.totalLineLabel}>{t('createInvoice.change')}</Text>
                <Text style={s.totalLineValue}>{formatCurrency(changeDue(draft.paymentMethod, draft.cashTendered, draft.total))}</Text>
              </View>
            )}
          </>
        )}
      </View>

      {/* Payment Method Picker Modal */}
      <Modal visible={methodPickerVisible} transparent animationType="fade" onRequestClose={() => setMethodPickerVisible(false)}>
        <View style={s.modalOverlay}>
          <View style={s.pickerModalContent}>
            <Text style={s.modalTitle}>{t('createInvoice.paymentMethod')}</Text>
            <FlatList
              data={paymentMethods}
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
              data={methodAccounts}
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
  // Every line on the draft is priced by the offline pricing engine while this screen is open.
  usePricingEngine();
  const refreshRegister = useRegisterStore((st) => st.refresh);
  useEffect(() => {
    refreshRegister();
  }, [refreshRegister]);
  const draft = useInvoiceDraftStore();
  const authStore = useAuthStore();
  const { t } = useTranslation();
  const { isConnected } = useNetworkStatus();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { canInvoice, canQuote, canApplyDeepDiscount, canAddPayment, canChangeSalesman } = useFeatureAccess();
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

  // The salesman the sale is sent with: the server checks none of these rules (contract B §5).
  const saleSalesman = (): string | null =>
    allowedSalesman(useConfigStore.getState().config?.salesman, canChangeSalesman, draft.salesmanId, draft.clientSalesmanId);

  // A name typed for the walk-in client rides in the sale's meta and goes out as client_name.
  const withTypedName = (metaJson: string | null): string | null => {
    let meta: Record<string, unknown> = {};
    try {
      meta = metaJson ? JSON.parse(metaJson) : {};
    } catch {
      meta = {};
    }
    if (draft.typedClientName) meta.client_name = draft.typedClientName.trim();
    else delete meta.client_name;
    return Object.keys(meta).length > 0 ? JSON.stringify(meta) : null;
  };

  const embeddedPaymentJson = (): string | null => {
    if (!canAddPayment || draft.documentType !== 'invoice' || draft.paymentType !== 'cash') return null;
    const payment = buildEmbeddedPayment({
      method: draft.paymentMethod,
      accountId: draft.paymentAccountId,
      total: draft.total,
      cashTendered: draft.cashTendered,
      referenceNumber: draft.referenceNumber,
      paymentDate: businessDate(new Date(), useConfigStore.getState().config?.accounting?.timezone),
    });
    return payment ? JSON.stringify(payment) : null;
  };

  const handleSave = async () => {
    if (draft.items.length === 0) return;
    // Register duty (contract D §4): the push accepts these sales anyway, so the rule holds here.
    const register = registerDecision(useRegisterStore.getState().status);
    if (draft.documentType === 'invoice' && register.mustOpenOwnRegister) {
      Alert.alert(t('register.blockedTitle'), t('register.blockedBody'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('register.goToRegister'), onPress: () => router.push('/(tabs)/settings/register') },
      ]);
      return;
    }
    if (draft.documentType === 'invoice' && draft.paymentType === 'cash' && !register.cashInvoiceAllowed) {
      Alert.alert(t('common.validation'), t('register.cashInvoiceNeedsRegister'));
      return;
    }
    if (draft.documentType === 'invoice' && draft.paymentType === 'cash' && draft.paymentMethod === 'cash'
      && canAddPayment && register.cashRegisters.length > 1 && !draft.cashSessionId) {
      Alert.alert(t('common.validation'), t('collections.pickRegister'));
      return;
    }
    const saleSession = register.cashRegisters.find((r) => r.id === draft.cashSessionId)?.id ?? register.defaultSessionId;
    if (canAddPayment && draft.documentType === 'invoice' && draft.paymentType === 'cash'
      && tenderProblem(draft.paymentMethod, draft.cashTendered, draft.total)) {
      Alert.alert(t('common.validation'), t('createInvoice.cashShort', { total: formatCurrency(draft.total) }));
      return;
    }
    setIsSaving(true);
    const editingId = draft.editingInvoiceId;

    try {
      let savedId = '';
      let savedType = 'invoice' as string;
      let savedNumber = '';

      await database.write(async () => {
        if (editingId) {
          // Edit mode: update existing invoice
          const editPaymentData = embeddedPaymentJson();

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
            inv.salesmanId = saleSalesman();
            inv.invoiceTypeId = draft.invoiceTypeId;
            inv.cashSessionId = saleSession;
            inv.occurredAt = inv.occurredAt || new Date().toISOString();
            inv.metaJson = withTypedName(inv.metaJson);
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
              ii.priceOverridden = item.typedUnitPrice !== null && item.typedUnitPrice !== undefined;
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
            q.issueDate = businessDate(new Date(), useConfigStore.getState().config?.accounting?.timezone);
            q.expiryDate = draft.dueDate;
            q.subtotal = draft.subtotal;
            q.taxAmount = draft.taxAmount;
            q.total = draft.total;
            q.discountAmount = draft.discountAmount;
            q.priceListId = draft.invoicePriceListId;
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
              qi.appliedRulesJson = item.appliedRulesJson;
              qi.manualDiscountType = item.manualDiscountType;
              qi.manualDiscountValue = item.manualDiscountValue;
              qi.priceListId = item.priceListId;
              qi.priceOverridden = item.typedUnitPrice !== null && item.typedUnitPrice !== undefined;
            });
          }

          savedId = quote.id;
          savedType = 'quote';
          savedNumber = quote.quoteNumber ?? '';
        } else {
          // Create mode: new invoice
          const now = new Date();
          const draftNumber = `Borrador-${now.getFullYear()}-${String(now.getDate()).padStart(2, '0')}${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;

          const paymentData = embeddedPaymentJson();

          const invoice = await database.get<Invoice>('invoices').create((inv: any) => {
            inv.invoiceNumber = draftNumber;
            inv.clientId = draft.clientId;
            inv.storeId = authStore.store?.id ?? '';
            inv.status = 'draft';
            inv.paymentType = draft.paymentType;
            inv.issueDate = businessDate(new Date(), useConfigStore.getState().config?.accounting?.timezone);
            inv.dueDate = draft.dueDate;
            inv.subtotal = draft.subtotal;
            inv.taxAmount = draft.taxAmount;
            inv.discountAmount = draft.discountAmount;
            inv.total = draft.total;
            inv.balance = draft.total;
            inv.notes = draft.notes;
            inv.salesmanId = saleSalesman();
            inv.invoiceTypeId = draft.invoiceTypeId;
            inv.cashSessionId = saleSession;
            inv.occurredAt = inv.occurredAt || new Date().toISOString();
            inv.metaJson = withTypedName(inv.metaJson);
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
              ii.priceOverridden = item.typedUnitPrice !== null && item.typedUnitPrice !== undefined;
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
        issueDate: businessDate(new Date(), useConfigStore.getState().config?.accounting?.timezone),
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
      // The whole line discount, rules included, is what the push measures (decision 4).
      if (threshold !== undefined && threshold !== null && !canApplyDeepDiscount) {
        const item = draft.items.find((line) =>
          exceedsDiscountThreshold(
            { product_id: line.productId, quantity: line.quantity, unit_price: line.unitPrice, discount_amount: line.discountAmount },
            threshold,
          )
        );
        if (item) {
          const effectivePercent = (item.discountAmount / (item.quantity * item.unitPrice)) * 100;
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
    paymentOptionDisabled: {
      opacity: 0.45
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
