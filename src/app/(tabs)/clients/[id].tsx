import { useState, useEffect, useMemo } from 'react'
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Q } from '@nozbe/watermelondb'
import { database } from '@/db'
import { runSync } from '@/sync/engine'
import { formatCurrency, formatDate } from '@/shared/utils'
import { useTranslation } from '@/i18n'
import { useConfigStore } from '@/stores/config'
import { useTheme, type Colors } from '@/theme'
import LocationPicker from '@/components/LocationPicker'
import { ChevronRightIcon } from '@/components/ActionIcons'
import { useClient } from '@/hooks/useClients'
import { useFeatureAccess } from '@/hooks/useFeatureAccess'
import type PriceList from '@/db/models/PriceList'
import type Invoice from '@/db/models/Invoice'
import type InvoiceItem from '@/db/models/InvoiceItem'
import type Product from '@/db/models/Product'

type DetailTab = 'summary' | 'invoices' | 'products'

interface ClientInvoiceRow {
  id: string
  displayNumber: string
  status: string
  issueDate: string
  total: number
  isLocal: boolean
  syncErrorJson: string | null
}

interface ClientProductRow {
  productId: string
  name: string
  quantity: number
  total: number
}

function getStatusConfig(t: ReturnType<typeof useTranslation>['t'], c: Colors) {
  return {
    draft:     { label: t('status.draft'),     bg: c.infoBg,   color: c.info },
    sent:      { label: t('status.sent'),      bg: c.infoBg,   color: c.info },
    partial:   { label: t('status.partial'),   bg: c.infoBg,   color: c.info },
    paid:      { label: t('status.paid'),      bg: c.badge,    color: c.badgeText },
    overdue:   { label: t('status.overdue'),   bg: c.dangerBg, color: c.danger },
    cancelled: { label: t('status.cancelled'), bg: c.dangerBg, color: c.danger },
  } as const
}

export default function ClientDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const { t } = useTranslation()
  const { config } = useConfigStore()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const styles = useMemo(() => createStyles(colors), [colors])
  const STATUS_CONFIG = useMemo(() => getStatusConfig(t, colors), [t, colors])
  const { client, isLoading } = useClient(id)
  const { canUpdateClient, canDeleteClient, canCreateInvoice } = useFeatureAccess()
  const [priceListName, setPriceListName] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<DetailTab>('summary')
  const [invoices, setInvoices] = useState<ClientInvoiceRow[]>([])
  const [invoicesLoading, setInvoicesLoading] = useState(true)
  const [products, setProducts] = useState<ClientProductRow[]>([])
  const [productsLoading, setProductsLoading] = useState(true)

  useEffect(() => {
    if (!client?.priceListId) {
      setPriceListName(null)
      return
    }

    let isMounted = true
    database.get<PriceList>('price_lists').find(client.priceListId)
      .then((pl) => { if (isMounted) setPriceListName(pl.name) })
      .catch(() => { /* Price list may not exist locally */ })

    return () => { isMounted = false }
  }, [client?.priceListId])

  // Invoices for this client. Invoices reference the client's local id; also match the
  // server id defensively in case a record was stored with it.
  const clientLocalId = client?.id
  const clientServerId = client?.serverId ?? null
  useEffect(() => {
    if (!clientLocalId) return
    const ids = clientServerId ? [clientLocalId, clientServerId] : [clientLocalId]

    setInvoicesLoading(true)
    const sub = database
      .get<Invoice>('invoices')
      .query(Q.where('client_id', Q.oneOf(ids)))
      .observeWithColumns(['status', 'invoice_number', 'is_local', 'total', 'issue_date', 'sync_error_json', 'server_created_at'])
      .subscribe((records) => {
        const sorted = [...records].sort((a, b) => {
          if (a.issueDate > b.issueDate) return -1
          if (a.issueDate < b.issueDate) return 1
          return (b.serverCreatedAt || 0) - (a.serverCreatedAt || 0)
        })
        setInvoices(sorted.map((inv) => ({
          id: inv.id,
          displayNumber: inv.invoiceNumber || t('invoices.draft'),
          status: inv.status,
          issueDate: inv.issueDate,
          total: inv.total,
          isLocal: inv.isLocal,
          syncErrorJson: inv.syncErrorJson,
        })))
        setInvoicesLoading(false)
      })

    return () => sub.unsubscribe()
  }, [clientLocalId, clientServerId])

  // Products bought: aggregate invoice items of this client's (non-cancelled) invoices.
  const purchasedInvoiceKey = invoices
    .filter((inv) => inv.status !== 'cancelled')
    .map((inv) => inv.id)
    .join(',')
  useEffect(() => {
    if (invoicesLoading) return
    let cancelled = false
    const invoiceIds = purchasedInvoiceKey ? purchasedInvoiceKey.split(',') : []

    async function loadProducts() {
      if (invoiceIds.length === 0) {
        if (!cancelled) {
          setProducts([])
          setProductsLoading(false)
        }
        return
      }
      try {
        const items = await database
          .get<InvoiceItem>('invoice_items')
          .query(Q.where('invoice_id', Q.oneOf(invoiceIds)))
          .fetch()

        const productIds = [...new Set(items.map((item) => item.productId).filter(Boolean))]
        const productRecords = productIds.length > 0
          ? await database.get<Product>('products').query(Q.where('server_id', Q.oneOf(productIds))).fetch()
          : []
        const namesByServerId = new Map(productRecords.map((p) => [p.serverId, p.name]))

        const aggregated = new Map<string, ClientProductRow>()
        for (const item of items) {
          const existing = aggregated.get(item.productId)
          if (existing) {
            existing.quantity += item.quantity
            existing.total += item.total
          } else {
            aggregated.set(item.productId, {
              productId: item.productId,
              name: namesByServerId.get(item.productId) || item.description || t('invoices.unknownProduct'),
              quantity: item.quantity,
              total: item.total,
            })
          }
        }

        const rows = [...aggregated.values()].sort((a, b) => b.quantity - a.quantity)
        if (!cancelled) setProducts(rows)
      } catch (error) {
        if (__DEV__) console.warn('Failed to load client products:', error)
      } finally {
        if (!cancelled) setProductsLoading(false)
      }
    }

    loadProducts()
    return () => { cancelled = true }
  }, [purchasedInvoiceKey, invoicesLoading])

  const handleDelete = () => {
    Alert.alert(
      t('clients.deleteTitle'),
      t('clients.deleteConfirm'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('common.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await database.write(async () => {
                await client!.markAsDeleted()
              })
              runSync().catch((e) => console.warn('[sync] post-action sync failed:', e.message))
              router.back()
            } catch (error) {
              if (__DEV__) console.warn('Failed to delete client:', error)
            }
          },
        },
      ],
    )
  }

  // Starts a new invoice with this client preselected; the create screen applies
  // the selection after its own fresh-mount reset.
  const handleNewInvoice = () => {
    if (!client) return
    router.push({ pathname: '/(tabs)/invoices/create', params: { clientId: client.id } })
  }

  const getSalesmanName = (salesmanId: string | null): string | null => {
    if (!salesmanId || !config?.salesman?.salesmen) return null
    const salesman = config.salesman.salesmen.find((s) => s.id === salesmanId)
    return salesman?.name ?? salesmanId
  }

  const parseAddress = (addressJson: string | null): Record<string, string> | null => {
    if (!addressJson) return null
    try {
      return JSON.parse(addressJson)
    } catch {
      return null
    }
  }

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <Stack.Screen options={{ title: t('clients.client') }} />
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    )
  }

  if (!client) {
    return (
      <View style={styles.loadingContainer}>
        <Stack.Screen options={{ title: t('clients.client') }} />
        <Text style={styles.errorText}>{t('clients.clientNotFound')}</Text>
      </View>
    )
  }

  const address = parseAddress(client.addressJson)
  const locationData = (() => {
    if (!client.locationJson) return null
    try {
      return JSON.parse(client.locationJson) as { lat: number; lng: number }
    } catch {
      return null
    }
  })()

  const getTypeBadge = (type: string) => {
    switch (type) {
      case 'company':
        return { label: t('clientTypes.company'), bg: colors.badge, color: colors.badgeText }
      case 'individual':
        return { label: t('clientTypes.individual'), bg: colors.badge, color: colors.badgeText }
      case 'contact':
        return { label: t('clientTypes.contact'), bg: colors.badge, color: colors.badgeText }
      default:
        return { label: type, bg: colors.badge, color: colors.badgeText }
    }
  }

  const badge = getTypeBadge(client.type)
  const contactLine = client.phone || client.email || null
  const latestInvoice = invoices[0]

  const tabs: { key: DetailTab; label: string }[] = [
    { key: 'summary', label: t('clients.tabSummary') },
    { key: 'invoices', label: t('clients.tabInvoices') },
    { key: 'products', label: t('clients.tabProducts') },
  ]

  const renderInfoRow = (label: string, value: string, isLast = false) => (
    <View style={[styles.infoRow, isLast && styles.infoRowLast]}>
      <Text style={styles.infoLabel} numberOfLines={1}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={2}>{value}</Text>
    </View>
  )

  const renderSummary = () => {
    const addressRows = address
      ? ([
          address.street ? { label: t('clients.street'), value: address.street } : null,
          address.city ? { label: t('clients.city'), value: address.city } : null,
          address.state ? { label: t('clients.state'), value: address.state } : null,
        ].filter(Boolean) as { label: string; value: string }[])
      : []

    return (
      <>
        {/* Contact Information */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('clients.contactInfo')}</Text>
          <View style={styles.infoCard}>
            {renderInfoRow(t('clients.email'), client.email || t('clients.notProvided'))}
            {renderInfoRow(t('clients.phone'), client.phone || t('clients.notProvided'))}
            {renderInfoRow(t('clients.taxId'), client.taxId || t('clients.notProvided'), true)}
          </View>
        </View>

        {/* Address */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('clients.address')}</Text>
          <View style={styles.infoCard}>
            {address ? (
              addressRows.map((row, index) => (
                <View key={row.label} style={[styles.infoRow, index === addressRows.length - 1 && styles.infoRowLast]}>
                  <Text style={styles.infoLabel} numberOfLines={1}>{row.label}</Text>
                  <Text style={styles.infoValue} numberOfLines={2}>{row.value}</Text>
                </View>
              ))
            ) : (
              <Text style={styles.noDataText}>{t('clients.noAddress')}</Text>
            )}
          </View>
        </View>

        {/* Location */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('clients.location')}</Text>
          <LocationPicker value={locationData} readOnly />
        </View>

        {/* Assignment */}
        {(client.salesmanId || client.priceListId) && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('clients.assignment')}</Text>
            <View style={styles.infoCard}>
              {client.salesmanId &&
                renderInfoRow(
                  t('clients.salesman'),
                  getSalesmanName(client.salesmanId) || t('clients.noSalesman'),
                  !client.priceListId,
                )}
              {client.priceListId &&
                renderInfoRow(t('clients.priceList'), priceListName || t('clients.noPriceList'), true)}
            </View>
          </View>
        )}

        {/* Financial */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{t('clients.financial')}</Text>
          <View style={styles.infoCard}>
            <View style={[styles.infoRow, styles.infoRowLast]}>
              <Text style={styles.infoLabel} numberOfLines={1}>{t('clients.balance')}</Text>
              <Text
                style={[
                  styles.balanceValue,
                  client.balance > 0 && styles.balancePositive,
                  client.balance < 0 && styles.balanceNegative,
                ]}
                numberOfLines={1}
              >
                {formatCurrency(client.balance)}
              </Text>
            </View>
          </View>
        </View>

        {(client.isLocal || canDeleteClient) && (
          <TouchableOpacity
            style={styles.deleteButton}
            onPress={handleDelete}
            accessibilityRole="button"
            accessibilityLabel={t('common.delete')}
          >
            <Text style={styles.deleteButtonText}>{t('common.delete')}</Text>
          </TouchableOpacity>
        )}
      </>
    )
  }

  const renderInvoices = () => {
    if (invoicesLoading) {
      return <ActivityIndicator style={styles.tabLoading} color={colors.primary} />
    }
    if (invoices.length === 0) {
      return <Text style={styles.emptyText}>{t('clients.noClientInvoices')}</Text>
    }
    return (
      <View style={styles.listCard}>
        {invoices.map((inv, index) => {
          const status = STATUS_CONFIG[inv.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.draft
          return (
            <TouchableOpacity
              key={inv.id}
              style={[styles.listRow, index === invoices.length - 1 && styles.listRowLast]}
              onPress={() => router.push(`/(tabs)/invoices/${inv.id}`)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`${t('createInvoice.invoiceType')} ${inv.displayNumber}`}
            >
              <View style={styles.listRowMain}>
                <View style={styles.listRowTitleLine}>
                  <Text style={styles.listRowTitle} numberOfLines={1}>{inv.displayNumber}</Text>
                  {inv.isLocal && (
                    <View style={[styles.unsyncedDot, inv.syncErrorJson ? styles.errorDot : null]} />
                  )}
                  <View style={[styles.statusBadge, { backgroundColor: status.bg }]}>
                    <Text style={[styles.statusBadgeText, { color: status.color }]} numberOfLines={1}>
                      {status.label}
                    </Text>
                  </View>
                </View>
                <Text style={styles.listRowSubtitle} numberOfLines={1}>
                  {formatDate(inv.issueDate)}
                </Text>
              </View>
              <Text style={styles.listRowAmount} numberOfLines={1}>{formatCurrency(inv.total)}</Text>
            </TouchableOpacity>
          )
        })}
      </View>
    )
  }

  const renderProducts = () => {
    if (invoicesLoading || productsLoading) {
      return <ActivityIndicator style={styles.tabLoading} color={colors.primary} />
    }
    if (products.length === 0) {
      return <Text style={styles.emptyText}>{t('clients.noClientProducts')}</Text>
    }
    return (
      <View style={styles.listCard}>
        {products.map((product, index) => (
          <View
            key={product.productId}
            style={[styles.listRow, index === products.length - 1 && styles.listRowLast]}
          >
            <View style={styles.listRowMain}>
              <Text style={styles.listRowTitle} numberOfLines={1}>{product.name}</Text>
              <Text style={styles.listRowSubtitle} numberOfLines={1}>
                {t('clients.unitsBought', { count: product.quantity })}
              </Text>
            </View>
            <Text style={styles.listRowAmount} numberOfLines={1}>{formatCurrency(product.total)}</Text>
          </View>
        ))}
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          title: client.name,
          headerRight: (canUpdateClient || client.isLocal) ? () => (
            <TouchableOpacity
              onPress={() => router.push({ pathname: '/(tabs)/clients/edit', params: { id: client.id } })}
              accessibilityRole="button"
              accessibilityLabel={t('common.edit')}
            >
              <Text style={styles.editButton}>{t('common.edit')}</Text>
            </TouchableOpacity>
          ) : undefined,
        }}
      />

      <ScrollView
        style={styles.container}
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 24 }]}
        stickyHeaderIndices={[1]}
      >
        {/* Identity + balance + primary action */}
        <View style={styles.top}>
          <View style={styles.identity}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{client.name.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={styles.identityMain}>
              <Text style={styles.clientName} numberOfLines={2}>{client.name}</Text>
              <View style={styles.headerBadges}>
                <View style={[styles.typeBadge, { backgroundColor: badge.bg }]}>
                  <Text style={[styles.typeBadgeText, { color: badge.color }]} numberOfLines={1}>
                    {badge.label}
                  </Text>
                </View>
                {client.isLocal && (
                  <View style={styles.unsyncedBadge}>
                    <Text style={styles.unsyncedBadgeText} numberOfLines={1}>{t('status.notSynced')}</Text>
                  </View>
                )}
              </View>
              {contactLine ? (
                <Text style={styles.identityContact} numberOfLines={1}>{contactLine}</Text>
              ) : null}
            </View>
          </View>

          <View style={styles.balanceCard}>
            <View style={styles.balanceMain}>
              <Text style={styles.balanceLabel} numberOfLines={1}>{t('clients.outstanding')}</Text>
              <Text
                style={[
                  styles.balanceAmount,
                  client.balance > 0 && styles.balancePositive,
                  client.balance < 0 && styles.balanceNegative,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatCurrency(client.balance)}
              </Text>
            </View>
            {!invoicesLoading && invoices.length > 0 && (
              <TouchableOpacity
                style={styles.balanceAside}
                onPress={() => setActiveTab('invoices')}
                accessibilityRole="button"
                accessibilityLabel={t('clients.tabInvoices')}
              >
                <View style={styles.balanceAsideText}>
                  <Text style={styles.balanceMeta} numberOfLines={1}>
                    {t('clients.invoiceCount', { count: invoices.length })}
                  </Text>
                  {latestInvoice && (
                    <Text style={styles.balanceMetaMuted} numberOfLines={1}>
                      {t('clients.latestInvoice', { number: latestInvoice.displayNumber })}
                    </Text>
                  )}
                </View>
                <ChevronRightIcon color={colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>

          {canCreateInvoice && (
            <TouchableOpacity
              style={styles.primaryButton}
              onPress={handleNewInvoice}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={t('home.newInvoice')}
            >
              <Text style={styles.primaryButtonText} numberOfLines={1}>{t('home.newInvoice')}</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Segmented tabs (sticky). The plain wrapper keeps the row layout inside the sticky header. */}
        <View>
          <View style={styles.tabBar}>
            {tabs.map((tab) => (
              <TouchableOpacity
                key={tab.key}
                style={[styles.tab, activeTab === tab.key && styles.tabActive]}
                onPress={() => setActiveTab(tab.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: activeTab === tab.key }}
              >
                <Text
                  style={[styles.tabText, activeTab === tab.key && styles.tabTextActive]}
                  numberOfLines={1}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.tabContent}>
          {activeTab === 'summary' && renderSummary()}
          {activeTab === 'invoices' && renderInvoices()}
          {activeTab === 'products' && renderProducts()}
        </View>
      </ScrollView>
    </View>
  )
}

const createStyles = (c: Colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: c.bgSecondary,
  },
  content: {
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
  editButton: {
    fontSize: 16,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
    color: c.primary,
  },
  top: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 12,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: c.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 20,
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
    color: c.primaryText,
    letterSpacing: -0.8,
  },
  identityMain: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  clientName: {
    fontSize: 19,
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
    color: c.text,
    letterSpacing: -0.6,
  },
  headerBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  typeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 20,
  },
  typeBadgeText: {
    fontSize: 11,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
  },
  unsyncedBadge: {
    backgroundColor: c.badge,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 20,
  },
  unsyncedBadgeText: {
    fontSize: 11,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
    color: c.badgeText,
  },
  identityContact: {
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textSecondary,
  },
  balanceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: c.card,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: c.border,
  },
  balanceMain: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  balanceLabel: {
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.88,
  },
  balanceAmount: {
    fontSize: 22,
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
    color: c.text,
    letterSpacing: -0.8,
  },
  balanceAside: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '50%',
  },
  balanceAsideText: {
    alignItems: 'flex-end',
    flexShrink: 1,
  },
  balanceMeta: {
    fontSize: 13,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
    color: c.text,
  },
  balanceMetaMuted: {
    fontSize: 12,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textMuted,
  },
  primaryButton: {
    backgroundColor: c.primary,
    borderRadius: 18,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: c.primaryText,
    fontSize: 16,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
  },
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginTop: 12,
    backgroundColor: c.bgSecondary,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    marginBottom: -1,
  },
  tabActive: {
    borderBottomColor: c.primary,
  },
  tabText: {
    fontSize: 15,
    fontFamily: 'DMSans_500Medium',
    fontWeight: '500',
    color: c.textMuted,
  },
  tabTextActive: {
    color: c.primary,
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
  },
  tabContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  tabLoading: {
    marginTop: 24,
  },
  emptyText: {
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textMuted,
    textAlign: 'center',
    paddingVertical: 32,
  },
  section: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 11,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.88,
    marginBottom: 6,
  },
  infoCard: {
    backgroundColor: c.card,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 4,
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
  infoRowLast: {
    borderBottomWidth: 0,
  },
  infoLabel: {
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textSecondary,
    flexShrink: 0,
    maxWidth: '45%',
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
  balanceValue: {
    fontSize: 16,
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
    color: c.text,
  },
  balancePositive: {
    color: c.statusActive,
  },
  balanceNegative: {
    color: c.danger,
  },
  noDataText: {
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textMuted,
    fontStyle: 'italic',
    paddingVertical: 10,
  },
  listCard: {
    backgroundColor: c.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: c.border,
    overflow: 'hidden',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 64,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.borderLight,
  },
  listRowLast: {
    borderBottomWidth: 0,
  },
  listRowMain: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  listRowTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  listRowTitle: {
    flexShrink: 1,
    fontSize: 15,
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
    color: c.text,
  },
  listRowSubtitle: {
    fontSize: 13,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textSecondary,
  },
  listRowAmount: {
    maxWidth: '40%',
    fontSize: 15,
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
    color: c.primary,
    letterSpacing: -0.5,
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
  deleteButton: {
    backgroundColor: c.danger,
    borderRadius: 18,
    padding: 16,
    alignItems: 'center' as const,
    marginTop: 8,
  },
  deleteButtonText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600' as const,
  },
})
