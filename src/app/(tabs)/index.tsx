import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native'
import { useRouter } from 'expo-router'
import { useAuthStore } from '@/stores/auth'
import { useSync } from '@/hooks/useSync'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { timeAgo } from '@/shared/utils'
import { useTranslation } from '@/i18n'

export default function HomeScreen() {
  const { user, store } = useAuthStore()
  const { sync, status, lastSyncAt, isSyncing, error } = useSync()
  const { isConnected } = useNetworkStatus()
  const router = useRouter()
  const { t } = useTranslation()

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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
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
    backgroundColor: '#dcfce7',
  },
  offline: {
    backgroundColor: '#fef3c7',
  },
  statusText: {
    fontSize: 13,
    color: '#334155',
    fontWeight: '500',
    textAlign: 'center',
  },
  welcome: {
    marginBottom: 24,
  },
  greeting: {
    fontSize: 28,
    fontWeight: '700',
    color: '#0f172a',
  },
  storeName: {
    fontSize: 16,
    color: '#64748b',
    marginTop: 4,
  },
  card: {
    backgroundColor: '#ffffff',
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
    color: '#334155',
    marginBottom: 8,
  },
  syncStatus: {
    fontSize: 14,
    color: '#64748b',
    marginBottom: 16,
  },
  syncButton: {
    backgroundColor: '#1e40af',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  syncButtonDisabled: {
    opacity: 0.5,
  },
  syncButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#0f172a',
    marginBottom: 12,
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  actionCard: {
    backgroundColor: '#ffffff',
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
    color: '#1e40af',
    marginBottom: 8,
  },
  actionLabel: {
    fontSize: 14,
    color: '#334155',
    fontWeight: '500',
  },
})
