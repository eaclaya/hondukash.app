import { useState, useMemo, useEffect } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useAuthStore } from '@/stores/auth';
import { useConfigStore } from '@/stores/config';
import { useRegisterStore } from '@/stores/register';
import { useFeatureAccess } from '@/hooks/useFeatureAccess';
import { useSync } from '@/hooks/useSync';
import { useNetworkStatus, useNetworkOverride } from '@/hooks/useNetworkStatus';
import { useAuth } from '@/hooks/useAuth';
import { timeAgo } from '@/shared/utils';
import { database } from '@/db';
import { hasUnsyncedWork } from '@/sync/engine';
import { useTranslation, useLocaleStore } from '@/i18n';
import type { Locale } from '@/i18n';
import { useTheme } from '@/theme';
import type { Colors, ThemeMode } from '@/theme';

export default function SettingsScreen() {
  const { user, store, stores, tenant } = useAuthStore();
  const { sync, bootstrap, forceFullResync, status, lastSyncAt, isSyncing, error } = useSync();
  const { isConnected } = useNetworkStatus();
  const { override, setOverride } = useNetworkOverride();
  const { logout } = useAuth();
  const router = useRouter();
  const { t } = useTranslation();
  const { locale, setLocale } = useLocaleStore();
  const { colors, themeMode, setThemeMode } = useTheme();
  const [isResetting, setIsResetting] = useState(false);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const cashManagement = useConfigStore((st) => st.config?.features?.cash_management ?? false);
  const { status: registerStatus, refresh: refreshRegister } = useRegisterStore();
  const { canAddPayment } = useFeatureAccess();
  useEffect(() => {
    if (isConnected) refreshRegister();
  }, [isConnected, refreshRegister]);

  const handleFullSync = async () => {
    if (!isConnected) {
      Alert.alert(t('settings.offlineTitle'), t('settings.needOnlineSync'));
      return;
    }
    try {
      await bootstrap();
    } catch {
      Alert.alert(t('settings.syncFailed'), t('settings.syncFailedMessage'));
    }
  };

  const handleResetData = async () => {
    if (await hasUnsyncedWork()) {
      Alert.alert(t('auth.unsyncedTitle'), t('settings.unsyncedResetMessage'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('settings.syncNow'), onPress: () => sync() }
      ]);
      return;
    }

    Alert.alert(t('settings.resetLocalData'), t('settings.resetConfirmMessage'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('settings.reset'),
        style: 'destructive',
        onPress: async () => {
          if (!isConnected) {
            Alert.alert(t('settings.offlineTitle'), t('settings.needOnlineReset'));
            return;
          }
          setIsResetting(true);
          try {
            await forceFullResync();
            Alert.alert(t('common.success'), t('settings.resetSuccess'));
          } catch {
            Alert.alert(t('common.error'), t('settings.resetFailed'));
          } finally {
            setIsResetting(false);
          }
        }
      }
    ]);
  };

  const handleLogout = async () => {
    if (await hasUnsyncedWork()) {
      Alert.alert(t('auth.unsyncedTitle'), t('auth.unsyncedMessage'), [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('settings.syncNow'), onPress: () => sync() }
      ]);
      return;
    }

    Alert.alert(t('auth.signOut'), t('auth.signOutConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('auth.signOut'),
        style: 'destructive',
        onPress: async () => {
          await logout();
          router.replace('/(auth)/tenant-select');
        }
      }
    ]);
  };

  const themeOptions: { value: ThemeMode; label: string }[] = [
    { value: 'system', label: t('settings.system') },
    { value: 'light', label: t('settings.light') },
    { value: 'dark', label: t('settings.dark') }
  ];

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

      {/* Cash register: open/close, and sales still owed (checkout contract D §4, §7) */}
      {(cashManagement || registerStatus?.enabled) && (
        <>
          <Text style={styles.sectionTitle}>{t('register.section')}</Text>
          <View style={styles.card}>
            <TouchableOpacity
              style={[styles.row, !canAddPayment && styles.lastRow]}
              onPress={() => router.push('/(tabs)/settings/register')}
              activeOpacity={0.7}
              accessibilityRole="button"
            >
              <Text style={styles.rowLabel}>{t('register.title')}</Text>
              <Text style={styles.rowValue}>
                {registerStatus?.own_session
                  ? t('register.openState', { name: registerStatus.own_session.drawer?.name ?? '' })
                  : t('register.closedState')}
              </Text>
            </TouchableOpacity>
            {canAddPayment && (
              <TouchableOpacity
                style={[styles.row, styles.lastRow]}
                onPress={() => router.push('/(tabs)/settings/collections')}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <Text style={styles.rowLabel}>{t('collections.title')}</Text>
                <Text style={styles.rowValue}>›</Text>
              </TouchableOpacity>
            )}
          </View>
        </>
      )}

      {/* Theme Section */}
      <Text style={styles.sectionTitle}>{t('settings.theme')}</Text>
      <View style={styles.card}>
        <View style={styles.pickerRow}>
          {themeOptions.map((opt) => (
            <TouchableOpacity
              key={opt.value}
              style={[styles.pickerOption, themeMode === opt.value && styles.pickerOptionActive]}
              onPress={() => setThemeMode(opt.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected: themeMode === opt.value }}
            >
              <Text style={[styles.pickerOptionText, themeMode === opt.value && styles.pickerOptionTextActive]}>{opt.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Language Section */}
      <Text style={styles.sectionTitle}>{t('settings.language')}</Text>
      <View style={styles.card}>
        <View style={styles.pickerRow}>
          <TouchableOpacity
            style={[styles.pickerOption, locale === 'es' && styles.pickerOptionActive]}
            onPress={() => setLocale('es' as Locale)}
            accessibilityRole="radio"
            accessibilityState={{ selected: locale === 'es' }}
          >
            <Text style={[styles.pickerOptionText, locale === 'es' && styles.pickerOptionTextActive]}>{t('settings.spanish')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.pickerOption, locale === 'en' && styles.pickerOptionActive]}
            onPress={() => setLocale('en' as Locale)}
            accessibilityRole="radio"
            accessibilityState={{ selected: locale === 'en' }}
          >
            <Text style={[styles.pickerOptionText, locale === 'en' && styles.pickerOptionTextActive]}>{t('settings.english')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Sync Section */}
      <Text style={styles.sectionTitle}>{t('settings.sync')}</Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>{t('settings.syncStatus')}</Text>
          <View style={[styles.statusDot, isConnected ? styles.online : styles.offline]} />
          <Text style={styles.rowValue}>{isConnected ? t('common.online') : t('common.offline')}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>{t('settings.lastSync')}</Text>
          <Text style={styles.rowValue}>{lastSyncAt ? timeAgo(lastSyncAt, t) : t('settings.never')}</Text>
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
        {error && <Text style={styles.syncError}>{error}</Text>}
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
            <ActivityIndicator color={colors.primary} size="small" />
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
            <ActivityIndicator color={colors.danger} size="small" />
          ) : (
            <Text style={styles.dangerButtonText}>{t('settings.resetLocalData')}</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout} activeOpacity={0.8}>
          <Text style={styles.logoutButtonText}>{t('auth.signOut')}</Text>
        </TouchableOpacity>
      </View>

      {/* App Info */}
      <View style={styles.appInfo}>
        <Text style={styles.appInfoText}>{t('settings.appVersion')}</Text>
      </View>
    </ScrollView>
  );
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.bgSecondary
    },
    content: {
      paddingHorizontal: 28,
      paddingBottom: 40
    },
    sectionTitle: {
      fontSize: 11,
      fontWeight: '400',
      fontFamily: 'DMSans_400Regular',
      color: c.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.88,
      marginBottom: 6,
      marginTop: 24
    },
    card: {
      backgroundColor: c.card,
      borderRadius: 18,
      paddingHorizontal: 16,
      borderWidth: 1,
      borderColor: c.border
    },
    row: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: c.borderLight
    },
    lastRow: {
      borderBottomWidth: 0
    },
    rowLabel: {
      fontSize: 14,
      fontWeight: '400',
      fontFamily: 'DMSans_400Regular',
      color: c.textSecondary
    },
    rowValue: {
      fontSize: 14,
      fontWeight: '500',
      fontFamily: 'DMSans_500Medium',
      color: c.text,
      flex: 1,
      textAlign: 'right',
      marginLeft: 16
    },
    statusDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      marginRight: 8
    },
    online: {
      backgroundColor: c.statusActive
    },
    offline: {
      backgroundColor: c.statusInactive
    },
    syncError: {
      fontSize: 13,
      fontWeight: '400',
      fontFamily: 'DMSans_400Regular',
      color: c.danger,
      paddingHorizontal: 4,
      paddingBottom: 12
    },
    pickerRow: {
      flexDirection: 'row',
      gap: 12,
      paddingVertical: 12
    },
    pickerOption: {
      flex: 1,
      paddingVertical: 12,
      borderRadius: 14,
      backgroundColor: c.badge,
      alignItems: 'center'
    },
    pickerOptionActive: {
      backgroundColor: c.primary,
      borderColor: c.primary
    },
    pickerOptionText: {
      fontSize: 14,
      fontWeight: '600',
      fontFamily: 'DMSans_600SemiBold',
      color: c.textSecondary
    },
    pickerOptionTextActive: {
      color: c.primaryText
    },
    actionsGroup: {
      flexDirection: 'row',
      gap: 12,
      marginTop: 12
    },
    actionButton: {
      flex: 1,
      backgroundColor: c.card,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: c.primary,
      paddingVertical: 16,
      alignItems: 'center'
    },
    actionButtonDisabled: {
      opacity: 0.5
    },
    actionButtonText: {
      fontSize: 14,
      fontWeight: '600',
      fontFamily: 'DMSans_600SemiBold',
      color: c.primary
    },
    dangerTitle: {
      color: c.danger,
      marginTop: 32
    },
    dangerCard: {
      gap: 12
    },
    dangerButton: {
      backgroundColor: c.card,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: c.danger,
      paddingVertical: 16,
      alignItems: 'center'
    },
    dangerButtonText: {
      fontSize: 14,
      fontWeight: '600',
      fontFamily: 'DMSans_600SemiBold',
      color: c.danger
    },
    logoutButton: {
      backgroundColor: c.danger,
      borderRadius: 18,
      paddingVertical: 18,
      alignItems: 'center'
    },
    logoutButtonText: {
      fontSize: 16,
      fontWeight: '600',
      fontFamily: 'DMSans_600SemiBold',
      color: c.primaryText
    },
    devPickerOption: {
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: 14,
      backgroundColor: c.badge
    },
    appInfo: {
      alignItems: 'center',
      marginTop: 32,
      gap: 4
    },
    appInfoText: {
      fontSize: 12,
      fontWeight: '400',
      fontFamily: 'DMSans_400Regular',
      color: c.textMuted
    }
  });
