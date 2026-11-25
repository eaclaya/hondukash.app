import { useState, useEffect, useMemo } from 'react'
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { database } from '@/db'
import { formatDate } from '@/shared/utils'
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

import {
  Badge,
  DocumentSummary,
  Section,
  InfoRow,
  ItemsSection,
  TotalsSection,
  NotesSection,
  StickyActionBar,
  ActionsSheet,
  STICKY_BAR_HEIGHT,
  type DocumentAction,
} from '@/components/DocumentDetail'
import { shareDocument, sendDocumentByWhatsApp } from '@/shared/utils/documentShare'
import SyncErrorNotice from '@/components/SyncErrorNotice'
import { isParked } from '@/sync/syncState'

const PENDING_STATUSES = ['sent', 'partial', 'overdue']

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
  const [clientPhone, setClientPhone] = useState<string | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const insets = useSafeAreaInsets()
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
      .then((client) => {
        if (cancelled) return
        setClientName((client as any).name)
        setClientPhone((client as any).phone ?? null)
      })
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

  // Send a parked sale again as it is, e.g. once stock arrived or a client was approved.
  const handleRetry = async () => {
    if (!invoice) return
    await database.write(async () => {
      await invoice.update((inv: any) => {
        inv.syncErrorJson = null
      })
    })
    runSync().catch((e) => console.warn('[sync] retry failed:', e.message))
    showToast(t('invoices.retryQueued'), 'info')
  }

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
        typedUnitPrice: item.priceOverridden ? item.unitPrice : null,
      })
    }
    draftStore.setInvoiceType(invoice.invoiceTypeId ?? null)
    try {
      const name = invoice.metaJson ? JSON.parse(invoice.metaJson)?.client_name : null
      if (typeof name === 'string') draftStore.setTypedClientName(name)
    } catch {
      // No typed name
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

  const shareable = {
    title: `${t('invoices.invoice')} ${displayNumber}`,
    clientName,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    items: items.map((i) => ({ name: i.productName || '', quantity: i.quantity, total: i.total })),
    total: invoice.total,
    totalLabel: t('invoices.total'),
  }

  // Once the server has the sale, the device cannot change it: the push ignores edits and deletes
  // of a synced document, so allowing them only made the phone disagree with the books.
  const onServer = !!invoice.serverId
  const canEdit = !onServer && (invoice.isLocal || canUpdateInvoice)
  const canDelete = !onServer && (invoice.isLocal || canDeleteInvoice)
  const parked = isParked(invoice.syncErrorJson)
  const sequence = (() => {
    try {
      return invoice.sequenceJson ? (JSON.parse(invoice.sequenceJson) as { identifier?: string; limit_date?: string }) : null
    } catch {
      return null
    }
  })()
  const actions: Record<string, DocumentAction | null> = {
    share: { key: 'share', label: t('invoices.shareSummary'), onPress: () => shareDocument(shareable) },
    whatsapp: { key: 'whatsapp', label: t('invoices.sendWhatsApp'), onPress: () => sendDocumentByWhatsApp(shareable, clientPhone) },
    retry: parked ? { key: 'retry', label: t('invoices.retrySend'), onPress: handleRetry } : null,
    edit: canEdit ? { key: 'edit', label: t('invoices.editInvoice'), onPress: handleEdit } : null,
    convert: invoice.isLocal && canCreateQuote ? { key: 'convert', label: t('invoices.convertToQuote'), onPress: handleConvertToQuote } : null,
    delete: canDelete ? { key: 'delete', label: t('common.delete'), onPress: handleDelete, destructive: true } : null,
  }

  // One primary action that fits the document state
  const primaryKey =
    invoice.status === 'paid'
      ? 'share'
      : PENDING_STATUSES.includes(invoice.status) && !invoice.isLocal
        ? 'whatsapp'
        : parked && actions.edit
          ? 'edit'
          : actions.edit
          ? 'edit'
          : 'share'
  const primary = actions[primaryKey]!
  const moreActions = Object.values(actions).filter((a): a is DocumentAction => !!a && a.key !== primaryKey)

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: displayNumber }} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: STICKY_BAR_HEIGHT + insets.bottom + 16 }]}
      >
        {/* Summary — the number is the screen title, so it isn't repeated here */}
        <DocumentSummary
          total={invoice.total}
          title={clientName}
          subtitle={formatDate(invoice.issueDate)}
          badges={
            <>
              <Badge label={status.label} bg={status.bg} color={status.color} />
              {invoice.isLocal && !invoice.syncErrorJson && (
                <Badge label={t('status.notSynced')} bg={colors.badge} color={colors.badgeText} />
              )}
              {invoice.syncErrorJson && (
                <Badge label={t('invoices.syncError')} bg={colors.dangerBg} color={colors.danger} />
              )}
            </>
          }
        >
          {invoice.syncErrorJson && <SyncErrorNotice json={invoice.syncErrorJson} />}
        </DocumentSummary>

        {/* Customer / dates / payment */}
        <Section title={t('invoices.details')}>
          <InfoRow label={t('invoices.client')} value={clientName} />
          <InfoRow
            label={t('invoices.paymentType')}
            value={invoice.paymentType === 'cash' ? t('invoices.cash') : t('invoices.credit')}
          />
          <InfoRow label={t('invoices.issueDate')} value={formatDate(invoice.issueDate)} last={!invoice.dueDate && !invoice.isLocal} />
          {invoice.dueDate && (
            <InfoRow label={t('invoices.dueDate')} value={formatDate(invoice.dueDate)} last={!invoice.isLocal} />
          )}
          {sequence?.identifier && (
            <InfoRow label="CAI" value={sequence.identifier} last={!invoice.isLocal} />
          )}
          {invoice.isLocal && <InfoRow label={t('invoices.status')} value={t('status.local')} last />}
        </Section>

        <ItemsSection
          items={items.map((item) => ({
            id: item.id,
            name: item.productName || '',
            thumbUrl: item.productThumbUrl,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            discountAmount: item.discountAmount,
            total: item.total,
          }))}
        />

        <TotalsSection
          subtotal={invoice.subtotal}
          discount={invoice.discountAmount}
          tax={invoice.taxAmount}
          total={invoice.total}
        />

        {invoice.notes && <NotesSection notes={invoice.notes} />}
      </ScrollView>

      <StickyActionBar
        primary={primary}
        onMore={moreActions.length ? () => setMoreOpen(true) : undefined}
        moreLabel={t('common.more')}
      />
      <ActionsSheet
        visible={moreOpen}
        onClose={() => setMoreOpen(false)}
        title={displayNumber}
        actions={moreActions}
      />
    </View>
  )
}

const createStyles = (c: Colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: c.bgSecondary,
  },
  content: {
    padding: 16,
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
  syncErrorContainer: {
    marginTop: 8,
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
})
