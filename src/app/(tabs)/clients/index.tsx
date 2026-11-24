import { useState, useEffect, useMemo, useCallback } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { database } from '@/db';
import { useTranslation } from '@/i18n';
import { useTheme, type Colors } from '@/theme';
import { useSync } from '@/hooks/useSync';
import { useFeatureAccess } from '@/hooks/useFeatureAccess';
import { formatCurrency } from '@/shared/utils';
import SyncIndicator from '@/components/SyncIndicator';
import SearchField from '@/components/SearchField';
import HeaderCreateButton from '@/components/HeaderCreateButton';
import type Client from '@/db/models/Client';

/** Newest first. Local (unsynced) clients have no server timestamp yet, so they lead. */
function createdAtOf(client: Client): number {
  const value = (client._raw as Record<string, unknown>).server_created_at;
  return typeof value === 'number' ? value : Number.MAX_SAFE_INTEGER;
}

export default function ClientsScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { sync, isSyncing } = useSync();
  const { canCreateClient } = useFeatureAccess();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const onRefresh = useCallback(() => { setIsRefreshing(true); sync(); }, [sync]);
  useEffect(() => { if (!isSyncing) setIsRefreshing(false); }, [isSyncing]);
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'local'>('all');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const sub = database
      .get<Client>('clients')
      .query()
      .observeWithColumns(['name', 'type', 'phone', 'email', 'balance', 'is_local', 'server_id', 'server_created_at'])
      .subscribe((records) => {
        const sorted = [...records].sort((a, b) => createdAtOf(b) - createdAtOf(a));
        setClients(sorted);
        setIsLoading(false);
      });

    return () => sub.unsubscribe();
  }, []);

  const filteredClients = useMemo(() => {
    let filtered = clients;

    if (filter === 'local') {
      filtered = filtered.filter((c) => c.isLocal);
    }

    if (search.trim()) {
      const query = search.toLowerCase();
      filtered = filtered.filter(
        (c) =>
          c.name.toLowerCase().includes(query) ||
          (c.phone && c.phone.toLowerCase().includes(query)) ||
          (c.email && c.email.toLowerCase().includes(query)) ||
          (c.taxId && c.taxId.toLowerCase().includes(query))
      );
    }

    return filtered;
  }, [clients, search, filter]);

  const getTypeBadge = (type: string) => {
    switch (type) {
      case 'company':
        return { label: t('clientTypes.company'), bg: colors.badge, color: colors.badgeText };
      case 'individual':
        return { label: t('clientTypes.individual'), bg: colors.badge, color: colors.badgeText };
      case 'contact':
        return { label: t('clientTypes.contact'), bg: colors.badge, color: colors.badgeText };
      default:
        return { label: type, bg: colors.badge, color: colors.badgeText };
    }
  };

  const renderClient = ({ item }: { item: Client }) => {
    const badge = getTypeBadge(item.type);
    // One secondary line only: phone, falling back to email.
    const secondary = item.phone || item.email || null;
    const balance = item.balance ?? 0;

    return (
      <TouchableOpacity
        style={styles.row}
        onPress={() => router.push(`/(tabs)/clients/${item.id}`)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${t('clients.client')} ${item.name}`}
      >
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{item.name.charAt(0).toUpperCase()}</Text>
        </View>

        <View style={styles.rowMain}>
          <View style={styles.nameRow}>
            <Text style={styles.clientName} numberOfLines={1}>
              {item.name}
            </Text>
            {item.isLocal && <View style={styles.unsyncedDot} />}
          </View>
          <View style={styles.metaRow}>
            <View style={[styles.typeBadge, { backgroundColor: badge.bg }]}>
              <Text style={[styles.typeBadgeText, { color: badge.color }]} numberOfLines={1}>
                {badge.label}
              </Text>
            </View>
            {secondary ? (
              <Text style={styles.secondaryText} numberOfLines={1}>
                {secondary}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={styles.rowAside}>
          <Text
            style={[
              styles.balance,
              balance > 0 && styles.balancePositive,
              balance < 0 && styles.balanceNegative,
            ]}
            numberOfLines={1}
          >
            {formatCurrency(balance)}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderEmpty = () => {
    if (isLoading) return null;
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyIcon}>C</Text>
        <Text style={styles.emptyTitle}>{t('clients.noClients')}</Text>
        <Text style={styles.emptySubtitle}>{search.trim() ? t('clients.noClientsSearch') : filter === 'local' ? t('clients.noClientsSearch') : t('clients.noClientsHint')}</Text>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          title: t('clients.title'),
          headerRight: () => (
            <View style={styles.headerActions}>
              <SyncIndicator />
              {canCreateClient && (
                <HeaderCreateButton
                  onPress={() => router.push('/(tabs)/clients/create')}
                  accessibilityLabel={t('clients.createNew')}
                />
              )}
            </View>
          ),
        }}
      />

      <View style={styles.listHeader}>
        <View style={styles.searchContainer}>
          <SearchField
            value={search}
            onChangeText={setSearch}
            placeholder={t('clients.searchPlaceholder')}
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
            style={[styles.filterChip, filter === 'local' && styles.filterChipActive]}
            onPress={() => setFilter('local')}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === 'local' }}
          >
            <Text style={[styles.filterChipText, filter === 'local' && styles.filterChipTextActive]}>
              {t('status.local')}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Client List */}
      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredClients}
          keyExtractor={(item) => item.id}
          renderItem={renderClient}
          extraData={clients}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={renderEmpty}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          overScrollMode="never"
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.text} colors={[colors.text]} />
          }
        />
      )}
    </View>
  );
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.bgSecondary
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center'
    },
    listHeader: {
      backgroundColor: c.bg,
      borderBottomWidth: 1,
      borderBottomColor: c.border
    },
    searchContainer: {
      paddingHorizontal: 16,
      paddingTop: 10
    },
    filterContainer: {
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 10
    },
    filterChip: {
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: 20,
      backgroundColor: c.bgSecondary,
      borderWidth: 1,
      borderColor: c.border
    },
    filterChipActive: {
      backgroundColor: c.primary,
      borderColor: c.primary
    },
    filterChipText: {
      fontSize: 13,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.textSecondary
    },
    filterChipTextActive: {
      color: c.primaryText
    },
    listContent: {
      flexGrow: 1,
      paddingBottom: 32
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
      borderBottomColor: c.borderLight
    },
    avatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: c.badge,
      justifyContent: 'center',
      alignItems: 'center'
    },
    avatarText: {
      fontSize: 16,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.badgeText
    },
    rowMain: {
      flex: 1,
      minWidth: 0,
      gap: 4
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8
    },
    clientName: {
      flexShrink: 1,
      fontSize: 15,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text,
      letterSpacing: -0.3
    },
    unsyncedDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: c.statusInactive
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minWidth: 0
    },
    typeBadge: {
      flexShrink: 0,
      paddingHorizontal: 8,
      paddingVertical: 1,
      borderRadius: 20
    },
    typeBadgeText: {
      fontSize: 11,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600'
    },
    secondaryText: {
      flex: 1,
      fontSize: 13,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textSecondary
    },
    rowAside: {
      alignItems: 'flex-end',
      maxWidth: '40%'
    },
    balance: {
      fontSize: 15,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.text,
      letterSpacing: -0.4
    },
    balancePositive: {
      color: c.statusActive
    },
    balanceNegative: {
      color: c.danger
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center'
    },
    emptyContainer: {
      alignItems: 'center',
      paddingTop: 60,
      paddingHorizontal: 32
    },
    emptyIcon: {
      fontSize: 48,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.textMuted,
      marginBottom: 16
    },
    emptyTitle: {
      fontSize: 18,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text,
      letterSpacing: -0.3,
      marginBottom: 8
    },
    emptySubtitle: {
      fontSize: 14,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      textAlign: 'center',
      lineHeight: 20
    }
  });
