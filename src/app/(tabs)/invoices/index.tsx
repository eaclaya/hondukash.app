import { useState, useEffect, useMemo } from 'react'
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native'
import { Stack, useRouter } from 'expo-router'
import { database } from '@/db'
import { formatCurrency, formatDate } from '@/shared/utils'
import { useTranslation } from '@/i18n'
import type Invoice from '@/db/models/Invoice'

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

export default function InvoicesScreen() {
  const router = useRouter()
  const { t } = useTranslation()
  const STATUS_CONFIG = useStatusConfig()
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [clientNames, setClientNames] = useState<Record<string, string>>({})
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const sub = database
      .get<Invoice>('invoices')
      .query()
      .observe()
      .subscribe(async (records) => {
        const sorted = [...records].sort((a, b) => {
          if (a.issueDate > b.issueDate) return -1
          if (a.issueDate < b.issueDate) return 1
          return 0
        })
        setInvoices(sorted)

        const names: Record<string, string> = {}
        const uniqueClientIds = [...new Set(records.map((inv) => inv.clientId))]
        for (const clientId of uniqueClientIds) {
          try {
            const client = await database.get('clients').find(clientId)
            names[clientId] = (client as any).name
          } catch {
            names[clientId] = t('invoices.unknownClient')
          }
        }
        setClientNames(names)
        setIsLoading(false)
      })

    return () => sub.unsubscribe()
  }, [])

  const renderInvoice = ({ item }: { item: Invoice }) => {
    const status = STATUS_CONFIG[item.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.draft
    const displayNumber = item.invoiceNumber || item.localDraftNumber

    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => router.push(`/(tabs)/invoices/${item.id}`)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${t('invoices.invoice')} ${displayNumber}`}
      >
        <View style={styles.cardTop}>
          <View style={styles.cardTitleRow}>
            <Text style={styles.invoiceNumber} numberOfLines={1}>
              {displayNumber}
            </Text>
            {!item.isSynced && (
              <View style={styles.unsyncedDot} />
            )}
          </View>
          <View style={[styles.statusBadge, { backgroundColor: status.bg }]}>
            <Text style={[styles.statusBadgeText, { color: status.color }]}>
              {status.label}
            </Text>
          </View>
        </View>

        <Text style={styles.clientName}>
          {clientNames[item.clientId] || t('common.loading')}
        </Text>

        <View style={styles.cardBottom}>
          <Text style={styles.date}>{formatDate(item.issueDate)}</Text>
          <Text style={styles.total}>{formatCurrency(item.total)}</Text>
        </View>

        {item.paymentType === 'credit' && item.dueDate && (
          <View style={styles.dueDateRow}>
            <Text style={styles.dueDateLabel}>{t('invoices.due')}</Text>
            <Text style={styles.dueDateValue}>{formatDate(item.dueDate)}</Text>
          </View>
        )}
      </TouchableOpacity>
    )
  }

  const renderEmpty = () => {
    if (isLoading) return null
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyIcon}>F</Text>
        <Text style={styles.emptyTitle}>{t('invoices.noInvoices')}</Text>
        <Text style={styles.emptySubtitle}>
          {t('invoices.noInvoicesHint')}
        </Text>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('invoices.title') }} />

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#1e40af" />
        </View>
      ) : (
        <FlatList
          data={invoices}
          keyExtractor={(item) => item.id}
          renderItem={renderInvoice}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={renderEmpty}
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* FAB */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => router.push('/(tabs)/invoices/create')}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={t('invoices.createNew')}
      >
        <Text style={styles.fabIcon}>+</Text>
      </TouchableOpacity>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  listContent: {
    padding: 16,
    paddingBottom: 100,
    gap: 12,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    marginRight: 12,
  },
  invoiceNumber: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0f172a',
    flex: 1,
  },
  unsyncedDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#f59e0b',
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  clientName: {
    fontSize: 14,
    color: '#64748b',
    marginBottom: 12,
  },
  cardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  date: {
    fontSize: 13,
    color: '#94a3b8',
  },
  total: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1e40af',
  },
  dueDateRow: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 8,
  },
  dueDateLabel: {
    fontSize: 12,
    color: '#94a3b8',
  },
  dueDateValue: {
    fontSize: 12,
    color: '#64748b',
    fontWeight: '500',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingTop: 60,
    paddingHorizontal: 32,
  },
  emptyIcon: {
    fontSize: 48,
    fontWeight: '700',
    color: '#cbd5e1',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 14,
    color: '#94a3b8',
    textAlign: 'center',
    lineHeight: 20,
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#1e40af',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#1e40af',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  fabIcon: {
    fontSize: 28,
    fontWeight: '400',
    color: '#ffffff',
    marginTop: -2,
  },
})
