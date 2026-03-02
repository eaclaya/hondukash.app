import { useMemo } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native'
import { useRouter } from 'expo-router'
import { useAuthStore } from '@/stores/auth'
import { useSync } from '@/hooks/useSync'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { timeAgo } from '@/shared/utils'
import { useTranslation } from '@/i18n'
import { useTheme, type Colors } from '@/theme'

export default function HomeScreen() {
  const { user, store } = useAuthStore()
  const { sync, status, lastSyncAt, isSyncing, error } = useSync()
  const { isConnected } = useNetworkStatus()
  const router = useRouter()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Connection Status */}
      <View style={[styles.statusBar, isConnected ? styles.online : styles.offline]}>
        <Text style={styles.statusText}>
          {isConnected ? t('common.online') : t('common.offline')}
          {lastSyncAt
            ? ` | ${t('home.lastSync', { time: timeAgo(lastSyncAt, t) })}`
            : ` | ${t('home.notSyncedYet')}`}
        </Text>
      </View>

      {/* Welcome */}
      <View style={styles.welcome}>
        <Text style={styles.greeting}>
          {t('home.greeting', { name: user?.name?.split(' ')[0] ?? '' })}
        </Text>
        <Text style={styles.storeName}>{store?.name}</Text>
      </View>

      {/* Sync Card */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t('home.syncStatus')}</Text>
        <Text style={styles.syncStatus}>
          {status === 'idle' && t('home.readyToSync')}
          {status === 'pulling' && t('home.downloading')}
          {status === 'pushing' && t('home.uploading')}
          {status === 'success' && t('home.syncComplete')}
          {status === 'error' && t('home.syncError', { error: error ?? '' })}
        </Text>
        <TouchableOpacity
          style={[styles.syncButton, isSyncing ? styles.syncButtonDisabled : null]}
          onPress={sync}
          disabled={isSyncing || !isConnected}
          activeOpacity={0.8}
        >
          <Text style={styles.syncButtonText}>
            {isSyncing ? t('home.syncing') : t('home.syncNow')}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Quick Actions */}
      <Text style={styles.sectionTitle}>{t('home.quickActions')}</Text>
      <View style={styles.actionsGrid}>
        <TouchableOpacity
          style={styles.actionCard}
          onPress={() => router.push('/(tabs)/invoices/create')}
        >
          <Text style={styles.actionIcon}>+</Text>
          <Text style={styles.actionLabel}>{t('home.newInvoice')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionCard}
          onPress={() => router.push('/(tabs)/clients/create')}
        >
          <Text style={styles.actionIcon}>+</Text>
          <Text style={styles.actionLabel}>{t('home.newClient')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionCard}
          onPress={() => router.push('/(tabs)/products')}
        >
          <Text style={styles.actionIcon}>P</Text>
          <Text style={styles.actionLabel}>{t('home.products')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionCard}
          onPress={() => router.push('/(tabs)/invoices')}
        >
          <Text style={styles.actionIcon}>F</Text>
          <Text style={styles.actionLabel}>{t('home.invoices')}</Text>
        </TouchableOpacity>
      </View>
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
    paddingBottom: 32,
  },
  statusBar: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    marginBottom: 16,
  },
  online: {
    backgroundColor: c.badge,
  },
  offline: {
    backgroundColor: c.badge,
  },
  statusText: {
    fontSize: 13,
    color: c.text,
    fontWeight: '500',
    textAlign: 'center',
  },
  welcome: {
    marginBottom: 24,
  },
  greeting: {
    fontSize: 28,
    fontWeight: '700',
    color: c.text,
  },
  storeName: {
    fontSize: 16,
    color: c.textSecondary,
    marginTop: 4,
  },
  card: {
    backgroundColor: c.card,
    borderRadius: 12,
    padding: 20,
    marginBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: c.text,
    marginBottom: 8,
  },
  syncStatus: {
    fontSize: 14,
    color: c.textSecondary,
    marginBottom: 16,
  },
  syncButton: {
    backgroundColor: c.primary,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  syncButtonDisabled: {
    opacity: 0.5,
  },
  syncButtonText: {
    color: c.primaryText,
    fontSize: 14,
    fontWeight: '600',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: c.text,
    marginBottom: 12,
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  actionCard: {
    backgroundColor: c.card,
    borderRadius: 12,
    padding: 20,
    width: '47%',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  actionIcon: {
    fontSize: 24,
    fontWeight: '700',
    color: c.primary,
    marginBottom: 8,
  },
  actionLabel: {
    fontSize: 14,
    color: c.text,
    fontWeight: '500',
  },
})
