import { useState, useEffect, useMemo } from 'react'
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
} from 'react-native'
import { Stack, useRouter } from 'expo-router'
import { database } from '@/db'
import { Q } from '@nozbe/watermelondb'
import { useInvoiceDraftStore } from '@/stores/invoice-draft'
import { useAuthStore } from '@/stores/auth'
import { formatCurrency, toISODate, calculateTaxAmount, calculateLineTotal } from '@/shared/utils'
import { resolveProductPrice } from '@/shared/utils/calculations'
import { useTranslation } from '@/i18n'
import type Client from '@/db/models/Client'
import type Product from '@/db/models/Product'
import type ProductStore from '@/db/models/ProductStore'
import type TaxRate from '@/db/models/TaxRate'
import type PriceListProduct from '@/db/models/PriceListProduct'
import type Invoice from '@/db/models/Invoice'
import type InvoiceItem from '@/db/models/InvoiceItem'

// ---------- Step Indicator ----------

function StepIndicator({ currentStep }: { currentStep: number }) {
  const { t } = useTranslation()
  const steps = [
    t('createInvoice.stepClient'),
    t('createInvoice.stepProducts'),
    t('createInvoice.stepReview'),
    t('createInvoice.stepConfirm'),
  ]

  return (
    <View style={stepStyles.container}>
      {steps.map((label, index) => (
        <View key={label} style={stepStyles.stepWrapper}>
          <View
            style={[
              stepStyles.dot,
              index <= currentStep && stepStyles.dotActive,
              index < currentStep && stepStyles.dotCompleted,
            ]}
          >
            <Text
              style={[
                stepStyles.dotText,
                index <= currentStep && stepStyles.dotTextActive,
              ]}
            >
              {index < currentStep ? '\u2713' : String(index + 1)}
            </Text>
          </View>
          <Text
            style={[
              stepStyles.label,
              index <= currentStep && stepStyles.labelActive,
            ]}
          >
            {label}
          </Text>
          {index < steps.length - 1 && (
            <View
              style={[
                stepStyles.connector,
                index < currentStep && stepStyles.connectorActive,
              ]}
            />
          )}
        </View>
      ))}
    </View>
  )
}

const stepStyles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 20,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  stepWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#e2e8f0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  dotActive: {
    backgroundColor: '#1e40af',
  },
  dotCompleted: {
    backgroundColor: '#16a34a',
  },
  dotText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#94a3b8',
  },
  dotTextActive: {
    color: '#ffffff',
  },
  label: {
    fontSize: 11,
    color: '#94a3b8',
    marginLeft: 4,
    fontWeight: '500',
  },
  labelActive: {
    color: '#0f172a',
  },
  connector: {
    width: 16,
    height: 2,
    backgroundColor: '#e2e8f0',
    marginHorizontal: 4,
  },
  connectorActive: {
    backgroundColor: '#16a34a',
  },
})

// ---------- Step 0: Select Client ----------

function SelectClientStep() {
  const draft = useInvoiceDraftStore()
  const router = useRouter()
  const { t } = useTranslation()
  const [clients, setClients] = useState<Client[]>([])
  const [search, setSearch] = useState('')

  useEffect(() => {
    const sub = database
      .get<Client>('clients')
      .query()
      .observe()
      .subscribe(setClients)
    return () => sub.unsubscribe()
  }, [])

  const filtered = useMemo(() => {
    if (!search.trim()) return clients
    const q = search.toLowerCase()
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.phone && c.phone.toLowerCase().includes(q)) ||
        (c.email && c.email.toLowerCase().includes(q))
    )
  }, [clients, search])

  const handleSelect = (client: Client) => {
    draft.setClient(client.id, client.name, client.priceListId, client.salesmanId)
    draft.nextStep()
  }

  return (
    <View style={styles.stepContainer}>
      <View style={styles.stepHeader}>
        <Text style={styles.stepTitle}>{t('createInvoice.selectClient')}</Text>
        <TouchableOpacity
          style={styles.quickCreateButton}
          onPress={() => router.push('/(tabs)/clients/create')}
          accessibilityRole="button"
          accessibilityLabel={t('createInvoice.newClientQuick')}
        >
          <Text style={styles.quickCreateText}>{t('createInvoice.newClientQuick')}</Text>
        </TouchableOpacity>
      </View>

      <TextInput
        style={styles.searchInput}
        placeholder={t('createInvoice.searchClients')}
        placeholderTextColor="#94a3b8"
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        accessibilityLabel={t('createInvoice.searchClients')}
      />

      {draft.clientId && (
        <View style={styles.selectedBanner}>
          <Text style={styles.selectedBannerText}>
            {t('createInvoice.selected', { name: draft.clientName ?? '' })}
          </Text>
        </View>
      )}

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.clientList}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[
              styles.clientCard,
              draft.clientId === item.id && styles.clientCardSelected,
            ]}
            onPress={() => handleSelect(item)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${t('createInvoice.selectClient')} ${item.name}`}
          >
            <View style={styles.clientAvatar}>
              <Text style={styles.clientAvatarText}>
                {item.name.charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={styles.clientInfo}>
              <Text style={styles.clientCardName}>{item.name}</Text>
              {item.phone && (
                <Text style={styles.clientCardDetail}>{item.phone}</Text>
              )}
              {item.email && (
                <Text style={styles.clientCardDetail} numberOfLines={1}>
                  {item.email}
                </Text>
              )}
            </View>
            {draft.clientId === item.id && (
              <Text style={styles.checkmark}>{'\u2713'}</Text>
            )}
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View style={styles.emptySmall}>
            <Text style={styles.emptySmallText}>{t('createInvoice.noClientsFound')}</Text>
          </View>
        }
      />
    </View>
  )
}

// ---------- Step 1: Add Products ----------

function AddProductsStep() {
  const draft = useInvoiceDraftStore()
  const { store } = useAuthStore()
  const { t } = useTranslation()
  const [products, setProducts] = useState<Product[]>([])
  const [productStores, setProductStores] = useState<ProductStore[]>([])
  const [taxRates, setTaxRates] = useState<TaxRate[]>([])
  const [priceListProducts, setPriceListProducts] = useState<PriceListProduct[]>([])
  const [search, setSearch] = useState('')
  const [qtyModalVisible, setQtyModalVisible] = useState(false)
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [selectedPS, setSelectedPS] = useState<ProductStore | null>(null)
  const [quantity, setQuantity] = useState('1')

  useEffect(() => {
    const prodSub = database
      .get<Product>('products')
      .query(Q.where('is_active', true))
      .observe()
      .subscribe(setProducts)

    const psSub = database
      .get<ProductStore>('product_stores')
      .query()
      .observe()
      .subscribe(setProductStores)

    const taxSub = database
      .get<TaxRate>('tax_rates')
      .query()
      .observe()
      .subscribe(setTaxRates)

    return () => {
      prodSub.unsubscribe()
      psSub.unsubscribe()
      taxSub.unsubscribe()
    }
  }, [])

  // Load price list products when we have a client with a price list
  useEffect(() => {
    if (!draft.clientPriceListId) {
      setPriceListProducts([])
      return
    }

    if (__DEV__) {
      console.log('[invoice:plp] Loading price list products for priceListId:', draft.clientPriceListId, 'storeId:', store?.id)
    }

    const plpSub = database
      .get<PriceListProduct>('price_list_products')
      .query(Q.where('price_list_id', draft.clientPriceListId))
      .observe()
      .subscribe((results) => {
        if (__DEV__) {
          console.log('[invoice:plp] Found', results.length, 'price list products')
          results.forEach((r) => console.log('[invoice:plp]  -', r.productId, 'price:', r.price, 'storeId:', r.storeId))
        }
        setPriceListProducts(results)
      })

    return () => plpSub.unsubscribe()
  }, [draft.clientPriceListId])

  const getProductStoreInfo = (productId: string): ProductStore | undefined => {
    return productStores.find(
      (ps) => ps.productId === productId && ps.storeId === store?.id
    )
  }

  const getPriceListProduct = (productId: string): PriceListProduct | undefined => {
    return priceListProducts.find((plp) => plp.productId === productId)
  }

  const getTaxRate = (taxRateId: string | null): TaxRate | undefined => {
    if (!taxRateId) return undefined
    return taxRates.find((tr) => tr.id === taxRateId)
  }

  // Resolve the effective price for a product using the 4-level waterfall
  const getResolvedPrice = (product: Product): { price: number; fromPriceList: boolean } => {
    const ps = getProductStoreInfo(product.id)
    const plp = getPriceListProduct(product.id)
    const result = resolveProductPrice(
      { base_price: product.basePrice },
      ps ? { price: ps.price } : null,
      plp ? { price: plp.price } : null
    )
    if (__DEV__) {
      console.log('[invoice:price]', product.sku, '| base:', product.basePrice, '| ps:', ps?.price, '| plp:', plp?.price, '| resolved:', result.price, '| fromPL:', result.fromPriceList)
    }
    return result
  }

  const filtered = useMemo(() => {
    if (!search.trim()) return products
    const q = search.toLowerCase()
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.sku && p.sku.toLowerCase().includes(q))
    )
  }, [products, search])

  const handleTapProduct = (product: Product) => {
    const ps = getProductStoreInfo(product.id)
    setSelectedProduct(product)
    setSelectedPS(ps || null)
    setQuantity('1')
    setQtyModalVisible(true)
  }

  const handleAddItem = () => {
    if (!selectedProduct) return

    const qty = parseInt(quantity, 10)
    if (isNaN(qty) || qty <= 0) {
      Alert.alert(t('common.validation'), t('createInvoice.validQuantity'))
      return
    }

    const ps = selectedPS
    const { price: unitPrice } = getResolvedPrice(selectedProduct)
    const tax = getTaxRate(selectedProduct.taxRateId)
    const taxRateValue = tax ? tax.taxRate : 0
    const taxRateType = (tax?.calculationType as 'percentage' | 'fixed') || 'percentage'

    const taxAmount = calculateTaxAmount(qty, unitPrice, 0, taxRateValue, taxRateType)
    const total = calculateLineTotal(qty, unitPrice, 0, taxAmount)

    draft.addItem({
      productId: selectedProduct.id,
      productName: selectedProduct.name,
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
      total,
    })

    setQtyModalVisible(false)
    setSelectedProduct(null)
    setSelectedPS(null)
  }

  const isAlreadyAdded = (productId: string) => {
    return draft.items.some((item) => item.productId === productId)
  }

  return (
    <View style={styles.stepContainer}>
      <Text style={styles.stepTitle}>{t('createInvoice.addProducts')}</Text>

      {/* Current items summary */}
      {draft.items.length > 0 && (
        <View style={styles.itemsSummary}>
          <Text style={styles.itemsSummaryText}>
            {t('createInvoice.itemsAdded', { count: draft.items.length })}
            {' \u2022 '}
            {formatCurrency(draft.total)}
          </Text>
        </View>
      )}

      <TextInput
        style={styles.searchInput}
        placeholder={t('createInvoice.searchProducts')}
        placeholderTextColor="#94a3b8"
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
        contentContainerStyle={styles.productList}
        renderItem={({ item }) => {
          const ps = getProductStoreInfo(item.id)
          const { price: displayPrice } = getResolvedPrice(item)
          const added = isAlreadyAdded(item.id)

          return (
            <TouchableOpacity
              style={[styles.productCard, added && styles.productCardAdded]}
              onPress={() => handleTapProduct(item)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`${t('createInvoice.addProducts')} ${item.name}`}
            >
              <View style={styles.productCardInfo}>
                <Text style={styles.productCardName} numberOfLines={1}>
                  {item.name}
                </Text>
                {item.sku && (
                  <Text style={styles.productCardSku}>{item.sku}</Text>
                )}
                <View style={styles.productCardMeta}>
                  <Text style={styles.productCardPrice}>
                    {formatCurrency(displayPrice)}
                  </Text>
                  {ps && !item.isService && (
                    <Text
                      style={[
                        styles.productCardStock,
                        ps.quantity <= 0 && styles.outOfStockText,
                      ]}
                    >
                      {t('createInvoice.stockLabel', { count: ps.quantity })}
                    </Text>
                  )}
                </View>
              </View>
              {added && (
                <View style={styles.addedBadge}>
                  <Text style={styles.addedBadgeText}>{t('createInvoice.added')}</Text>
                </View>
              )}
            </TouchableOpacity>
          )
        }}
        ListEmptyComponent={
          <View style={styles.emptySmall}>
            <Text style={styles.emptySmallText}>{t('createInvoice.noProductsFound')}</Text>
          </View>
        }
      />

      {/* Quantity Modal */}
      <Modal
        visible={qtyModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setQtyModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              {selectedProduct?.name}
            </Text>
            {selectedPS && !selectedProduct?.isService && (
              <Text style={styles.modalSubtitle}>
                {t('createInvoice.available', { count: selectedPS.quantity })}
              </Text>
            )}
            <Text style={styles.modalPrice}>
              {t('createInvoice.price', { amount: formatCurrency(selectedProduct ? getResolvedPrice(selectedProduct).price : 0) })}
            </Text>

            <Text style={styles.modalLabel}>{t('createInvoice.quantity')}</Text>
            <View style={styles.qtyRow}>
              <TouchableOpacity
                style={styles.qtyButton}
                onPress={() => {
                  const v = Math.max(1, parseInt(quantity, 10) - 1)
                  setQuantity(String(isNaN(v) ? 1 : v))
                }}
                accessibilityRole="button"
                accessibilityLabel="-"
              >
                <Text style={styles.qtyButtonText}>-</Text>
              </TouchableOpacity>
              <TextInput
                style={styles.qtyInput}
                value={quantity}
                onChangeText={setQuantity}
                keyboardType="number-pad"
                textAlign="center"
                accessibilityLabel={t('createInvoice.quantity')}
              />
              <TouchableOpacity
                style={styles.qtyButton}
                onPress={() => {
                  const v = parseInt(quantity, 10) + 1
                  setQuantity(String(isNaN(v) ? 1 : v))
                }}
                accessibilityRole="button"
                accessibilityLabel="+"
              >
                <Text style={styles.qtyButtonText}>+</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelButton}
                onPress={() => setQtyModalVisible(false)}
                accessibilityRole="button"
              >
                <Text style={styles.modalCancelText}>{t('common.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalAddButton}
                onPress={handleAddItem}
                accessibilityRole="button"
              >
                <Text style={styles.modalAddText}>{t('createInvoice.addToInvoice')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  )
}

// ---------- Step 2: Review ----------

function ReviewStep() {
  const draft = useInvoiceDraftStore()
  const { t } = useTranslation()
  const [dueDateInput, setDueDateInput] = useState(draft.dueDate || '')

  const handleRemoveItem = (index: number) => {
    Alert.alert(t('createInvoice.removeItem'), t('createInvoice.removeItemConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.remove'),
        style: 'destructive',
        onPress: () => draft.removeItem(index),
      },
    ])
  }

  return (
    <ScrollView
      style={styles.stepContainer}
      contentContainerStyle={styles.reviewContent}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.stepTitle}>{t('createInvoice.reviewInvoice')}</Text>

      {/* Client */}
      <View style={styles.reviewSection}>
        <Text style={styles.reviewLabel}>{t('invoices.client')}</Text>
        <Text style={styles.reviewValue}>{draft.clientName}</Text>
      </View>

      {/* Items */}
      <View style={styles.reviewSection}>
        <Text style={styles.reviewLabel}>
          {t('invoices.items', { count: draft.items.length })}
        </Text>
        {draft.items.map((item, index) => (
          <View key={index} style={styles.reviewItem}>
            <View style={styles.reviewItemInfo}>
              <Text style={styles.reviewItemName}>{item.productName}</Text>
              <Text style={styles.reviewItemDetail}>
                {item.quantity} x {formatCurrency(item.unitPrice)}
                {item.taxRate > 0 ? ` + ${item.taxRate}% ${t('invoices.tax').toLowerCase()}` : ''}
              </Text>
            </View>
            <View style={styles.reviewItemRight}>
              <Text style={styles.reviewItemTotal}>
                {formatCurrency(item.total)}
              </Text>
              <TouchableOpacity
                onPress={() => handleRemoveItem(index)}
                accessibilityRole="button"
                accessibilityLabel={`${t('common.remove')} ${item.productName}`}
              >
                <Text style={styles.removeText}>{t('common.remove')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </View>

      {/* Payment Type */}
      <View style={styles.reviewSection}>
        <Text style={styles.reviewLabel}>{t('createInvoice.paymentType')}</Text>
        <View style={styles.paymentToggle}>
          <TouchableOpacity
            style={[
              styles.paymentOption,
              draft.paymentType === 'cash' && styles.paymentOptionActive,
            ]}
            onPress={() => draft.setPaymentType('cash')}
            accessibilityRole="radio"
            accessibilityState={{ selected: draft.paymentType === 'cash' }}
          >
            <Text
              style={[
                styles.paymentOptionText,
                draft.paymentType === 'cash' && styles.paymentOptionTextActive,
              ]}
            >
              {t('invoices.cash')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.paymentOption,
              draft.paymentType === 'credit' && styles.paymentOptionActive,
            ]}
            onPress={() => draft.setPaymentType('credit')}
            accessibilityRole="radio"
            accessibilityState={{ selected: draft.paymentType === 'credit' }}
          >
            <Text
              style={[
                styles.paymentOptionText,
                draft.paymentType === 'credit' && styles.paymentOptionTextActive,
              ]}
            >
              {t('invoices.credit')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Due Date (credit only) */}
      {draft.paymentType === 'credit' && (
        <View style={styles.reviewSection}>
          <Text style={styles.reviewLabel}>{t('createInvoice.dueDateLabel')}</Text>
          <TextInput
            style={styles.input}
            placeholder="YYYY-MM-DD"
            placeholderTextColor="#94a3b8"
            value={dueDateInput}
            onChangeText={(text) => {
              setDueDateInput(text)
              if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
                draft.setDueDate(text)
              }
            }}
            keyboardType="numbers-and-punctuation"
            accessibilityLabel={t('createInvoice.dueDateLabel')}
          />
          <Text style={styles.helperText}>{t('createInvoice.dueDateFormat')}</Text>
        </View>
      )}

      {/* Notes */}
      <View style={styles.reviewSection}>
        <Text style={styles.reviewLabel}>{t('createInvoice.notesOptional')}</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          placeholder={t('createInvoice.notesPlaceholder')}
          placeholderTextColor="#94a3b8"
          value={draft.notes || ''}
          onChangeText={(text) => draft.setNotes(text || null)}
          multiline
          numberOfLines={3}
          textAlignVertical="top"
          accessibilityLabel={t('invoices.notes')}
        />
      </View>

      {/* Totals */}
      <View style={styles.totalsCard}>
        <View style={styles.totalLine}>
          <Text style={styles.totalLineLabel}>{t('invoices.subtotal')}</Text>
          <Text style={styles.totalLineValue}>
            {formatCurrency(draft.subtotal)}
          </Text>
        </View>
        {draft.discountAmount > 0 && (
          <View style={styles.totalLine}>
            <Text style={styles.totalLineLabel}>{t('invoices.discount')}</Text>
            <Text style={[styles.totalLineValue, styles.discountValue]}>
              -{formatCurrency(draft.discountAmount)}
            </Text>
          </View>
        )}
        <View style={styles.totalLine}>
          <Text style={styles.totalLineLabel}>{t('invoices.tax')}</Text>
          <Text style={styles.totalLineValue}>
            {formatCurrency(draft.taxAmount)}
          </Text>
        </View>
        <View style={[styles.totalLine, styles.grandTotalLine]}>
          <Text style={styles.grandTotalLabel}>{t('invoices.total')}</Text>
          <Text style={styles.grandTotalValue}>
            {formatCurrency(draft.total)}
          </Text>
        </View>
      </View>
    </ScrollView>
  )
}

// ---------- Step 3: Confirm ----------

function ConfirmStep({ onSave, isSaving }: { onSave: () => void; isSaving: boolean }) {
  const draft = useInvoiceDraftStore()
  const { t } = useTranslation()

  return (
    <ScrollView
      style={styles.stepContainer}
      contentContainerStyle={styles.confirmContent}
    >
      <Text style={styles.stepTitle}>{t('createInvoice.confirmInvoice')}</Text>

      <View style={styles.confirmCard}>
        <Text style={styles.confirmDraftNumber}>{t('invoices.draft')}</Text>

        <View style={styles.confirmRow}>
          <Text style={styles.confirmLabel}>{t('invoices.client')}</Text>
          <Text style={styles.confirmValue}>{draft.clientName}</Text>
        </View>

        <View style={styles.confirmRow}>
          <Text style={styles.confirmLabel}>{t('invoices.items', { count: draft.items.length })}</Text>
          <Text style={styles.confirmValue}>{draft.items.length}</Text>
        </View>

        <View style={styles.confirmRow}>
          <Text style={styles.confirmLabel}>{t('createInvoice.payment')}</Text>
          <Text style={styles.confirmValue}>
            {draft.paymentType === 'cash' ? t('invoices.cash') : t('invoices.credit')}
          </Text>
        </View>

        {draft.paymentType === 'credit' && draft.dueDate && (
          <View style={styles.confirmRow}>
            <Text style={styles.confirmLabel}>{t('createInvoice.dueDateLabel')}</Text>
            <Text style={styles.confirmValue}>{draft.dueDate}</Text>
          </View>
        )}

        <View style={[styles.confirmRow, styles.confirmTotalRow]}>
          <Text style={styles.confirmTotalLabel}>{t('invoices.total')}</Text>
          <Text style={styles.confirmTotalValue}>
            {formatCurrency(draft.total)}
          </Text>
        </View>
      </View>

      <View style={styles.confirmNote}>
        <Text style={styles.confirmNoteText}>
          {t('createInvoice.draftSaveNote')}
        </Text>
      </View>

      <TouchableOpacity
        style={[styles.saveButton, isSaving && styles.saveButtonDisabled]}
        onPress={onSave}
        disabled={isSaving}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={t('createInvoice.saveDraft')}
      >
        <Text style={styles.saveButtonText}>
          {isSaving ? t('common.saving') : t('createInvoice.saveDraft')}
        </Text>
      </TouchableOpacity>
    </ScrollView>
  )
}

// ---------- Main Create Screen ----------

export default function CreateInvoiceScreen() {
  const router = useRouter()
  const draft = useInvoiceDraftStore()
  const authStore = useAuthStore()
  const { t } = useTranslation()
  const [isSaving, setIsSaving] = useState(false)

  // Reset draft when mounting fresh
  useEffect(() => {
    draft.reset()
  }, [])

  const handleSave = async () => {
    setIsSaving(true)

    try {
      await database.write(async () => {
        const invoice = await database.get<Invoice>('invoices').create((inv: any) => {
          inv.clientId = draft.clientId
          inv.storeId = authStore.store?.id ?? ''
          inv.status = 'draft'
          inv.paymentType = draft.paymentType
          inv.issueDate = toISODate()
          inv.dueDate = draft.dueDate
          inv.subtotal = draft.subtotal
          inv.taxAmount = draft.taxAmount
          inv.discountAmount = draft.discountAmount
          inv.total = draft.total
          inv.balance = draft.total
          inv.notes = draft.notes
          inv.salesmanId = draft.salesmanId
          inv.isLocal = true
        })

        for (const item of draft.items) {
          await database.get<InvoiceItem>('invoice_items').create((ii: any) => {
            ii.invoiceId = invoice.id
            ii.productId = item.productId
            ii.sku = item.sku
            ii.description = item.description
            ii.quantity = item.quantity
            ii.unitPrice = item.unitPrice
            ii.baseUnitPrice = item.baseUnitPrice
            ii.costPrice = item.costPrice
            ii.discountAmount = item.discountAmount
            ii.taxAmount = item.taxAmount
            ii.total = item.total
            ii.taxRateId = item.taxRateId
            ii.taxRateValue = item.taxRateValue
            ii.taxRateType = item.taxRateType
            ii.manualDiscountType = item.manualDiscountType
            ii.manualDiscountValue = item.manualDiscountValue
          })
        }
      })

      draft.reset()
      router.replace('/(tabs)/invoices')
    } catch (error) {
      console.error('Failed to save invoice:', error)
      Alert.alert(t('common.error'), t('createInvoice.saveFailed'))
    } finally {
      setIsSaving(false)
    }
  }

  const canGoNext = () => {
    switch (draft.step) {
      case 0:
        return !!draft.clientId
      case 1:
        return draft.items.length > 0
      case 2:
        if (draft.paymentType === 'credit' && !draft.dueDate) return false
        return true
      default:
        return true
    }
  }

  const renderStep = () => {
    switch (draft.step) {
      case 0:
        return <SelectClientStep />
      case 1:
        return <AddProductsStep />
      case 2:
        return <ReviewStep />
      case 3:
        return <ConfirmStep onSave={handleSave} isSaving={isSaving} />
      default:
        return null
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.flex}>
        <Stack.Screen
          options={{
            title: t('createInvoice.title'),
            headerLeft: () => (
              <TouchableOpacity
                onPress={() => {
                  if (draft.step > 0 || draft.items.length > 0) {
                    Alert.alert(
                      t('createInvoice.discardTitle'),
                      t('createInvoice.discardMessage'),
                      [
                        { text: t('createInvoice.keepEditing'), style: 'cancel' },
                        {
                          text: t('common.discard'),
                          style: 'destructive',
                          onPress: () => {
                            draft.reset()
                            router.back()
                          },
                        },
                      ]
                    )
                  } else {
                    router.back()
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={t('common.cancel')}
              >
                <Text style={styles.cancelButton}>{t('common.cancel')}</Text>
              </TouchableOpacity>
            ),
          }}
        />

        <StepIndicator currentStep={draft.step} />

        {renderStep()}

        {/* Navigation Buttons */}
        {draft.step < 3 && (
          <View style={styles.navBar}>
            {draft.step > 0 ? (
              <TouchableOpacity
                style={styles.backButton}
                onPress={draft.prevStep}
                accessibilityRole="button"
                accessibilityLabel={t('common.back')}
              >
                <Text style={styles.backButtonText}>{t('common.back')}</Text>
              </TouchableOpacity>
            ) : (
              <View />
            )}
            <TouchableOpacity
              style={[
                styles.nextButton,
                !canGoNext() && styles.nextButtonDisabled,
              ]}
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
  )
}

// ---------- Styles ----------

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  cancelButton: {
    fontSize: 16,
    color: '#dc2626',
    fontWeight: '500',
    paddingLeft: 4,
  },
  stepContainer: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  stepHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  stepTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 12,
  },
  quickCreateButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#eff6ff',
    borderRadius: 8,
  },
  quickCreateText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1e40af',
  },
  searchInput: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 15,
    color: '#0f172a',
    marginBottom: 12,
  },
  selectedBanner: {
    backgroundColor: '#dcfce7',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    marginBottom: 12,
  },
  selectedBannerText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#16a34a',
  },
  clientList: {
    gap: 8,
    paddingBottom: 16,
  },
  clientCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  clientCardSelected: {
    borderColor: '#1e40af',
    backgroundColor: '#eff6ff',
  },
  clientAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#1e40af',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  clientAvatarText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#ffffff',
  },
  clientInfo: {
    flex: 1,
  },
  clientCardName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0f172a',
    marginBottom: 2,
  },
  clientCardDetail: {
    fontSize: 13,
    color: '#64748b',
  },
  checkmark: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1e40af',
    marginLeft: 8,
  },
  itemsSummary: {
    backgroundColor: '#eff6ff',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    marginBottom: 12,
  },
  itemsSummaryText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1e40af',
    textAlign: 'center',
  },
  productList: {
    gap: 8,
    paddingBottom: 16,
  },
  productCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  productCardAdded: {
    borderColor: '#16a34a',
    backgroundColor: '#f0fdf4',
  },
  productCardInfo: {
    flex: 1,
  },
  productCardName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0f172a',
    marginBottom: 2,
  },
  productCardSku: {
    fontSize: 12,
    color: '#94a3b8',
    marginBottom: 4,
  },
  productCardMeta: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  productCardPrice: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1e40af',
  },
  productCardStock: {
    fontSize: 12,
    color: '#64748b',
  },
  outOfStockText: {
    color: '#dc2626',
  },
  addedBadge: {
    backgroundColor: '#dcfce7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginLeft: 8,
  },
  addedBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#16a34a',
  },
  emptySmall: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptySmallText: {
    fontSize: 14,
    color: '#94a3b8',
  },

  // Quantity Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  modalContent: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 24,
    width: '100%',
    maxWidth: 360,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: 13,
    color: '#64748b',
    marginBottom: 4,
  },
  modalPrice: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1e40af',
    marginBottom: 20,
  },
  modalLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 8,
  },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 24,
  },
  qtyButton: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  qtyButtonText: {
    fontSize: 22,
    fontWeight: '600',
    color: '#334155',
  },
  qtyInput: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    paddingVertical: 10,
    paddingHorizontal: 16,
    fontSize: 18,
    fontWeight: '600',
    color: '#0f172a',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
  },
  modalCancelButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
  },
  modalCancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#64748b',
  },
  modalAddButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 10,
    backgroundColor: '#1e40af',
    alignItems: 'center',
  },
  modalAddText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ffffff',
  },

  // Review Step
  reviewContent: {
    paddingBottom: 32,
  },
  reviewSection: {
    marginBottom: 20,
  },
  reviewLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  reviewValue: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0f172a',
  },
  reviewItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 10,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  reviewItemInfo: {
    flex: 1,
    marginRight: 12,
  },
  reviewItemName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0f172a',
    marginBottom: 2,
  },
  reviewItemDetail: {
    fontSize: 13,
    color: '#64748b',
  },
  reviewItemRight: {
    alignItems: 'flex-end',
  },
  reviewItemTotal: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1e40af',
    marginBottom: 4,
  },
  removeText: {
    fontSize: 12,
    color: '#dc2626',
    fontWeight: '500',
  },
  paymentToggle: {
    flexDirection: 'row',
    gap: 12,
  },
  paymentOption: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 10,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    alignItems: 'center',
  },
  paymentOptionActive: {
    backgroundColor: '#1e40af',
    borderColor: '#1e40af',
  },
  paymentOptionText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#64748b',
  },
  paymentOptionTextActive: {
    color: '#ffffff',
  },
  input: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 15,
    color: '#0f172a',
  },
  textArea: {
    minHeight: 80,
    paddingTop: 12,
  },
  helperText: {
    fontSize: 12,
    color: '#94a3b8',
    marginTop: 4,
  },
  totalsCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    marginTop: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  totalLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  totalLineLabel: {
    fontSize: 14,
    color: '#64748b',
  },
  totalLineValue: {
    fontSize: 14,
    fontWeight: '500',
    color: '#0f172a',
  },
  discountValue: {
    color: '#dc2626',
  },
  grandTotalLine: {
    marginTop: 4,
    paddingTop: 12,
    borderTopWidth: 2,
    borderTopColor: '#e2e8f0',
  },
  grandTotalLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
  },
  grandTotalValue: {
    fontSize: 22,
    fontWeight: '700',
    color: '#1e40af',
  },

  // Confirm Step
  confirmContent: {
    paddingBottom: 32,
  },
  confirmCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
    marginBottom: 16,
  },
  confirmDraftNumber: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: 16,
    textAlign: 'center',
  },
  confirmRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  confirmLabel: {
    fontSize: 14,
    color: '#64748b',
  },
  confirmValue: {
    fontSize: 14,
    fontWeight: '500',
    color: '#0f172a',
  },
  confirmTotalRow: {
    borderBottomWidth: 0,
    marginTop: 4,
    paddingTop: 12,
    borderTopWidth: 2,
    borderTopColor: '#e2e8f0',
  },
  confirmTotalLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
  },
  confirmTotalValue: {
    fontSize: 22,
    fontWeight: '700',
    color: '#1e40af',
  },
  confirmNote: {
    backgroundColor: '#eff6ff',
    borderRadius: 10,
    padding: 16,
    marginBottom: 24,
  },
  confirmNoteText: {
    fontSize: 13,
    color: '#1e40af',
    lineHeight: 20,
    textAlign: 'center',
  },
  saveButton: {
    backgroundColor: '#1e40af',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
  },
  saveButtonDisabled: {
    opacity: 0.5,
  },
  saveButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },

  // Navigation Bar
  navBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
  },
  backButton: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
  },
  backButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#334155',
  },
  nextButton: {
    paddingHorizontal: 32,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#1e40af',
  },
  nextButtonDisabled: {
    opacity: 0.4,
  },
  nextButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ffffff',
  },
})
