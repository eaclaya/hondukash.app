import { useState, useEffect, useMemo, useCallback } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, RefreshControl } from 'react-native'
import { useRouter } from 'expo-router'
import { useAuthStore } from '@/stores/auth'
import { useSync } from '@/hooks/useSync'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { showToast } from '@/components/Toast'
import { database } from '@/db'
import { formatCurrency } from '@/shared/utils'
import { useTranslation } from '@/i18n'
import { useTheme, type Colors } from '@/theme'
import { useFeatureAccess } from '@/hooks/useFeatureAccess'
import SyncIndicator from '@/components/SyncIndicator'
import type Invoice from '@/db/models/Invoice'
import type Product from '@/db/models/Product'

function getGreeting(t: ReturnType<typeof useTranslation>['t']): string {
  const hour = new Date().getHours()
  if (hour < 12) return t('home.goodMorning')
  if (hour < 18) return t('home.goodAfternoon')
  return t('home.goodEvening')
}

function getStatusConfig(c: Colors) {
  return {
    draft: { bg: c.infoBg, color: c.info },
    sent: { bg: c.infoBg, color: c.info },
    partial: { bg: c.infoBg, color: c.info },
    paid: { bg: c.badge, color: c.badgeText },
    overdue: { bg: c.dangerBg, color: c.danger },
    cancelled: { bg: c.dangerBg, color: c.danger },
  }
}

export default function HomeScreen() {
  const { user } = useAuthStore()
  const { sync, isSyncing } = useSync()
  const { isConnected } = useNetworkStatus()
  const router = useRouter()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const STATUS_CONFIG = useMemo(() => getStatusConfig(colors), [colors])
  const { canCreateInvoice, canCreateQuote, canViewRevenue } = useFeatureAccess()
  const [isRefreshing, setIsRefreshing] = useState(false)
  const onRefresh = useCallback(() => { setIsRefreshing(true); sync() }, [sync])
  useEffect(() => { if (!isSyncing) setIsRefreshing(false) }, [isSyncing])

  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [clientNames, setClientNames] = useState<Record<string, string>>({})
  const [productCount, setProductCount] = useState(0)

  useEffect(() => {
    const invSub = database
      .get<Invoice>('invoices')
      .query()
      .observeWithColumns(['status', 'invoice_number', 'total', 'is_local'])
      .subscribe(async (records) => {
        const sorted = [...records].sort((a, b) => {
          if (a.issueDate > b.issueDate) return -1
          if (a.issueDate < b.issueDate) return 1
          return (b.serverCreatedAt || 0) - (a.serverCreatedAt || 0)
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
      })

    const prodSub = database
      .get<Product>('products')
      .query()
      .observeWithColumns(['name', 'price', 'is_active'])
      .subscribe((records) => {
        setProductCount(records.filter((p) => p.isActive).length)
      })

    return () => {
      invSub.unsubscribe()
      prodSub.unsubscribe()
    }
  }, [])

  const totalRevenue = useMemo(
    () => invoices.filter((i) => i.status === 'paid').reduce((a, b) => a + b.total, 0),
    [invoices],
  )
  const totalPending = useMemo(
    () => invoices.filter((i) => i.status === 'sent' || i.status === 'partial').reduce((a, b) => a + b.total, 0),
    [invoices],
  )
  const totalOverdue = useMemo(
    () => invoices.filter((i) => i.status === 'overdue').reduce((a, b) => a + b.total, 0),
    [invoices],
  )
  const paidCount = useMemo(
    () => invoices.filter((i) => i.status === 'paid').length,
    [invoices],
  )

  const recentInvoices = invoices.slice(0, 3)
  const firstName = user?.name?.split(' ')[0] ?? ''

  const handleSync = () => {
    if (isSyncing) return
    if (!isConnected) {
      showToast(t('common.offline'), 'warning')
      return
    }
    sync()
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      overScrollMode="never"
      refreshControl={
        <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.text} colors={[colors.text]} />
      }
    >
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.greetingLabel}>{getGreeting(t)}</Text>
          <Text style={styles.userName}>{firstName}</Text>
        </View>
        <View style={styles.headerRight}>
          <SyncIndicator />
          <TouchableOpacity style={styles.avatar} onPress={handleSync} activeOpacity={0.7}>
            <Text style={styles.avatarText}>
              {user?.name
                ?.split(' ')
                .map((n: string) => n[0])
                .join('')
                .slice(0, 2)
                .toUpperCase() ?? '?'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Hero Revenue Card */}
      <View style={styles.heroCard}>
        <View style={styles.heroCircle1} />
        <View style={styles.heroCircle2} />
        <Text style={styles.heroLabel}>{t('home.totalRevenue').toUpperCase()}</Text>
        <Text style={styles.heroAmount}>{formatCurrency(totalRevenue)}</Text>
        <View style={styles.heroStats}>
          <View>
            <Text style={styles.heroStatLabel}>{t('home.pending').toUpperCase()}</Text>
            <Text style={styles.heroStatValue}>{formatCurrency(totalPending)}</Text>
          </View>
          <View style={styles.heroDivider} />
          <View>
            <Text style={styles.heroStatLabel}>{t('home.overdue').toUpperCase()}</Text>
            <Text style={styles.heroStatOverdue}>{formatCurrency(totalOverdue)}</Text>
          </View>
        </View>
      </View>

      {/* Quick Stats Row */}
      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{invoices.length}</Text>
          <Text style={styles.statLabel}>{t('home.invoices')}</Text>
          <Text style={styles.statSub}>{t('home.total')}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{paidCount}</Text>
          <Text style={styles.statLabel}>{t('home.paid')}</Text>
          <Text style={styles.statSub}>{t('home.thisMonth')}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{productCount}</Text>
          <Text style={styles.statLabel}>{t('home.products')}</Text>
          <Text style={styles.statSub}>{t('home.active')}</Text>
        </View>
      </View>

      {/* Recent Invoices */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{t('home.recentInvoices')}</Text>
        <TouchableOpacity onPress={() => router.push('/(tabs)/invoices')} activeOpacity={0.7}>
          <Text style={styles.seeAll}>{t('home.seeAll')} →</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.recentList}>
        {recentInvoices.map((inv) => {
          const status = STATUS_CONFIG[inv.status as keyof typeof STATUS_CONFIG] || STATUS_CONFIG.draft
          return (
            <TouchableOpacity
              key={inv.id}
              style={styles.recentCard}
              onPress={() => router.push(`/(tabs)/invoices/${inv.id}`)}
              activeOpacity={0.7}
            >
              <View>
                <Text style={styles.recentClient} numberOfLines={1}>
                  {clientNames[inv.clientId] || t('common.loading')}
                </Text>
                <Text style={styles.recentId}>{inv.invoiceNumber || t('invoices.draft')}</Text>
              </View>
              <View style={styles.recentRight}>
                <Text style={styles.recentAmount}>{formatCurrency(inv.total)}</Text>
                <View style={[styles.recentBadge, { backgroundColor: status.bg }]}>
                  <Text style={[styles.recentBadgeText, { color: status.color }]}>
                    {t(`status.${inv.status}` as any)}
                  </Text>
                </View>
              </View>
            </TouchableOpacity>
          )
        })}
      </View>

      {/* CTA Button */}
      {(canCreateInvoice || canCreateQuote) && (
        <TouchableOpacity
          style={styles.ctaButton}
          onPress={() => router.push('/(tabs)/invoices/create')}
          activeOpacity={0.8}
        >
          <Text style={styles.ctaButtonText}>
            + {!canCreateInvoice && canCreateQuote ? t('home.createNewQuote') : t('home.createNewInvoice')}
          </Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  )
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.bgSecondary,
    },
    content: {
      padding: 28,
      paddingBottom: 100,
    },
    // Header
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      marginBottom: 32,
      marginTop: 8,
    },
    greetingLabel: {
      fontSize: 13,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      letterSpacing: 0.04,
      marginBottom: 4,
    },
    userName: {
      fontSize: 26,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text,
      letterSpacing: -1.04,
      lineHeight: 30,
    },
    headerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    avatar: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: c.surfaceDark,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      color: c.surfaceDarkText,
      fontSize: 14,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
    },
    // Hero Revenue Card
    heroCard: {
      backgroundColor: c.surfaceDark,
      borderRadius: 24,
      padding: 28,
      marginBottom: 28,
      position: 'relative',
      overflow: 'hidden',
    },
    heroCircle1: {
      position: 'absolute',
      top: -30,
      right: -30,
      width: 160,
      height: 160,
      borderRadius: 80,
      backgroundColor: 'rgba(255,255,255,0.03)',
    },
    heroCircle2: {
      position: 'absolute',
      bottom: -50,
      left: -20,
      width: 200,
      height: 200,
      borderRadius: 100,
      backgroundColor: 'rgba(255,255,255,0.02)',
    },
    heroLabel: {
      fontSize: 11,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.surfaceDarkMuted,
      letterSpacing: 1.1,
      marginBottom: 8,
    },
    heroAmount: {
      fontSize: 40,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.surfaceDarkText,
      letterSpacing: -1.6,
      lineHeight: 44,
      marginBottom: 24,
    },
    heroStats: {
      flexDirection: 'row',
      gap: 24,
      alignItems: 'center',
    },
    heroStatLabel: {
      fontSize: 11,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.surfaceDarkSubtle,
      letterSpacing: 0.66,
      marginBottom: 2,
    },
    heroStatValue: {
      fontSize: 16,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: 'rgba(255,255,255,0.7)',
    },
    heroStatOverdue: {
      fontSize: 16,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: 'rgba(255,100,80,0.8)',
    },
    heroDivider: {
      width: 1,
      height: 32,
      backgroundColor: c.surfaceDarkDivider,
    },
    // Quick Stats Row
    statsRow: {
      flexDirection: 'row',
      gap: 12,
      marginBottom: 32,
    },
    statCard: {
      flex: 1,
      backgroundColor: c.card,
      borderRadius: 18,
      padding: 18,
      borderWidth: 1,
      borderColor: c.border,
    },
    statNumber: {
      fontSize: 24,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.text,
      letterSpacing: -0.96,
      lineHeight: 28,
    },
    statLabel: {
      fontSize: 11,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.text,
      marginTop: 4,
    },
    statSub: {
      fontSize: 10,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      marginTop: 1,
    },
    // Recent Invoices Section
    sectionHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 16,
    },
    sectionTitle: {
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text,
      letterSpacing: -0.3,
    },
    seeAll: {
      fontSize: 12,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
    },
    recentList: {
      gap: 10,
      marginBottom: 24,
    },
    recentCard: {
      backgroundColor: c.card,
      borderRadius: 18,
      padding: 16,
      paddingHorizontal: 18,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: c.border,
    },
    recentClient: {
      fontSize: 14,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text,
      letterSpacing: -0.28,
      maxWidth: 180,
    },
    recentId: {
      fontSize: 11,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      marginTop: 2,
    },
    recentRight: {
      alignItems: 'flex-end',
    },
    recentAmount: {
      fontSize: 15,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.text,
      letterSpacing: -0.6,
    },
    recentBadge: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 20,
      marginTop: 4,
    },
    recentBadgeText: {
      fontSize: 10,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      letterSpacing: 0.4,
    },
    // CTA Button
    ctaButton: {
      backgroundColor: c.surfaceDark,
      borderRadius: 18,
      padding: 18,
      alignItems: 'center',
    },
    ctaButtonText: {
      color: c.surfaceDarkText,
      fontSize: 14,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      letterSpacing: -0.14,
    },
  })
