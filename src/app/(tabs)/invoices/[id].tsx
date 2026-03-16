import { useState, useEffect, useMemo } from 'react'
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Image,
} from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { database } from '@/db'
import { formatCurrency, formatDate } from '@/shared/utils'
import { useTranslation } from '@/i18n'
import { useTheme, type Colors } from '@/theme'
import { showToast } from '@/components/Toast'
import { runSync } from '@/sync/engine'
import { useInvoiceDraftStore } from '@/stores/invoice-draft'
import type Invoice from '@/db/models/Invoice'
import type InvoiceItem from '@/db/models/InvoiceItem'
import type Product from '@/db/models/Product'
import { useFeatureAccess } from '@/hooks/useFeatureAccess'
import type Quote from '@/db/models/Quote'
import type QuoteItem from '@/db/models/QuoteItem'

const PLACEHOLDER_IMAGE = require('@/../assets/img/placeholder.png')

function getStatusConfig(t: ReturnType<typeof useTranslation>['t'], c: Colors) {
  return {
    draft:     { label: t('status.draft'),     bg: c.infoBg,   color: c.info },
    sent:      { label: t('status.sent'),      bg: c.infoBg,   color: c.info },
    partial:   { label: t('status.partial'),   bg: c.infoBg,   color: c.info },
    paid:      { label: t('status.paid'),      bg: c.badge,    color: c.badgeText },
    overdue:   { label: t('status.overdue'),   bg: c.dangerBg, color: c.danger },
    cancelled: { label: t('status.cancelled'), bg: c.dangerBg, color: c.danger },
  }
}

interface ItemWithProductName extends InvoiceItem {
  productName?: string
  productThumbUrl?: string | null
}

export default function InvoiceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const STATUS_CONFIG = useMemo(() => getStatusConfig(t, colors), [t, colors])
  const [invoice, setInvoice] = useState<Invoice | null>(null)
  const [, setVersion] = useState(0)
  const [items, setItems] = useState<ItemWithProductName[]>([])
  const [clientName, setClientName] = useState<string>('')
  const { canUpdateInvoice, canDeleteInvoice, canCreateQuote } = useFeatureAccess()
  const [isLoading, setIsLoading] = useState(true)

  // Observe the invoice record reactively so the view updates after sync.
  // WatermelonDB emits the same Model reference with mutated _raw, so we
  // bump a version counter to force React to re-render.
  useEffect(() => {
    if (!id) return

    const sub = database
      .get<Invoice>('invoices')
      .findAndObserve(id)
      .subscribe({
        next: (inv) => {
          setInvoice(inv)
          setVersion((v) => v + 1)
          setIsLoading(false)
        },
        error: (error) => {
          if (__DEV__) console.warn('Failed to observe invoice:', error)
          setIsLoading(false)
        },
      })

    return () => sub.unsubscribe()
  }, [id])

  // Load client name whenever the invoice (and its clientId) changes
  useEffect(() => {
    if (!invoice) return
    let cancelled = false

    database.get('clients').find(invoice.clientId)
      .then((client) => { if (!cancelled) setClientName((client as any).name) })
      .catch(() => { if (!cancelled) setClientName(t('invoices.unknownClient')) })

    return () => { cancelled = true }
  }, [invoice?.clientId])

  // Load items whenever the invoice changes
  useEffect(() => {
    if (!invoice) return
    let cancelled = false

    async function loadItems() {
      try {
        const invItems = await database
          .get<InvoiceItem>('invoice_items')
          .query()
          .fetch()

        const filteredItems = invItems.filter((item) => item.invoiceId === invoice!.id)

        const allProducts = await database.get<Product>('products').query().fetch()
        const itemsWithNames: ItemWithProductName[] = []
        for (const item of filteredItems) {
          let productName = t('invoices.unknownProduct')
          let productThumbUrl: string | null = null
          const product = allProducts.find((p) => p.serverId === item.productId)
          if (product) {
            productName = product.name
            productThumbUrl = product.thumbUrl
          }
          const enriched = item as ItemWithProductName
          enriched.productName = productName
          enriched.productThumbUrl = productThumbUrl
          itemsWithNames.push(enriched)
        }

        if (!cancelled) setItems(itemsWithNames)
      } catch (error) {
        if (__DEV__) console.warn('Failed to load invoice items:', error)
      }
    }

    loadItems()
    return () => { cancelled = true }
  }, [invoice?.id])

  const handleEdit = async () => {
    if (!invoice) return
    const draftStore = useInvoiceDraftStore.getState()
    draftStore.reset()

    // Load client name
    let clientName = ''
    let clientPriceListId: string | null = null
    let clientSalesmanId: string | null = null
    try {
      const client = await database.get('clients').find(invoice.clientId)
      clientName = (client as any).name
      clientPriceListId = (client as any).priceListId ?? null
      clientSalesmanId = (client as any).salesmanId ?? null
    } catch {
      clientName = t('invoices.unknownClient')
    }

    draftStore.setClient(invoice.clientId, clientName, clientPriceListId, clientSalesmanId)

    // Restore invoice-level price list
    if (invoice.priceListId) {
      draftStore.setInvoicePriceList(invoice.priceListId)
    }

    // Load items into draft
    for (const item of items) {
      draftStore.addItem({
        productId: item.productId,
        productName: item.productName || '',
        productThumbUrl: item.productThumbUrl || null,
        sku: item.sku,
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        baseUnitPrice: item.baseUnitPrice,
        costPrice: item.costPrice,
        discountAmount: item.discountAmount,
        taxAmount: item.taxAmount,
        taxRate: item.taxRateValue,
        taxRateId: item.taxRateId,
        taxRateValue: item.taxRateValue,
        taxRateType: item.taxRateType as 'percentage' | 'fixed',
        manualDiscountType: item.manualDiscountType as 'percentage' | 'fixed' | null,
        manualDiscountValue: item.manualDiscountValue,
        total: item.total,
        priceListId: item.priceListId ?? null,
        sourcePriceListId: null,
        hasListPrice: item.baseUnitPrice !== item.unitPrice,
        appliedRulesJson: item.appliedRulesJson ?? null,
      })
    }

    draftStore.setPaymentType(invoice.paymentType as 'cash' | 'credit')
    draftStore.setDueDate(invoice.dueDate)
    draftStore.setNotes(invoice.notes)
    draftStore.setSalesmanId(invoice.salesmanId)

    // Restore payment details from paymentJson
    if (invoice.paymentJson) {
      try {
        const payment = JSON.parse(invoice.paymentJson)
        if (payment.method) draftStore.setPaymentMethod(payment.method)
        if (payment.account_id) draftStore.setPaymentAccountId(payment.account_id)
        if (payment.reference_number) draftStore.setReferenceNumber(payment.reference_number)
        if (payment.cash_tendered) draftStore.setCashTendered(payment.cash_tendered)
      } catch {
        // Invalid payment JSON, skip
      }
    }

    // Set editing mode
    useInvoiceDraftStore.setState({ editingInvoiceId: invoice.id })

    // Skip to review step since data is already loaded
    draftStore.setStep(2)
    router.push('/(tabs)/invoices/create')
  }

  const handleConvertToQuote = () => {
    if (!invoice) return
    Alert.alert(
      t('invoices.convertToQuote'),
      t('invoices.convertToQuoteConfirm'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('invoices.convertToQuote'),
          onPress: async () => {
            try {
              let newQuoteId: string | null = null
              await database.write(async () => {
                const now = new Date()
                const quoteNumber = `Cotización-${now.getFullYear()}-${String(now.getDate()).padStart(2, '0')}${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`

                // Create the quote
                const quote = await database.get<Quote>('quotes').create((q: any) => {
                  q.quoteNumber = quoteNumber
                  q.clientId = invoice.clientId
                  q.storeId = invoice.storeId
                  q.status = 'draft'
                  q.issueDate = invoice.issueDate
                  q.expiryDate = invoice.dueDate
                  q.subtotal = invoice.subtotal
                  q.taxAmount = invoice.taxAmount
                  q.total = invoice.total
                  q.notes = invoice.notes
                  q.tagsJson = invoice.tagsJson
                  q.metaJson = invoice.metaJson
                  q.isLocal = true
                  q.serverCreatedAt = Date.now()
                })
                newQuoteId = quote.id

                // Create quote items from invoice items
                const invoiceItems = await invoice.items.fetch()
                for (const item of invoiceItems as InvoiceItem[]) {
                  await database.get<QuoteItem>('quote_items').create((qi: any) => {
                    qi.quoteId = quote.id
                    qi.productId = item.productId
                    qi.sku = item.sku
                    qi.description = item.description
                    qi.quantity = item.quantity
                    qi.unitPrice = item.unitPrice
                    qi.discountAmount = item.discountAmount
                    qi.taxAmount = item.taxAmount
                    qi.total = item.total
                    qi.appliedRulesJson = item.appliedRulesJson
                  })
                }

                // Delete the original invoice and its items
                const allRecords = [...invoiceItems, invoice]
                await database.batch(
                  ...allRecords.map((r: any) => r.prepareMarkAsDeleted()),
                )
              })
              showToast(t('common.success'), 'success')
              runSync().catch((e) => console.warn('[sync] post-action sync failed:', e.message))
              // Navigate to the new quote detail
              if (newQuoteId) {
                router.replace(`/(tabs)/invoices/quote/${newQuoteId}`)
              } else {
                router.replace('/(tabs)/invoices')
              }
            } catch (error) {
              if (__DEV__) console.warn('Failed to convert invoice to quote:', error)
            }
          },
        },
      ],
    )
  }

  const handleDelete = () => {
    if (!invoice) return
    Alert.alert(
      t('invoices.deleteTitle'),
      t('invoices.deleteConfirm'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await database.write(async () => {
                const invoiceItems = await invoice.items.fetch()
                const allRecords = [...invoiceItems, invoice]
                await database.batch(
                  ...allRecords.map((r: any) => r.prepareMarkAsDeleted()),
                )
              })
              useInvoiceDraftStore.getState().reset()
              showToast(t('common.deleted'), 'success')
              runSync().catch((e) => console.warn('[sync] post-action sync failed:', e.message))
              router.back()
            } catch (error) {
              if (__DEV__) console.warn('Failed to delete invoice:', error)
            }
          },
        },
      ],
    )
  }

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <Stack.Screen options={{ title: t('invoices.invoice') }} />
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    )
  }

  if (!invoice) {
    return (
      <View style={styles.loadingContainer}>
        <Stack.Screen options={{ title: t('invoices.invoice') }} />
        <Text style={styles.errorText}>{t('invoices.invoiceNotFound')}</Text>
      </View>
    )
  }

  const status = STATUS_CONFIG[invoice.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.draft
  const displayNumber = invoice.invoiceNumber || t('status.draft')

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: displayNumber }} />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.invoiceNumber}>{displayNumber}</Text>
        <View style={styles.headerBadges}>
          <View style={[styles.statusBadge, { backgroundColor: status.bg }]}>
            <Text style={[styles.statusBadgeText, { color: status.color }]}>
              {status.label}
            </Text>
          </View>
          {invoice.isLocal && !invoice.syncErrorJson && (
            <View style={styles.unsyncedBadge}>
              <Text style={styles.unsyncedBadgeText}>{t('status.notSynced')}</Text>
            </View>
          )}
          {invoice.syncErrorJson && (
            <View style={[styles.unsyncedBadge, { backgroundColor: colors.dangerBg }]}>
              <Text style={[styles.unsyncedBadgeText, { color: colors.danger }]}>
                {t('invoices.syncError')}
              </Text>
            </View>
          )}
        </View>
        {invoice.syncErrorJson && (() => {
          let errors: Record<string, any> = {}
          try { errors = JSON.parse(invoice.syncErrorJson) } catch {}
          return (
            <View style={styles.syncErrorContainer}>
              <Text style={[styles.syncErrorText, { fontFamily: 'DMSans_600SemiBold', fontWeight: '600', marginBottom: 4 }]}>
                {t('invoices.syncErrors')}
              </Text>
              {Object.entries(errors).map(([key, value]) => (
                <Text key={key} style={styles.syncErrorText}>
                  {key}: {typeof value === 'object' ? JSON.stringify(value) : String(value)}
                </Text>
              ))}
            </View>
          )
        })()}
      </View>

      {/* Client & Dates */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('invoices.details')}</Text>
        <View style={styles.infoCard}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('invoices.client')}</Text>
            <Text style={styles.infoValue}>{clientName}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('invoices.paymentType')}</Text>
            <Text style={styles.infoValue}>
              {invoice.paymentType === 'cash' ? t('invoices.cash') : t('invoices.credit')}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('invoices.issueDate')}</Text>
            <Text style={styles.infoValue}>{formatDate(invoice.issueDate)}</Text>
          </View>
          {invoice.dueDate && (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('invoices.dueDate')}</Text>
              <Text style={styles.infoValue}>{formatDate(invoice.dueDate)}</Text>
            </View>
          )}
          {invoice.invoiceNumber && (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('invoices.invoiceNumber')}</Text>
              <Text style={styles.infoValue}>{invoice.invoiceNumber}</Text>
            </View>
          )}
          {invoice.isLocal && (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('invoices.status')}</Text>
              <Text style={styles.infoValue}>{t('status.local')}</Text>
            </View>
          )}
        </View>
      </View>

      {/* Line Items */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>
          {t('invoices.items', { count: items.length })}
        </Text>
        <View style={styles.infoCard}>
          {items.length === 0 ? (
            <Text style={styles.noDataText}>{t('invoices.noItems')}</Text>
          ) : (
            items.map((item, index) => (
              <View
                key={item.id}
                style={[
                  styles.itemRow,
                  index === items.length - 1 && styles.lastItemRow,
                ]}
              >
                <Image
                  source={item.productThumbUrl ? { uri: item.productThumbUrl } : PLACEHOLDER_IMAGE}
                  style={styles.itemImage}
                />
                <View style={styles.itemInfo}>
                  <Text style={styles.itemName} numberOfLines={1}>
                    {item.productName}
                  </Text>
                  <Text style={styles.itemDetails}>
                    {item.quantity} x {formatCurrency(item.unitPrice)}
                    {item.discountAmount > 0
                      ? ` (-${formatCurrency(item.discountAmount)})`
                      : ''}
                  </Text>
                </View>
                <Text style={styles.itemTotal}>
                  {formatCurrency(item.total)}
                </Text>
              </View>
            ))
          )}
        </View>
      </View>

      {/* Totals */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('invoices.totals')}</Text>
        <View style={styles.infoCard}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('invoices.subtotal')}</Text>
            <Text style={styles.infoValue}>
              {formatCurrency(invoice.subtotal)}
            </Text>
          </View>
          {invoice.discountAmount > 0 && (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('invoices.discount')}</Text>
              <Text style={[styles.infoValue, styles.discountText]}>
                -{formatCurrency(invoice.discountAmount)}
              </Text>
            </View>
          )}
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('invoices.tax')}</Text>
            <Text style={styles.infoValue}>
              {formatCurrency(invoice.taxAmount)}
            </Text>
          </View>
          <View style={[styles.infoRow, styles.totalRow]}>
            <Text style={styles.totalLabel}>{t('invoices.total')}</Text>
            <Text style={styles.totalValue}>
              {formatCurrency(invoice.total)}
            </Text>
          </View>
        </View>
      </View>

      {/* Notes */}
      {invoice.notes && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('invoices.notes')}</Text>
          <View style={styles.infoCard}>
            <Text style={styles.notesText}>{invoice.notes}</Text>
          </View>
        </View>
      )}

      {/* Actions: local records can always be edited/deleted; synced records require permissions */}
      {(invoice.isLocal || canUpdateInvoice || canDeleteInvoice) && (
        <View style={{ gap: 12 }}>
          {(invoice.isLocal || canUpdateInvoice) && (
            <TouchableOpacity style={styles.editButton} onPress={handleEdit}>
              <Text style={styles.editButtonText}>{t('invoices.editInvoice')}</Text>
            </TouchableOpacity>
          )}
          {invoice.isLocal && canCreateQuote && (
            <TouchableOpacity style={styles.convertButton} onPress={handleConvertToQuote}>
              <Text style={styles.convertButtonText}>{t('invoices.convertToQuote')}</Text>
            </TouchableOpacity>
          )}
          {(invoice.isLocal || canDeleteInvoice) && (
            <TouchableOpacity style={styles.deleteButton} onPress={handleDelete}>
              <Text style={styles.deleteButtonText}>{t('common.delete')}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </ScrollView>
  )
}

const createStyles = (c: Colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: c.bgSecondary,
  },
  content: {
    padding: 28,
    paddingBottom: 40,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: c.bgSecondary,
  },
  errorText: {
    fontSize: 16,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textSecondary,
    marginTop: 16,
  },
  header: {
    marginBottom: 24,
  },
  invoiceNumber: {
    fontSize: 28,
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
    color: c.text,
    marginBottom: 8,
    letterSpacing: -1.12,
  },
  headerBadges: {
    flexDirection: 'row',
    gap: 8,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
  },
  statusBadgeText: {
    fontSize: 13,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
    letterSpacing: 0.66,
  },
  unsyncedBadge: {
    backgroundColor: c.badge,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
  },
  unsyncedBadgeText: {
    fontSize: 13,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
    color: c.badgeText,
    letterSpacing: 0.66,
  },
  syncErrorContainer: {
    marginTop: 12,
    backgroundColor: c.dangerBg,
    borderRadius: 14,
    padding: 12,
  },
  syncErrorText: {
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.danger,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.88,
    marginBottom: 12,
  },
  infoCard: {
    backgroundColor: c.card,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: c.border,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.borderLight,
  },
  infoLabel: {
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textSecondary,
  },
  infoValue: {
    fontSize: 14,
    fontFamily: 'DMSans_500Medium',
    fontWeight: '500',
    color: c.text,
    flex: 1,
    textAlign: 'right',
    marginLeft: 16,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.borderLight,
  },
  lastItemRow: {
    borderBottomWidth: 0,
  },
  itemImage: {
    width: 40,
    height: 40,
    borderRadius: 6,
    backgroundColor: c.bgSecondary,
    marginRight: 12,
  },
  itemInfo: {
    flex: 1,
    marginRight: 16,
  },
  itemName: {
    fontSize: 14,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
    color: c.text,
    marginBottom: 2,
  },
  itemDetails: {
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textMuted,
  },
  itemTotal: {
    fontSize: 14,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
    color: c.text,
  },
  totalRow: {
    borderBottomWidth: 0,
    paddingTop: 12,
    marginTop: 4,
    borderTopWidth: 2,
    borderTopColor: c.border,
  },
  totalLabel: {
    fontSize: 16,
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
    color: c.text,
  },
  totalValue: {
    fontSize: 20,
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
    color: c.primary,
    letterSpacing: -0.8,
  },
  discountText: {
    color: c.danger,
  },
  notesText: {
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.text,
    lineHeight: 22,
  },
  noDataText: {
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textMuted,
    fontStyle: 'italic',
    paddingVertical: 4,
  },
  editButton: {
    backgroundColor: c.primary,
    borderRadius: 18,
    padding: 18,
    alignItems: 'center' as const,
  },
  editButtonText: {
    color: c.primaryText,
    fontSize: 16,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600' as const,
  },
  convertButton: {
    backgroundColor: c.card,
    borderRadius: 18,
    padding: 18,
    alignItems: 'center' as const,
    borderWidth: 1,
    borderColor: c.border,
  },
  convertButtonText: {
    color: c.text,
    fontSize: 16,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600' as const,
  },
  deleteButton: {
    backgroundColor: c.danger,
    borderRadius: 18,
    padding: 18,
    alignItems: 'center' as const,
  },
  deleteButtonText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600' as const,
  },
})
