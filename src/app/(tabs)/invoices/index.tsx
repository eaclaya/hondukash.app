import { useState, useEffect, useMemo } from 'react'
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native'
import { Stack, useRouter } from 'expo-router'
import { database } from '@/db'
import { formatCurrency, formatDate } from '@/shared/utils'
import { useTranslation } from '@/i18n'
import { useTheme, type Colors } from '@/theme'
import type Invoice from '@/db/models/Invoice'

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

export default function InvoicesScreen() {
  const router = useRouter()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const STATUS_CONFIG = useMemo(() => getStatusConfig(t, colors), [t, colors])
  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [clientNames, setClientNames] = useState<Record<string, string>>({})
  const [search, setSearch] = useState('')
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

  const filteredInvoices = useMemo(() => {
    if (!search.trim()) return invoices
    const query = search.toLowerCase()
    return invoices.filter((inv) => {
      const number = inv.invoiceNumber?.toLowerCase() || ''
      const client = (clientNames[inv.clientId] || '').toLowerCase()
      return number.includes(query) || client.includes(query)
    })
  }, [invoices, clientNames, search])

  const renderInvoice = ({ item }: { item: Invoice }) => {
    const status = STATUS_CONFIG[item.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.draft
    const displayNumber = item.invoiceNumber || t('invoices.draft')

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
            {item.isLocal && (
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
          {search.trim() ? t('invoices.noInvoicesSearch') : t('invoices.noInvoicesHint')}
        </Text>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('invoices.title') }} />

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

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredInvoices}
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

const createStyles = (c: Colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: c.bgSecondary,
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
