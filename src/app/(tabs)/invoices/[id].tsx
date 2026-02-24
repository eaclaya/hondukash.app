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
import type Invoice from '@/db/models/Invoice'
import type InvoiceItem from '@/db/models/InvoiceItem'

function useStatusConfig() {
  const { t } = useTranslation()
  return useMemo(() => ({
    draft: { label: t('status.draft'), bg: '#f1f5f9', color: '#64748b' },
    sent: { label: t('status.sent'), bg: '#dbeafe', color: '#1e40af' },
    partial: { label: t('status.partial'), bg: '#fef3c7', color: '#b45309' },
    paid: { label: t('status.paid'), bg: '#dcfce7', color: '#16a34a' },
    overdue: { label: t('status.overdue'), bg: '#fef2f2', color: '#dc2626' },
    cancelled: { label: t('status.cancelled'), bg: '#f1f5f9', color: '#94a3b8' },
  }), [t])
}

interface ItemWithProductName extends InvoiceItem {
  productName?: string
}

export default function InvoiceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { t } = useTranslation()
  const STATUS_CONFIG = useStatusConfig()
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
              (p) => p.serverId === item.productServerId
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
        <ActivityIndicator size="large" color="#1e40af" />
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
  const displayNumber = invoice.invoiceNumber || invoice.localDraftNumber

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
          {!invoice.isSynced && (
            <View style={styles.unsyncedBadge}>
              <Text style={styles.unsyncedBadgeText}>{t('status.notSynced')}</Text>
            </View>
          )}
        </View>
        {invoice.syncError && (
          <View style={styles.syncErrorContainer}>
            <Text style={styles.syncErrorText}>{invoice.syncError}</Text>
          </View>
        )}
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
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('invoices.draftNumber')}</Text>
            <Text style={styles.infoValue}>{invoice.localDraftNumber}</Text>
          </View>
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
  },
  errorText: {
    fontSize: 16,
    color: '#64748b',
    marginTop: 16,
  },
  header: {
    marginBottom: 24,
  },
  invoiceNumber: {
    fontSize: 24,
    fontWeight: '700',
    color: '#0f172a',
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
    backgroundColor: '#fef3c7',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
  },
  unsyncedBadgeText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#b45309',
  },
  syncErrorContainer: {
    marginTop: 12,
    backgroundColor: '#fef2f2',
    borderRadius: 8,
    padding: 12,
  },
  syncErrorText: {
    fontSize: 13,
    color: '#dc2626',
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  infoCard: {
    backgroundColor: '#ffffff',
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
    borderBottomColor: '#f1f5f9',
  },
  infoLabel: {
    fontSize: 14,
    color: '#64748b',
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '500',
    color: '#0f172a',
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
    borderBottomColor: '#f1f5f9',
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
    color: '#0f172a',
    marginBottom: 2,
  },
  itemDetails: {
    fontSize: 13,
    color: '#94a3b8',
  },
  itemTotal: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
  },
  totalRow: {
    borderBottomWidth: 0,
    paddingTop: 12,
    marginTop: 4,
    borderTopWidth: 2,
    borderTopColor: '#e2e8f0',
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
  },
  totalValue: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1e40af',
  },
  discountText: {
    color: '#dc2626',
  },
  notesText: {
    fontSize: 14,
    color: '#334155',
    lineHeight: 22,
  },
  noDataText: {
    fontSize: 14,
    color: '#94a3b8',
    fontStyle: 'italic',
    paddingVertical: 4,
  },
})
