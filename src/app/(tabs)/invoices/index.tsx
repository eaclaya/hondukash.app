import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from 'react-native'
import { Stack, useRouter } from 'expo-router'
import { database } from '@/db'
import { formatCurrency, formatDate } from '@/shared/utils'
import { useTranslation } from '@/i18n'
import { useTheme, type Colors } from '@/theme'
import { useFeatureAccess } from '@/hooks/useFeatureAccess'
import { useSync } from '@/hooks/useSync'
import type Invoice from '@/db/models/Invoice'
import type Quote from '@/db/models/Quote'
import SyncIndicator from '@/components/SyncIndicator'

type DocumentType = 'invoices' | 'quotes'

interface ListDocument {
  id: string
  type: DocumentType
  displayNumber: string
  clientId: string
  issueDate: string
  total: number
  status: string
  isLocal: boolean
  syncErrorJson?: string | null
  // Invoice-only
  paymentType?: string
  dueDate?: string | null
}

function getStatusConfig(t: ReturnType<typeof useTranslation>['t'], c: Colors) {
  return {
    draft:     { label: t('status.draft'),     bg: c.infoBg,   color: c.info },
    sent:      { label: t('status.sent'),      bg: c.infoBg,   color: c.info },
    partial:   { label: t('status.partial'),   bg: c.infoBg,   color: c.info },
    paid:      { label: t('status.paid'),      bg: c.badge,    color: c.badgeText },
    overdue:   { label: t('status.overdue'),   bg: c.dangerBg, color: c.danger },
    cancelled: { label: t('status.cancelled'), bg: c.dangerBg, color: c.danger },
    // Quote-specific statuses
    accepted:  { label: t('status.draft'),     bg: c.badge,    color: c.badgeText },
    rejected:  { label: t('status.cancelled'), bg: c.dangerBg, color: c.danger },
    expired:   { label: t('status.overdue'),   bg: c.dangerBg, color: c.danger },
  }
}

export default function InvoicesScreen() {
  const router = useRouter()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const STATUS_CONFIG = useMemo(() => getStatusConfig(t, colors), [t, colors])
  const { canViewInvoices, canCreateInvoice, canViewQuotes, canCreateQuote } = useFeatureAccess()
  const { sync, isSyncing } = useSync()
  const [isRefreshing, setIsRefreshing] = useState(false)
  const onRefresh = useCallback(() => { setIsRefreshing(true); sync() }, [sync])
  useEffect(() => { if (!isSyncing) setIsRefreshing(false) }, [isSyncing])
  const [documents, setDocuments] = useState<ListDocument[]>([])
  const [clientNames, setClientNames] = useState<Record<string, string>>({})
  const [search, setSearch] = useState('')
  const [docType, setDocType] = useState<DocumentType>(canViewInvoices ? 'invoices' : 'quotes')
  const [filter, setFilter] = useState<'all' | 'draft' | 'error'>('all')
  const [isLoading, setIsLoading] = useState(true)

  // Subscribe to invoices
  useEffect(() => {
    if (docType !== 'invoices') return

    setIsLoading(true)
    const sub = database
      .get<Invoice>('invoices')
      .query()
      .observeWithColumns(['status', 'invoice_number', 'server_id', 'is_local', 'total', 'sync_error_json', 'server_created_at'])
      .subscribe(async (records) => {
        const sorted = [...records].sort((a, b) => {
          if (a.issueDate > b.issueDate) return -1
          if (a.issueDate < b.issueDate) return 1
          // Same issue date: newest created first
          return (b.serverCreatedAt || 0) - (a.serverCreatedAt || 0)
        })
        setDocuments(sorted.map((inv) => ({
          id: inv.id,
          type: 'invoices',
          displayNumber: inv.invoiceNumber || t('invoices.draft'),
          clientId: inv.clientId,
          issueDate: inv.issueDate,
          total: inv.total,
          status: inv.status,
          isLocal: inv.isLocal,
          syncErrorJson: inv.syncErrorJson,
          paymentType: inv.paymentType,
          dueDate: inv.dueDate,
        })))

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
  }, [docType])

  // Subscribe to quotes
  useEffect(() => {
    if (docType !== 'quotes') return

    setIsLoading(true)
    const sub = database
      .get<Quote>('quotes')
      .query()
      .observeWithColumns(['status', 'quote_number', 'server_id', 'is_local', 'total', 'server_created_at'])
      .subscribe(async (records) => {
        const sorted = [...records].sort((a, b) => {
          if (a.issueDate > b.issueDate) return -1
          if (a.issueDate < b.issueDate) return 1
          // Same issue date: newest created first
          return (b.serverCreatedAt || 0) - (a.serverCreatedAt || 0)
        })
        setDocuments(sorted.map((q) => ({
          id: q.id,
          type: 'quotes',
          displayNumber: q.quoteNumber || t('status.draft'),
          clientId: q.clientId,
          issueDate: q.issueDate,
          total: q.total,
          status: q.status,
          isLocal: q.isLocal,
        })))

        const names: Record<string, string> = {}
        const uniqueClientIds = [...new Set(records.map((q) => q.clientId))]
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
  }, [docType])

  // Reset sub-filter when switching document type
  useEffect(() => {
    setFilter('all')
    setSearch('')
  }, [docType])

  const filteredDocuments = useMemo(() => {
    let filtered = documents

    if (filter === 'draft') {
      filtered = filtered.filter((d) => d.isLocal)
    } else if (filter === 'error') {
      filtered = filtered.filter((d) => !!d.syncErrorJson)
    }

    if (search.trim()) {
      const query = search.toLowerCase()
      filtered = filtered.filter((d) => {
        const number = d.displayNumber.toLowerCase()
        const client = (clientNames[d.clientId] || '').toLowerCase()
        return number.includes(query) || client.includes(query)
      })
    }

    return filtered
  }, [documents, clientNames, search, filter])

  const renderDocument = ({ item }: { item: ListDocument }) => {
    const status = STATUS_CONFIG[item.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.draft

    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => {
          if (item.type === 'invoices') {
            router.push(`/(tabs)/invoices/${item.id}`)
          } else {
            router.push(`/(tabs)/invoices/quote/${item.id}`)
          }
        }}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${item.type === 'invoices' ? t('createInvoice.invoiceType') : t('createInvoice.quoteType')} ${item.displayNumber}`}
      >
        <View style={styles.cardTop}>
          <View style={styles.cardTitleRow}>
            <Text style={styles.invoiceNumber} numberOfLines={1}>
              {item.displayNumber}
            </Text>
            {item.isLocal && (
              <View style={[styles.unsyncedDot, item.syncErrorJson && styles.errorDot]} />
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

        {item.type === 'invoices' && item.paymentType === 'credit' && item.dueDate && (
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
        <Text style={styles.emptyIcon}>{docType === 'invoices' ? 'F' : 'Q'}</Text>
        <Text style={styles.emptyTitle}>
          {docType === 'quotes' ? t('invoices.noQuotes') : t('invoices.noInvoices')}
        </Text>
        <Text style={styles.emptySubtitle}>
          {search.trim()
            ? t('invoices.noInvoicesSearch')
            : filter === 'draft'
              ? t('invoices.noDrafts')
              : filter === 'error'
                ? t('invoices.noErrors')
                : docType === 'quotes'
                  ? t('invoices.noQuotesHint')
                  : t('invoices.noInvoicesHint')}
        </Text>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: !canViewInvoices && canViewQuotes ? t('tabs.quotes') : t('invoices.title'), headerRight: () => <SyncIndicator /> }} />

      {/* Document Type Toggle — only show if both features enabled */}
      {canViewInvoices && canViewQuotes && (
        <View style={styles.docTypeContainer}>
          <TouchableOpacity
            style={[styles.docTypeTab, docType === 'invoices' && styles.docTypeTabActive]}
            onPress={() => setDocType('invoices')}
            accessibilityRole="tab"
            accessibilityState={{ selected: docType === 'invoices' }}
          >
            <Text style={[styles.docTypeTabText, docType === 'invoices' && styles.docTypeTabTextActive]}>
              {t('createInvoice.invoiceType')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.docTypeTab, docType === 'quotes' && styles.docTypeTabActive]}
            onPress={() => setDocType('quotes')}
            accessibilityRole="tab"
            accessibilityState={{ selected: docType === 'quotes' }}
          >
            <Text style={[styles.docTypeTabText, docType === 'quotes' && styles.docTypeTabTextActive]}>
              {t('createInvoice.quoteType')}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          placeholder={t('invoices.searchPlaceholder')}
          placeholderTextColor={colors.placeholder}
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          accessibilityLabel={t('invoices.searchPlaceholder')}
        />
      </View>

      {/* Filter Chips */}
      <View style={styles.filterContainer}>
        <TouchableOpacity
          style={[styles.filterChip, filter === 'all' && styles.filterChipActive]}
          onPress={() => setFilter('all')}
          accessibilityRole="button"
          accessibilityState={{ selected: filter === 'all' }}
        >
          <Text style={[styles.filterChipText, filter === 'all' && styles.filterChipTextActive]}>
            {t('invoices.all')}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.filterChip, filter === 'draft' && styles.filterChipActive]}
          onPress={() => setFilter('draft')}
          accessibilityRole="button"
          accessibilityState={{ selected: filter === 'draft' }}
        >
          <Text style={[styles.filterChipText, filter === 'draft' && styles.filterChipTextActive]}>
            {t('status.local')}
          </Text>
        </TouchableOpacity>
        {docType === 'invoices' && (
          <TouchableOpacity
            style={[styles.filterChip, filter === 'error' && styles.filterChipActive]}
            onPress={() => setFilter('error')}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === 'error' }}
          >
            <Text style={[styles.filterChipText, filter === 'error' && styles.filterChipTextActive]}>
              {t('common.error')}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredDocuments}
          keyExtractor={(item) => item.id}
          renderItem={renderDocument}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={renderEmpty}
          showsVerticalScrollIndicator={false}
          overScrollMode="never"
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.text} colors={[colors.text]} />
          }
        />
      )}

      {/* FAB — show only if user can create the current doc type */}
      {((docType === 'invoices' && canCreateInvoice) || (docType === 'quotes' && canCreateQuote)) && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => router.push('/(tabs)/invoices/create')}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={t('invoices.createNew')}
        >
          <Text style={styles.fabIcon}>+</Text>
        </TouchableOpacity>
      )}
    </View>
  )
}

const createStyles = (c: Colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: c.bgSecondary,
  },
  docTypeContainer: {
    flexDirection: 'row',
    backgroundColor: c.bg,
    paddingHorizontal: 28,
    paddingTop: 12,
    gap: 0,
  },
  docTypeTab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  docTypeTabActive: {
    borderBottomColor: c.primary,
  },
  docTypeTabText: {
    fontSize: 15,
    fontFamily: 'DMSans_500Medium',
    fontWeight: '500',
    color: c.textMuted,
  },
  docTypeTabTextActive: {
    color: c.primary,
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
  },
  searchContainer: {
    paddingHorizontal: 28,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: c.bg,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  searchInput: {
    backgroundColor: c.bgSecondary,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.text,
    borderWidth: 1,
    borderColor: c.border,
  },
  filterContainer: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 28,
    paddingVertical: 10,
    backgroundColor: c.bg,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: c.bgSecondary,
    borderWidth: 1,
    borderColor: c.border,
  },
  filterChipActive: {
    backgroundColor: c.primary,
    borderColor: c.primary,
  },
  filterChipText: {
    fontSize: 13,
    fontFamily: 'DMSans_500Medium',
    fontWeight: '500',
    color: c.textSecondary,
  },
  filterChipTextActive: {
    color: c.primaryText,
  },
  listContent: {
    padding: 28,
    paddingBottom: 100,
    gap: 12,
  },
  card: {
    backgroundColor: c.card,
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: c.border,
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
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
    color: c.text,
    flex: 1,
  },
  unsyncedDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: c.statusInactive,
  },
  errorDot: {
    backgroundColor: c.danger,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  statusBadgeText: {
    fontSize: 12,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
    letterSpacing: 0.66,
  },
  clientName: {
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textSecondary,
    marginBottom: 12,
  },
  cardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: c.borderLight,
  },
  date: {
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textMuted,
  },
  total: {
    fontSize: 18,
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
    color: c.primary,
    letterSpacing: -0.8,
  },
  dueDateRow: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 8,
  },
  dueDateLabel: {
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textMuted,
  },
  dueDateValue: {
    fontSize: 12,
    fontFamily: 'DMSans_500Medium',
    fontWeight: '500',
    color: c.textSecondary,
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
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
    color: c.textMuted,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
    color: c.text,
    marginBottom: 8,
    letterSpacing: -0.8,
  },
  emptySubtitle: {
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: c.primary,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: c.border,
  },
  fabIcon: {
    fontSize: 28,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.primaryText,
    marginTop: -2,
  },
})
