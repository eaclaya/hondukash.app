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
import { formatCurrency, toISODate, calculateTaxAmount, calculateLineTotal, matchesKeywords } from '@/shared/utils'
import { resolveProductPrice } from '@/shared/utils/calculations'
import { useTranslation } from '@/i18n'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { showToast } from '@/components/Toast'
import { useTheme } from '@/theme'
import type { Colors } from '@/theme'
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
  const { colors } = useTheme()
  const stepStl = useMemo(() => createStepStyles(colors), [colors])
  const steps = [
    t('createInvoice.stepClient'),
    t('createInvoice.stepProducts'),
    t('createInvoice.stepReview'),
    t('createInvoice.stepConfirm'),
  ]

  return (
    <View style={stepStl.container}>
      {steps.map((label, index) => (
        <View key={label} style={stepStl.stepWrapper}>
          <View
            style={[
              stepStl.dot,
              index <= currentStep && stepStl.dotActive,
              index < currentStep && stepStl.dotCompleted,
            ]}
          >
            <Text
              style={[
                stepStl.dotText,
                index <= currentStep && stepStl.dotTextActive,
              ]}
            >
              {index < currentStep ? '\u2713' : String(index + 1)}
            </Text>
          </View>
          <Text
            style={[
              stepStl.label,
              index <= currentStep && stepStl.labelActive,
            ]}
          >
            {label}
          </Text>
          {index < steps.length - 1 && (
            <View
              style={[
                stepStl.connector,
                index < currentStep && stepStl.connectorActive,
              ]}
            />
          )}
        </View>
      ))}
    </View>
  )
}

const createStepStyles = (c: Colors) =>
  StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 16,
      paddingHorizontal: 20,
      backgroundColor: c.card,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    stepWrapper: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    dot: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: c.border,
      justifyContent: 'center',
      alignItems: 'center',
    },
    dotActive: {
      backgroundColor: c.primary,
    },
    dotCompleted: {
      backgroundColor: c.statusActive,
    },
    dotText: {
      fontSize: 12,
      fontWeight: '700',
      color: c.textMuted,
    },
    dotTextActive: {
      color: c.primaryText,
    },
    label: {
      fontSize: 11,
      color: c.textMuted,
      marginLeft: 4,
      fontWeight: '500',
    },
    labelActive: {
      color: c.text,
    },
    connector: {
      width: 16,
      height: 2,
      backgroundColor: c.border,
      marginHorizontal: 4,
    },
    connectorActive: {
      backgroundColor: c.statusActive,
    },
  })

// ---------- Step 0: Select Client ----------

function SelectClientStep() {
  const draft = useInvoiceDraftStore()
  const router = useRouter()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const s = useMemo(() => createStyles(colors), [colors])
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
          <Text style={s.selectedBannerText}>
            {t('createInvoice.selected', { name: draft.clientName ?? '' })}
          </Text>
        </View>
      )}

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.clientList}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[
              s.clientCard,
              draft.clientId === item.id && s.clientCardSelected,
            ]}
            onPress={() => handleSelect(item)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${t('createInvoice.selectClient')} ${item.name}`}
          >
            <View style={s.clientAvatar}>
              <Text style={s.clientAvatarText}>
                {item.name.charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={s.clientInfo}>
              <Text style={s.clientCardName}>{item.name}</Text>
              {item.phone && (
                <Text style={s.clientCardDetail}>{item.phone}</Text>
              )}
              {item.email && (
                <Text style={s.clientCardDetail} numberOfLines={1}>
                  {item.email}
                </Text>
              )}
            </View>
            {draft.clientId === item.id && (
              <Text style={s.checkmark}>{'\u2713'}</Text>
            )}
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View style={s.emptySmall}>
            <Text style={s.emptySmallText}>{t('createInvoice.noClientsFound')}</Text>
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
  const { colors } = useTheme()
  const s = useMemo(() => createStyles(colors), [colors])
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
    return products.filter((p) =>
      matchesKeywords(search, p.name, p.sku, p.barcode, p.description)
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
          const ps = getProductStoreInfo(item.id)
          const { price: displayPrice } = getResolvedPrice(item)
          const added = isAlreadyAdded(item.id)

          return (
            <TouchableOpacity
              style={[s.productCard, added && s.productCardAdded]}
              onPress={() => handleTapProduct(item)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`${t('createInvoice.addProducts')} ${item.name}`}
            >
              <View style={s.productCardInfo}>
                <Text style={s.productCardName} numberOfLines={1}>
                  {item.name}
                </Text>
                {item.sku && (
                  <Text style={s.productCardSku}>{item.sku}</Text>
                )}
                <View style={s.productCardMeta}>
                  <Text style={s.productCardPrice}>
                    {formatCurrency(displayPrice)}
                  </Text>
                  {ps && !item.isService && (
                    <Text
                      style={[
                        s.productCardStock,
                        ps.quantity <= 0 && s.outOfStockText,
                      ]}
                    >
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
          )
        }}
        ListEmptyComponent={
          <View style={s.emptySmall}>
            <Text style={s.emptySmallText}>{t('createInvoice.noProductsFound')}</Text>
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
        <View style={s.modalOverlay}>
          <View style={s.modalContent}>
            <Text style={s.modalTitle}>
              {selectedProduct?.name}
            </Text>
            {selectedPS && !selectedProduct?.isService && (
              <Text style={s.modalSubtitle}>
                {t('createInvoice.available', { count: selectedPS.quantity })}
              </Text>
            )}
            <Text style={s.modalPrice}>
              {t('createInvoice.price', { amount: formatCurrency(selectedProduct ? getResolvedPrice(selectedProduct).price : 0) })}
            </Text>

            <Text style={s.modalLabel}>{t('createInvoice.quantity')}</Text>
            <View style={s.qtyRow}>
              <TouchableOpacity
                style={s.qtyButton}
                onPress={() => {
                  const v = Math.max(1, parseInt(quantity, 10) - 1)
                  setQuantity(String(isNaN(v) ? 1 : v))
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
                  const v = parseInt(quantity, 10) + 1
                  setQuantity(String(isNaN(v) ? 1 : v))
                }}
                accessibilityRole="button"
                accessibilityLabel="+"
              >
                <Text style={s.qtyButtonText}>+</Text>
              </TouchableOpacity>
            </View>

            <View style={s.modalActions}>
              <TouchableOpacity
                style={s.modalCancelButton}
                onPress={() => setQtyModalVisible(false)}
                accessibilityRole="button"
              >
                <Text style={s.modalCancelText}>{t('common.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={s.modalAddButton}
                onPress={handleAddItem}
                accessibilityRole="button"
              >
                <Text style={s.modalAddText}>{t('createInvoice.addToInvoice')}</Text>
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
  const { colors } = useTheme()
  const s = useMemo(() => createStyles(colors), [colors])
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
      style={s.stepContainer}
      contentContainerStyle={s.reviewContent}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={s.stepTitle}>{t('createInvoice.reviewInvoice')}</Text>

      {/* Client */}
      <View style={s.reviewSection}>
        <Text style={s.reviewLabel}>{t('invoices.client')}</Text>
        <Text style={s.reviewValue}>{draft.clientName}</Text>
      </View>

      {/* Items */}
      <View style={s.reviewSection}>
        <Text style={s.reviewLabel}>
          {t('invoices.items', { count: draft.items.length })}
        </Text>
        {draft.items.map((item, index) => (
          <View key={index} style={s.reviewItem}>
            <View style={s.reviewItemInfo}>
              <Text style={s.reviewItemName}>{item.productName}</Text>
              <Text style={s.reviewItemDetail}>
                {item.quantity} x {formatCurrency(item.unitPrice)}
                {item.taxRate > 0 ? ` + ${item.taxRate}% ${t('invoices.tax').toLowerCase()}` : ''}
              </Text>
            </View>
            <View style={s.reviewItemRight}>
              <Text style={s.reviewItemTotal}>
                {formatCurrency(item.total)}
              </Text>
              <TouchableOpacity
                onPress={() => handleRemoveItem(index)}
                accessibilityRole="button"
                accessibilityLabel={`${t('common.remove')} ${item.productName}`}
              >
                <Text style={s.removeText}>{t('common.remove')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </View>

      {/* Payment Type */}
      <View style={s.reviewSection}>
        <Text style={s.reviewLabel}>{t('createInvoice.paymentType')}</Text>
        <View style={s.paymentToggle}>
          <TouchableOpacity
            style={[
              s.paymentOption,
              draft.paymentType === 'cash' && s.paymentOptionActive,
            ]}
            onPress={() => draft.setPaymentType('cash')}
            accessibilityRole="radio"
            accessibilityState={{ selected: draft.paymentType === 'cash' }}
          >
            <Text
              style={[
                s.paymentOptionText,
                draft.paymentType === 'cash' && s.paymentOptionTextActive,
              ]}
            >
              {t('invoices.cash')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              s.paymentOption,
              draft.paymentType === 'credit' && s.paymentOptionActive,
            ]}
            onPress={() => draft.setPaymentType('credit')}
            accessibilityRole="radio"
            accessibilityState={{ selected: draft.paymentType === 'credit' }}
          >
            <Text
              style={[
                s.paymentOptionText,
                draft.paymentType === 'credit' && s.paymentOptionTextActive,
              ]}
            >
              {t('invoices.credit')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Due Date (credit only) */}
      {draft.paymentType === 'credit' && (
        <View style={s.reviewSection}>
          <Text style={s.reviewLabel}>{t('createInvoice.dueDateLabel')}</Text>
          <TextInput
            style={s.input}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.placeholder}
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
          <Text style={s.helperText}>{t('createInvoice.dueDateFormat')}</Text>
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

      {/* Totals */}
      <View style={s.totalsCard}>
        <View style={s.totalLine}>
          <Text style={s.totalLineLabel}>{t('invoices.subtotal')}</Text>
          <Text style={s.totalLineValue}>
            {formatCurrency(draft.subtotal)}
          </Text>
        </View>
        {draft.discountAmount > 0 && (
          <View style={s.totalLine}>
            <Text style={s.totalLineLabel}>{t('invoices.discount')}</Text>
            <Text style={[s.totalLineValue, s.discountValue]}>
              -{formatCurrency(draft.discountAmount)}
            </Text>
          </View>
        )}
        <View style={s.totalLine}>
          <Text style={s.totalLineLabel}>{t('invoices.tax')}</Text>
          <Text style={s.totalLineValue}>
            {formatCurrency(draft.taxAmount)}
          </Text>
        </View>
        <View style={[s.totalLine, s.grandTotalLine]}>
          <Text style={s.grandTotalLabel}>{t('invoices.total')}</Text>
          <Text style={s.grandTotalValue}>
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
  const { colors } = useTheme()
  const s = useMemo(() => createStyles(colors), [colors])

  return (
    <ScrollView
      style={s.stepContainer}
      contentContainerStyle={s.confirmContent}
    >
      <Text style={s.stepTitle}>{t('createInvoice.confirmInvoice')}</Text>

      <View style={s.confirmCard}>
        <Text style={s.confirmDraftNumber}>{t('invoices.draft')}</Text>

        <View style={s.confirmRow}>
          <Text style={s.confirmLabel}>{t('invoices.client')}</Text>
          <Text style={s.confirmValue}>{draft.clientName}</Text>
        </View>

        <View style={s.confirmRow}>
          <Text style={s.confirmLabel}>{t('invoices.items', { count: draft.items.length })}</Text>
          <Text style={s.confirmValue}>{draft.items.length}</Text>
        </View>

        <View style={s.confirmRow}>
          <Text style={s.confirmLabel}>{t('createInvoice.payment')}</Text>
          <Text style={s.confirmValue}>
            {draft.paymentType === 'cash' ? t('invoices.cash') : t('invoices.credit')}
          </Text>
        </View>

        {draft.paymentType === 'credit' && draft.dueDate && (
          <View style={s.confirmRow}>
            <Text style={s.confirmLabel}>{t('createInvoice.dueDateLabel')}</Text>
            <Text style={s.confirmValue}>{draft.dueDate}</Text>
          </View>
        )}

        <View style={[s.confirmRow, s.confirmTotalRow]}>
          <Text style={s.confirmTotalLabel}>{t('invoices.total')}</Text>
          <Text style={s.confirmTotalValue}>
            {formatCurrency(draft.total)}
          </Text>
        </View>
      </View>

      <View style={s.confirmNote}>
        <Text style={s.confirmNoteText}>
          {t('createInvoice.draftSaveNote')}
        </Text>
      </View>

      <TouchableOpacity
        style={[s.saveButton, isSaving && s.saveButtonDisabled]}
        onPress={onSave}
        disabled={isSaving}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={t('createInvoice.saveDraft')}
      >
        <Text style={s.saveButtonText}>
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
  const { isConnected } = useNetworkStatus()
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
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
      if (!isConnected) {
        showToast(t('common.savedOffline'), 'info')
      }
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

const createStyles = (c: Colors) =>
  StyleSheet.create({
    flex: {
      flex: 1,
      backgroundColor: c.bgSecondary,
    },
    cancelButton: {
      fontSize: 16,
      color: c.danger,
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
      color: c.text,
      marginBottom: 12,
    },
    quickCreateButton: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      backgroundColor: c.badge,
      borderRadius: 8,
    },
    quickCreateText: {
      fontSize: 13,
      fontWeight: '600',
      color: c.primary,
    },
    searchInput: {
      backgroundColor: c.bg,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 16,
      paddingVertical: 12,
      fontSize: 15,
      color: c.text,
      marginBottom: 12,
    },
    selectedBanner: {
      backgroundColor: c.badge,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 8,
      marginBottom: 12,
    },
    selectedBannerText: {
      fontSize: 14,
      fontWeight: '600',
      color: c.statusActive,
    },
    clientList: {
      gap: 8,
      paddingBottom: 16,
    },
    clientCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.card,
      borderRadius: 10,
      padding: 14,
      borderWidth: 1,
      borderColor: c.border,
    },
    clientCardSelected: {
      borderColor: c.primary,
      backgroundColor: c.badge,
    },
    clientAvatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: c.primary,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 12,
    },
    clientAvatarText: {
      fontSize: 16,
      fontWeight: '700',
      color: c.primaryText,
    },
    clientInfo: {
      flex: 1,
    },
    clientCardName: {
      fontSize: 15,
      fontWeight: '600',
      color: c.text,
      marginBottom: 2,
    },
    clientCardDetail: {
      fontSize: 13,
      color: c.textSecondary,
    },
    checkmark: {
      fontSize: 20,
      fontWeight: '700',
      color: c.primary,
      marginLeft: 8,
    },
    itemsSummary: {
      backgroundColor: c.badge,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 8,
      marginBottom: 12,
    },
    itemsSummaryText: {
      fontSize: 14,
      fontWeight: '600',
      color: c.primary,
      textAlign: 'center',
    },
    productList: {
      gap: 8,
      paddingBottom: 16,
    },
    productCard: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.card,
      borderRadius: 10,
      padding: 14,
      borderWidth: 1,
      borderColor: c.border,
    },
    productCardAdded: {
      borderColor: c.statusActive,
      backgroundColor: c.badge,
    },
    productCardInfo: {
      flex: 1,
    },
    productCardName: {
      fontSize: 15,
      fontWeight: '600',
      color: c.text,
      marginBottom: 2,
    },
    productCardSku: {
      fontSize: 12,
      color: c.textMuted,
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
      color: c.primary,
    },
    productCardStock: {
      fontSize: 12,
      color: c.textSecondary,
    },
    outOfStockText: {
      color: c.danger,
    },
    addedBadge: {
      backgroundColor: c.badge,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
      marginLeft: 8,
    },
    addedBadgeText: {
      fontSize: 11,
      fontWeight: '600',
      color: c.statusActive,
    },
    emptySmall: {
      alignItems: 'center',
      paddingVertical: 40,
    },
    emptySmallText: {
      fontSize: 14,
      color: c.textMuted,
    },

    // Quantity Modal
    modalOverlay: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'center',
      alignItems: 'center',
      padding: 32,
    },
    modalContent: {
      backgroundColor: c.card,
      borderRadius: 16,
      padding: 24,
      width: '100%',
      maxWidth: 360,
    },
    modalTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: c.text,
      marginBottom: 4,
    },
    modalSubtitle: {
      fontSize: 13,
      color: c.textSecondary,
      marginBottom: 4,
    },
    modalPrice: {
      fontSize: 15,
      fontWeight: '600',
      color: c.primary,
      marginBottom: 20,
    },
    modalLabel: {
      fontSize: 14,
      fontWeight: '600',
      color: c.textSecondary,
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
      backgroundColor: c.bgSecondary,
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: c.border,
    },
    qtyButtonText: {
      fontSize: 22,
      fontWeight: '600',
      color: c.textSecondary,
    },
    qtyInput: {
      flex: 1,
      backgroundColor: c.bg,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.border,
      paddingVertical: 10,
      paddingHorizontal: 16,
      fontSize: 18,
      fontWeight: '600',
      color: c.text,
    },
    modalActions: {
      flexDirection: 'row',
      gap: 12,
    },
    modalCancelButton: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: 10,
      backgroundColor: c.bgSecondary,
      alignItems: 'center',
    },
    modalCancelText: {
      fontSize: 15,
      fontWeight: '600',
      color: c.textSecondary,
    },
    modalAddButton: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: 10,
      backgroundColor: c.primary,
      alignItems: 'center',
    },
    modalAddText: {
      fontSize: 15,
      fontWeight: '600',
      color: c.primaryText,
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
      color: c.textSecondary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
      marginBottom: 8,
    },
    reviewValue: {
      fontSize: 16,
      fontWeight: '600',
      color: c.text,
    },
    reviewItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: c.card,
      borderRadius: 10,
      padding: 14,
      marginBottom: 8,
      borderWidth: 1,
      borderColor: c.border,
    },
    reviewItemInfo: {
      flex: 1,
      marginRight: 12,
    },
    reviewItemName: {
      fontSize: 14,
      fontWeight: '600',
      color: c.text,
      marginBottom: 2,
    },
    reviewItemDetail: {
      fontSize: 13,
      color: c.textSecondary,
    },
    reviewItemRight: {
      alignItems: 'flex-end',
    },
    reviewItemTotal: {
      fontSize: 15,
      fontWeight: '700',
      color: c.primary,
      marginBottom: 4,
    },
    removeText: {
      fontSize: 12,
      color: c.danger,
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
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center',
    },
    paymentOptionActive: {
      backgroundColor: c.primary,
      borderColor: c.primary,
    },
    paymentOptionText: {
      fontSize: 15,
      fontWeight: '600',
      color: c.textSecondary,
    },
    paymentOptionTextActive: {
      color: c.primaryText,
    },
    input: {
      backgroundColor: c.bg,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 16,
      paddingVertical: 12,
      fontSize: 15,
      color: c.text,
    },
    textArea: {
      minHeight: 80,
      paddingTop: 12,
    },
    helperText: {
      fontSize: 12,
      color: c.textMuted,
      marginTop: 4,
    },
    totalsCard: {
      backgroundColor: c.card,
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
      color: c.textSecondary,
    },
    totalLineValue: {
      fontSize: 14,
      fontWeight: '500',
      color: c.text,
    },
    discountValue: {
      color: c.danger,
    },
    grandTotalLine: {
      marginTop: 4,
      paddingTop: 12,
      borderTopWidth: 2,
      borderTopColor: c.border,
    },
    grandTotalLabel: {
      fontSize: 16,
      fontWeight: '700',
      color: c.text,
    },
    grandTotalValue: {
      fontSize: 22,
      fontWeight: '700',
      color: c.primary,
    },

    // Confirm Step
    confirmContent: {
      paddingBottom: 32,
    },
    confirmCard: {
      backgroundColor: c.card,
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
      color: c.text,
      marginBottom: 16,
      textAlign: 'center',
    },
    confirmRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: c.borderLight,
    },
    confirmLabel: {
      fontSize: 14,
      color: c.textSecondary,
    },
    confirmValue: {
      fontSize: 14,
      fontWeight: '500',
      color: c.text,
    },
    confirmTotalRow: {
      borderBottomWidth: 0,
      marginTop: 4,
      paddingTop: 12,
      borderTopWidth: 2,
      borderTopColor: c.border,
    },
    confirmTotalLabel: {
      fontSize: 16,
      fontWeight: '700',
      color: c.text,
    },
    confirmTotalValue: {
      fontSize: 22,
      fontWeight: '700',
      color: c.primary,
    },
    confirmNote: {
      backgroundColor: c.badge,
      borderRadius: 10,
      padding: 16,
      marginBottom: 24,
    },
    confirmNoteText: {
      fontSize: 13,
      color: c.primary,
      lineHeight: 20,
      textAlign: 'center',
    },
    saveButton: {
      backgroundColor: c.primary,
      borderRadius: 12,
      paddingVertical: 16,
      alignItems: 'center',
    },
    saveButtonDisabled: {
      opacity: 0.5,
    },
    saveButtonText: {
      color: c.primaryText,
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
      backgroundColor: c.card,
      borderTopWidth: 1,
      borderTopColor: c.border,
    },
    backButton: {
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderRadius: 10,
      backgroundColor: c.bgSecondary,
    },
    backButtonText: {
      fontSize: 15,
      fontWeight: '600',
      color: c.textSecondary,
    },
    nextButton: {
      paddingHorizontal: 32,
      paddingVertical: 12,
      borderRadius: 10,
      backgroundColor: c.primary,
    },
    nextButtonDisabled: {
      opacity: 0.4,
    },
    nextButtonText: {
      fontSize: 15,
      fontWeight: '600',
      color: c.primaryText,
    },
  })
