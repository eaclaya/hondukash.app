import { useState, useEffect, useMemo, useCallback } from 'react'
import {
  View,
  Text,
  FlatList,
  ScrollView,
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
import SearchField from '@/components/SearchField'
import BottomSheet from '@/components/BottomSheet'
import HeaderCreateButton from '@/components/HeaderCreateButton'

type DocumentType = 'invoices' | 'quotes'
type StatusFilter = 'all' | 'pending' | 'paid' | 'draft'
/** Sync-state filter; 'draft' keeps its old meaning (local, not yet on the server). */
type SyncFilter = 'all' | 'draft' | 'error'

const PENDING_INVOICE_STATUSES = ['sent', 'partial', 'overdue']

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
  const [filter, setFilter] = useState<SyncFilter>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [filterSheetOpen, setFilterSheetOpen] = useState(false)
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
    setStatusFilter('all')
    setSearch('')
  }, [docType])

  const filteredDocuments = useMemo(() => {
    let filtered = documents

    // Business status (prominent chips)
    if (statusFilter === 'pending') {
      filtered = filtered.filter((d) =>
        d.type === 'invoices' ? PENDING_INVOICE_STATUSES.includes(d.status) : d.status === 'sent')
    } else if (statusFilter === 'paid') {
      filtered = filtered.filter((d) => d.status === 'paid')
    } else if (statusFilter === 'draft') {
      filtered = filtered.filter((d) => d.status === 'draft')
    }

    // Sync state (filter sheet)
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
  }, [documents, clientNames, search, filter, statusFilter])

  const canCreateCurrent = (docType === 'invoices' && canCreateInvoice) || (docType === 'quotes' && canCreateQuote)

  const statusChips: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: t('invoices.all') },
    { key: 'pending', label: t('invoices.pending') },
    ...(docType === 'invoices' ? [{ key: 'paid' as const, label: t('status.paid') }] : []),
    { key: 'draft', label: t('status.draft') },
  ]

  const syncOptions: { key: SyncFilter; label: string }[] = [
    { key: 'all', label: t('invoices.all') },
    { key: 'draft', label: t('status.local') },
    ...(docType === 'invoices' ? [{ key: 'error' as const, label: t('common.error') }] : []),
  ]

  const renderDocument = ({ item }: { item: ListDocument }) => {
    const status = STATUS_CONFIG[item.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.draft
    const showDue = item.type === 'invoices' && item.paymentType === 'credit' && !!item.dueDate

    return (
      <TouchableOpacity
        style={styles.row}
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
        <View style={styles.rowMain}>
          <View style={styles.rowTitleLine}>
            <Text style={styles.invoiceNumber} numberOfLines={1}>
              {item.displayNumber}
            </Text>
            {item.isLocal && (
              <View style={[styles.unsyncedDot, item.syncErrorJson && styles.errorDot]} />
            )}
            <View style={[styles.statusBadge, { backgroundColor: status.bg }]}>
              <Text style={[styles.statusBadgeText, { color: status.color }]} numberOfLines={1}>
                {status.label}
              </Text>
            </View>
          </View>
          <Text style={styles.rowSubtitle} numberOfLines={1}>
            {clientNames[item.clientId] || t('common.loading')}
            <Text style={styles.rowMeta}>{'  ·  '}{formatDate(item.issueDate)}</Text>
          </Text>
        </View>
        <View style={styles.rowAside}>
          <Text style={styles.total} numberOfLines={1}>{formatCurrency(item.total)}</Text>
          {showDue && (
            <Text style={styles.dueDateText} numberOfLines={1}>
              {t('invoices.due')} {formatDate(item.dueDate!)}
            </Text>
          )}
        </View>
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
          {search.trim() || statusFilter !== 'all'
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
      <Stack.Screen
        options={{
          title: !canViewInvoices && canViewQuotes ? t('tabs.quotes') : t('invoices.title'),
          headerRight: () => (
            <View style={styles.headerActions}>
              <SyncIndicator />
              {canCreateCurrent && (
                <HeaderCreateButton
                  onPress={() => router.push('/(tabs)/invoices/create')}
                  accessibilityLabel={t('invoices.createNew')}
                />
              )}
            </View>
          ),
        }}
      />

      <View style={styles.listHeader}>
        {/* Document Type Toggle — only show if both features enabled */}
        {canViewInvoices && canViewQuotes && (
          <View style={styles.docTypeContainer}>
            {(['invoices', 'quotes'] as const).map((type) => (
              <TouchableOpacity
                key={type}
                style={[styles.docTypeTab, docType === type && styles.docTypeTabActive]}
                onPress={() => setDocType(type)}
                accessibilityRole="tab"
                accessibilityState={{ selected: docType === type }}
              >
                <Text style={[styles.docTypeTabText, docType === type && styles.docTypeTabTextActive]}>
                  {type === 'invoices' ? t('createInvoice.invoiceType') : t('createInvoice.quoteType')}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <View style={styles.searchContainer}>
          <SearchField
            value={search}
            onChangeText={setSearch}
            placeholder={t('invoices.searchPlaceholder')}
            onFilterPress={() => setFilterSheetOpen(true)}
            filterActive={filter !== 'all'}
          />
        </View>

        {/* Business status chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterContainer}
          keyboardShouldPersistTaps="handled"
        >
          {statusChips.map((chip) => (
            <TouchableOpacity
              key={chip.key}
              style={[styles.filterChip, statusFilter === chip.key && styles.filterChipActive]}
              onPress={() => setStatusFilter(chip.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: statusFilter === chip.key }}
            >
              <Text style={[styles.filterChipText, statusFilter === chip.key && styles.filterChipTextActive]}>
                {chip.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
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
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          overScrollMode="never"
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.text} colors={[colors.text]} />
          }
        />
      )}

      {/* Sync-state filters live here so they don't compete with business statuses */}
      <BottomSheet visible={filterSheetOpen} onClose={() => setFilterSheetOpen(false)} title={t('common.filters')}>
        <Text style={styles.sheetSectionTitle}>{t('invoices.syncState')}</Text>
        <View style={styles.sheetOptions}>
          {syncOptions.map((opt) => (
            <TouchableOpacity
              key={opt.key}
              style={[styles.filterChip, filter === opt.key && styles.filterChipActive]}
              onPress={() => { setFilter(opt.key); setFilterSheetOpen(false) }}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === opt.key }}
            >
              <Text style={[styles.filterChipText, filter === opt.key && styles.filterChipTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </BottomSheet>
    </View>
  )
}

const createStyles = (c: Colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: c.bgSecondary,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  listHeader: {
    backgroundColor: c.bg,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  docTypeContainer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
  },
  docTypeTab: {
    flex: 1,
    paddingVertical: 8,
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
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  filterContainer: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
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
    paddingBottom: 32,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 72,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
    backgroundColor: c.bg,
    borderBottomWidth: 1,
    borderBottomColor: c.borderLight,
  },
  rowMain: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  rowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  invoiceNumber: {
    flexShrink: 1,
    fontSize: 15,
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
    color: c.text,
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
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 20,
  },
  statusBadgeText: {
    fontSize: 11,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
    letterSpacing: 0.66,
  },
  rowSubtitle: {
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textSecondary,
  },
  rowMeta: {
    color: c.textMuted,
  },
  rowAside: {
    alignItems: 'flex-end',
    maxWidth: '45%',
    gap: 4,
  },
  total: {
    fontSize: 16,
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
    color: c.primary,
    letterSpacing: -0.6,
  },
  dueDateText: {
    fontSize: 11,
    fontFamily: 'DMSans_500Medium',
    fontWeight: '500',
    color: c.textMuted,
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
  sheetSectionTitle: {
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.88,
    marginBottom: 10,
  },
  sheetOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
})
