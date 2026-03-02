import { useState, useEffect, useMemo } from 'react'
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native'
import { Stack, useLocalSearchParams } from 'expo-router'
import { database } from '@/db'
import { formatCurrency, formatDate } from '@/shared/utils'
import { useTranslation } from '@/i18n'
import { useTheme, type Colors } from '@/theme'
import type Invoice from '@/db/models/Invoice'
import type InvoiceItem from '@/db/models/InvoiceItem'

function getStatusConfig(t: ReturnType<typeof useTranslation>['t'], c: Colors) {
  return {
    draft: { label: t('status.draft'), bg: c.badge, color: c.badgeText },
    sent: { label: t('status.sent'), bg: c.badge, color: c.badgeText },
    partial: { label: t('status.partial'), bg: c.badge, color: c.badgeText },
    paid: { label: t('status.paid'), bg: c.badge, color: c.badgeText },
    overdue: { label: t('status.overdue'), bg: c.badge, color: c.badgeText },
    cancelled: { label: t('status.cancelled'), bg: c.badge, color: c.badgeText },
  }
}

interface ItemWithProductName extends InvoiceItem {
  productName?: string
}

export default function InvoiceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const STATUS_CONFIG = useMemo(() => getStatusConfig(t, colors), [t, colors])
  const [invoice, setInvoice] = useState<Invoice | null>(null)
  const [items, setItems] = useState<ItemWithProductName[]>([])
  const [clientName, setClientName] = useState<string>('')
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    if (!id) return

    let isMounted = true

    async function loadInvoice() {
      try {
        const inv = await database.get<Invoice>('invoices').find(id)
        if (!isMounted) return
        setInvoice(inv)

        // Load client name
        try {
          const client = await database.get('clients').find(inv.clientId)
          if (isMounted) setClientName((client as any).name)
        } catch {
          if (isMounted) setClientName(t('invoices.unknownClient'))
        }

        // Load items
        const invItems = await database
          .get<InvoiceItem>('invoice_items')
          .query()
          .fetch()

        const filteredItems = invItems.filter((item) => item.invoiceId === inv.id)

        // Load product names for items
        const itemsWithNames: ItemWithProductName[] = []
        for (const item of filteredItems) {
          let productName = t('invoices.unknownProduct')
          try {
            const products = await database.get('products').query().fetch()
            const product = (products as any[]).find(
              (p) => p.serverId === item.productId
            )
            if (product) productName = product.name
          } catch {
            // Keep default name
          }
          const enriched = item as ItemWithProductName
          enriched.productName = productName
          itemsWithNames.push(enriched)
        }

        if (isMounted) setItems(itemsWithNames)
      } catch (error) {
        console.error('Failed to load invoice:', error)
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    loadInvoice()
    return () => {
      isMounted = false
    }
  }, [id])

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
  const displayNumber = invoice.invoiceNumber || t('invoices.draft')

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
          {invoice.isLocal && (
            <View style={styles.unsyncedBadge}>
              <Text style={styles.unsyncedBadgeText}>{t('status.notSynced')}</Text>
            </View>
          )}
        </View>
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
    </ScrollView>
  )
}

const createStyles = (c: Colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: c.bgSecondary,
  },
  content: {
    padding: 16,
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
    color: c.textSecondary,
    marginTop: 16,
  },
  header: {
    marginBottom: 24,
  },
  invoiceNumber: {
    fontSize: 24,
    fontWeight: '700',
    color: c.text,
    marginBottom: 8,
  },
  headerBadges: {
    flexDirection: 'row',
    gap: 8,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
  },
  statusBadgeText: {
    fontSize: 13,
    fontWeight: '600',
  },
  unsyncedBadge: {
    backgroundColor: c.badge,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
  },
  unsyncedBadgeText: {
    fontSize: 13,
    fontWeight: '600',
    color: c.badgeText,
  },
  syncErrorContainer: {
    marginTop: 12,
    backgroundColor: c.dangerBg,
    borderRadius: 8,
    padding: 12,
  },
  syncErrorText: {
    fontSize: 13,
    color: c.danger,
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: c.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  infoCard: {
    backgroundColor: c.card,
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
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
    color: c.textSecondary,
  },
  infoValue: {
    fontSize: 14,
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
  itemInfo: {
    flex: 1,
    marginRight: 16,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '600',
    color: c.text,
    marginBottom: 2,
  },
  itemDetails: {
    fontSize: 13,
    color: c.textMuted,
  },
  itemTotal: {
    fontSize: 14,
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
    fontWeight: '700',
    color: c.text,
  },
  totalValue: {
    fontSize: 20,
    fontWeight: '700',
    color: c.primary,
  },
  discountText: {
    color: c.danger,
  },
  notesText: {
    fontSize: 14,
    color: c.text,
    lineHeight: 22,
  },
  noDataText: {
    fontSize: 14,
    color: c.textMuted,
    fontStyle: 'italic',
    paddingVertical: 4,
  },
})
