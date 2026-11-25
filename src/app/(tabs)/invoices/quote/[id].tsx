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
import { showToast } from '@/components/Toast'
import { runSync } from '@/sync/engine'
import { formatDate } from '@/shared/utils'
import { useTranslation } from '@/i18n'
import { useTheme, type Colors } from '@/theme'
import { useFeatureAccess } from '@/hooks/useFeatureAccess'
import SyncErrorNotice from '@/components/SyncErrorNotice'
import { isParked } from '@/sync/syncState'
import type Quote from '@/db/models/Quote'
import type QuoteItem from '@/db/models/QuoteItem'
import type Product from '@/db/models/Product'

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

function getStatusConfig(t: ReturnType<typeof useTranslation>['t'], c: Colors) {
  return {
    draft:     { label: t('status.draft'),     bg: c.infoBg,   color: c.info },
    sent:      { label: t('status.sent'),      bg: c.infoBg,   color: c.info },
    accepted:  { label: t('status.paid'),      bg: c.badge,    color: c.badgeText },
    rejected:  { label: t('status.cancelled'), bg: c.dangerBg, color: c.danger },
    expired:   { label: t('status.overdue'),   bg: c.dangerBg, color: c.danger },
    cancelled: { label: t('status.cancelled'), bg: c.dangerBg, color: c.danger },
  }
}

interface ItemWithProductName extends QuoteItem {
  productName?: string
  productThumbUrl?: string | null
}

export default function QuoteDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const STATUS_CONFIG = useMemo(() => getStatusConfig(t, colors), [t, colors])
  const [quote, setQuote] = useState<Quote | null>(null)
  const [, setVersion] = useState(0)
  const [items, setItems] = useState<ItemWithProductName[]>([])
  const [clientName, setClientName] = useState<string>('')
  const [clientPhone, setClientPhone] = useState<string | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const insets = useSafeAreaInsets()
  const { canDeleteQuote } = useFeatureAccess()
  const [isLoading, setIsLoading] = useState(true)

  // Observe the quote record reactively so the view updates after sync.
  // WatermelonDB emits the same Model reference with mutated _raw, so we
  // bump a version counter to force React to re-render.
  useEffect(() => {
    if (!id) return

    const sub = database
      .get<Quote>('quotes')
      .findAndObserve(id)
      .subscribe({
        next: (q) => {
          setQuote(q)
          setVersion((v) => v + 1)
          setIsLoading(false)
        },
        error: (error) => {
          if (__DEV__) console.warn('Failed to observe quote:', error)
          setIsLoading(false)
        },
      })

    return () => sub.unsubscribe()
  }, [id])

  // Load client name whenever the quote (and its clientId) changes
  useEffect(() => {
    if (!quote) return
    let cancelled = false

    database.get('clients').find(quote.clientId)
      .then((client) => {
        if (cancelled) return
        setClientName((client as any).name)
        setClientPhone((client as any).phone ?? null)
      })
      .catch(() => { if (!cancelled) setClientName(t('invoices.unknownClient')) })

    return () => { cancelled = true }
  }, [quote?.clientId])

  // Load items whenever the quote changes
  useEffect(() => {
    if (!quote) return
    let cancelled = false

    async function loadItems() {
      try {
        const qItems = await database
          .get<QuoteItem>('quote_items')
          .query()
          .fetch()

        const filteredItems = qItems.filter((item) => item.quoteId === quote!.id)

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
        if (__DEV__) console.warn('Failed to load quote items:', error)
      }
    }

    loadItems()
    return () => { cancelled = true }
  }, [quote?.id])

  const handleRetry = async () => {
    if (!quote) return
    await database.write(async () => {
      await quote.update((q: any) => {
        q.syncErrorJson = null
      })
    })
    runSync().catch((e) => console.warn('[sync] retry failed:', e.message))
    showToast(t('invoices.retryQueued'), 'info')
  }

  const handleDelete = () => {
    if (!quote) return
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
                const quoteItems = await quote.items.fetch()
                const allRecords = [...quoteItems, quote]
                await database.batch(
                  ...allRecords.map((r: any) => r.prepareMarkAsDeleted()),
                )
              })
              showToast(t('common.deleted'), 'success')
              runSync().catch((e) => console.warn('[sync] post-action sync failed:', e.message))
              router.back()
            } catch (error) {
              if (__DEV__) console.warn('Failed to delete quote:', error)
            }
          },
        },
      ],
    )
  }

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <Stack.Screen options={{ title: t('createInvoice.quoteType') }} />
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    )
  }

  if (!quote) {
    return (
      <View style={styles.loadingContainer}>
        <Stack.Screen options={{ title: t('createInvoice.quoteType') }} />
        <Text style={styles.errorText}>{t('invoices.invoiceNotFound')}</Text>
      </View>
    )
  }

  const status = STATUS_CONFIG[quote.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.draft
  const displayNumber = quote.quoteNumber || t('status.draft')

  const shareable = {
    title: `${t('createInvoice.quoteType')} ${displayNumber}`,
    clientName,
    issueDate: quote.issueDate,
    dueDate: quote.expiryDate,
    items: items.map((i) => ({ name: i.productName || '', quantity: i.quantity, total: i.total })),
    total: quote.total,
    totalLabel: t('invoices.total'),
  }

  // Sending the quote to the client is the main job of this screen
  const primary: DocumentAction = {
    key: 'whatsapp',
    label: t('invoices.sendWhatsApp'),
    onPress: () => sendDocumentByWhatsApp(shareable, clientPhone),
  }
  const moreActions: DocumentAction[] = [
    { key: 'share', label: t('invoices.shareSummary'), onPress: () => shareDocument(shareable) },
    ...(isParked(quote.syncErrorJson)
      ? [{ key: 'retry', label: t('invoices.retrySend'), onPress: handleRetry }]
      : []),
    // The push ignores deletes of a quote the server already has.
    ...(!quote.serverId && (quote.isLocal || canDeleteQuote)
      ? [{ key: 'delete', label: t('common.delete'), onPress: handleDelete, destructive: true }]
      : []),
  ]

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: displayNumber }} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: STICKY_BAR_HEIGHT + insets.bottom + 16 }]}
      >
        {/* Summary — the number is the screen title, so it isn't repeated here */}
        <DocumentSummary
          total={quote.total}
          title={clientName}
          subtitle={formatDate(quote.issueDate)}
          badges={
            <>
              <Badge label={status.label} bg={status.bg} color={status.color} />
              {quote.isLocal && !quote.syncErrorJson && (
                <Badge label={t('status.notSynced')} bg={colors.badge} color={colors.badgeText} />
              )}
              {quote.syncErrorJson && (
                <Badge label={t('invoices.syncError')} bg={colors.dangerBg} color={colors.danger} />
              )}
            </>
          }
        >
          {quote.syncErrorJson && <SyncErrorNotice json={quote.syncErrorJson} />}
        </DocumentSummary>

        {/* Customer / dates */}
        <Section title={t('invoices.details')}>
          <InfoRow label={t('invoices.client')} value={clientName} />
          <InfoRow label={t('invoices.issueDate')} value={formatDate(quote.issueDate)} last={!quote.expiryDate} />
          {quote.expiryDate && (
            <InfoRow label={t('invoices.dueDate')} value={formatDate(quote.expiryDate)} last />
          )}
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

        <TotalsSection subtotal={quote.subtotal} tax={quote.taxAmount} total={quote.total} />

        {quote.notes && <NotesSection notes={quote.notes} />}
      </ScrollView>

      <StickyActionBar
        primary={primary}
        onMore={() => setMoreOpen(true)}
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
})
