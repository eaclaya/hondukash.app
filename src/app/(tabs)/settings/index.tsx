import { useState } from 'react'
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from 'react-native'
import { Stack, useRouter } from 'expo-router'
import { useAuthStore } from '@/stores/auth'
import { useSync } from '@/hooks/useSync'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { useAuth } from '@/hooks/useAuth'
import { timeAgo } from '@/shared/utils'
import { database } from '@/db'
import { useTranslation, useLocaleStore } from '@/i18n'
import type { Locale } from '@/i18n'

export default function SettingsScreen() {
  const { user, store, stores, tenant } = useAuthStore()
  const { sync, bootstrap, status, lastSyncAt, isSyncing, error } = useSync()
  const { isConnected } = useNetworkStatus()
  const { logout } = useAuth()
  const router = useRouter()
  const { t } = useTranslation()
  const { locale, setLocale } = useLocaleStore()
  const [isResetting, setIsResetting] = useState(false)

  const handleFullSync = async () => {
    if (!isConnected) {
      Alert.alert(t('settings.offlineTitle'), t('settings.needOnlineSync'))
      return
    }
    try {
      await bootstrap()
    } catch {
      Alert.alert(t('settings.syncFailed'), t('settings.syncFailedMessage'))
    }
  }

  const handleResetData = () => {
    Alert.alert(
      t('settings.resetLocalData'),
      t('settings.resetConfirmMessage'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('settings.reset'),
          style: 'destructive',
          onPress: async () => {
            if (!isConnected) {
              Alert.alert(t('settings.offlineTitle'), t('settings.needOnlineReset'))
              return
            }
            setIsResetting(true)
            try {
              await database.write(async () => {
                await database.unsafeResetDatabase()
              })
              await bootstrap()
              Alert.alert(t('common.success'), t('settings.resetSuccess'))
            } catch {
              Alert.alert(t('common.error'), t('settings.resetFailed'))
            } finally {
              setIsResetting(false)
            }
          },
        },
      ]
    )
  }

  const handleLogout = () => {
    Alert.alert(t('auth.signOut'), t('auth.signOutConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('auth.signOut'),
        style: 'destructive',
        onPress: async () => {
          await logout()
          router.replace('/(auth)/tenant-select')
        },
      },
    ])
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: t('settings.title') }} />

      {/* Account Section */}
      <Text style={styles.sectionTitle}>{t('settings.account')}</Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>{t('settings.name')}</Text>
          <Text style={styles.rowValue}>{user?.name || '—'}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>{t('settings.email')}</Text>
          <Text style={styles.rowValue}>{user?.email || '—'}</Text>
        </View>
        <View style={[styles.row, styles.lastRow]}>
          <Text style={styles.rowLabel}>{t('settings.business')}</Text>
          <Text style={styles.rowValue}>{tenant?.domain || '—'}</Text>
        </View>
      </View>

      {/* Store Section */}
      <Text style={styles.sectionTitle}>{t('settings.store')}</Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>{t('settings.currentStore')}</Text>
          <Text style={styles.rowValue}>{store?.name || '—'}</Text>
        </View>
        <View style={[styles.row, styles.lastRow]}>
          <Text style={styles.rowLabel}>{t('settings.storeCode')}</Text>
          <Text style={styles.rowValue}>{store?.code || '—'}</Text>
        </View>
      </View>

      {/* Language Section */}
      <Text style={styles.sectionTitle}>{t('settings.language')}</Text>
      <View style={styles.card}>
        <View style={styles.languageRow}>
          <TouchableOpacity
            style={[
              styles.languageOption,
              locale === 'es' && styles.languageOptionActive,
            ]}
            onPress={() => setLocale('es' as Locale)}
            accessibilityRole="radio"
            accessibilityState={{ selected: locale === 'es' }}
          >
            <Text
              style={[
                styles.languageOptionText,
                locale === 'es' && styles.languageOptionTextActive,
              ]}
            >
              {t('settings.spanish')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.languageOption,
              locale === 'en' && styles.languageOptionActive,
            ]}
            onPress={() => setLocale('en' as Locale)}
            accessibilityRole="radio"
            accessibilityState={{ selected: locale === 'en' }}
          >
            <Text
              style={[
                styles.languageOptionText,
                locale === 'en' && styles.languageOptionTextActive,
              ]}
            >
              {t('settings.english')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Sync Section */}
      <Text style={styles.sectionTitle}>{t('settings.sync')}</Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>{t('settings.syncStatus')}</Text>
          <View style={[styles.statusDot, isConnected ? styles.online : styles.offline]} />
          <Text style={styles.rowValue}>
            {isConnected ? t('common.online') : t('common.offline')}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>{t('settings.lastSync')}</Text>
          <Text style={styles.rowValue}>
            {lastSyncAt ? timeAgo(lastSyncAt, t) : t('settings.never')}
          </Text>
        </View>
        <View style={[styles.row, styles.lastRow]}>
          <Text style={styles.rowLabel}>{t('settings.syncState')}</Text>
          <Text style={styles.rowValue}>
            {status === 'idle' && t('settings.ready')}
            {status === 'pulling' && t('settings.downloadingShort')}
            {status === 'pushing' && t('settings.uploadingShort')}
            {status === 'success' && t('settings.complete')}
            {status === 'error' && t('common.error')}
          </Text>
        </View>
        {error && (
          <Text style={styles.syncError}>{error}</Text>
        )}
      </View>

      {/* Sync Actions */}
      <View style={styles.actionsGroup}>
        <TouchableOpacity
          style={[styles.actionButton, isSyncing && styles.actionButtonDisabled]}
          onPress={sync}
          disabled={isSyncing || !isConnected}
          activeOpacity={0.8}
        >
          {isSyncing ? (
            <ActivityIndicator color="#1e40af" size="small" />
          ) : (
            <Text style={styles.actionButtonText}>{t('settings.syncNow')}</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionButton, isSyncing && styles.actionButtonDisabled]}
          onPress={handleFullSync}
          disabled={isSyncing || !isConnected}
          activeOpacity={0.8}
        >
          <Text style={styles.actionButtonText}>{t('settings.fullReSync')}</Text>
        </TouchableOpacity>
      </View>


      {/* Danger Zone */}
      <Text style={[styles.sectionTitle, styles.dangerTitle]}>{t('settings.dangerZone')}</Text>
      <View style={styles.dangerCard}>
        <TouchableOpacity
          style={[styles.dangerButton, isResetting && styles.actionButtonDisabled]}
          onPress={handleResetData}
          disabled={isResetting || isSyncing}
          activeOpacity={0.8}
        >
          {isResetting ? (
            <ActivityIndicator color="#dc2626" size="small" />
          ) : (
            <Text style={styles.dangerButtonText}>{t('settings.resetLocalData')}</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.logoutButton}
          onPress={handleLogout}
          activeOpacity={0.8}
        >
          <Text style={styles.logoutButtonText}>{t('auth.signOut')}</Text>
        </TouchableOpacity>
      </View>

      {/* App Info */}
      <View style={styles.appInfo}>
        <Text style={styles.appInfoText}>{t('settings.appVersion')}</Text>
        <Text style={styles.appInfoText}>{t('settings.appTagline')}</Text>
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
    paddingBottom: 40,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
    marginTop: 20,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  lastRow: {
    borderBottomWidth: 0,
  },
  rowLabel: {
    fontSize: 14,
    color: '#64748b',
  },
  rowValue: {
    fontSize: 14,
    fontWeight: '500',
    color: '#0f172a',
    flex: 1,
    textAlign: 'right',
    marginLeft: 16,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  online: {
    backgroundColor: '#22c55e',
  },
  offline: {
    backgroundColor: '#f59e0b',
  },
  syncError: {
    fontSize: 13,
    color: '#dc2626',
    paddingHorizontal: 4,
    paddingBottom: 12,
  },
  languageRow: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 12,
  },
  languageOption: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  languageOptionActive: {
    backgroundColor: '#1e40af',
    borderColor: '#1e40af',
  },
  languageOptionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748b',
  },
  languageOptionTextActive: {
    color: '#ffffff',
  },
  actionsGroup: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 12,
  },
  actionButton: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#1e40af',
    paddingVertical: 14,
    alignItems: 'center',
  },
  actionButtonDisabled: {
    opacity: 0.5,
  },
  actionButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1e40af',
  },
  dangerTitle: {
    color: '#dc2626',
    marginTop: 32,
  },
  dangerCard: {
    gap: 12,
  },
  dangerButton: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#dc2626',
    paddingVertical: 14,
    alignItems: 'center',
  },
  dangerButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#dc2626',
  },
  logoutButton: {
    backgroundColor: '#dc2626',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
  },
  logoutButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#ffffff',
  },
  appInfo: {
    alignItems: 'center',
    marginTop: 32,
    gap: 4,
  },
  appInfoText: {
    fontSize: 12,
    color: '#94a3b8',
  },
})
