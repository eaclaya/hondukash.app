import { useState, useEffect, useMemo, useCallback } from 'react';
import { View, Text, TextInput, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { database } from '@/db';
import { useTranslation } from '@/i18n';
import { useTheme, type Colors } from '@/theme';
import { useSync } from '@/hooks/useSync';
import { useFeatureAccess } from '@/hooks/useFeatureAccess';
import SyncIndicator from '@/components/SyncIndicator';
import type Client from '@/db/models/Client';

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
      .observeWithColumns(['name', 'type', 'phone', 'email', 'is_local', 'server_id', 'created_at'])
      .subscribe((records) => {
        const sorted = [...records].sort((a, b) => (b._raw.created_at as number) - (a._raw.created_at as number));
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

    return (
      <TouchableOpacity
        style={styles.card}
        onPress={() => router.push(`/(tabs)/clients/${item.id}`)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`${t('clients.client')} ${item.name}`}
      >
        <View style={styles.cardHeader}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{item.name.charAt(0).toUpperCase()}</Text>
          </View>
          <View style={styles.cardInfo}>
            <View style={styles.nameRow}>
              <Text style={styles.clientName} numberOfLines={1}>
                {item.name}
              </Text>
              {item.isLocal && <View style={styles.unsyncedDot} />}
            </View>
            <View style={[styles.typeBadge, { backgroundColor: badge.bg }]}>
              <Text style={[styles.typeBadgeText, { color: badge.color }]}>{badge.label}</Text>
            </View>
          </View>
        </View>

        <View style={styles.contactInfo}>
          {item.phone && (
            <View style={styles.contactRow}>
              <Text style={styles.contactLabel}>{t('clients.phone')}</Text>
              <Text style={styles.contactValue}>{item.phone}</Text>
            </View>
          )}
          {item.email && (
            <View style={styles.contactRow}>
              <Text style={styles.contactLabel}>{t('clients.email')}</Text>
              <Text style={styles.contactValue} numberOfLines={1}>
                {item.email}
              </Text>
            </View>
          )}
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
      <Stack.Screen options={{ title: t('clients.title'), headerRight: () => <SyncIndicator /> }} />

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          placeholder={t('clients.searchPlaceholder')}
          placeholderTextColor={colors.placeholder}
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          accessibilityLabel={t('clients.searchPlaceholder')}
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
          showsVerticalScrollIndicator={false}
          overScrollMode="never"
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.text} colors={[colors.text]} />
          }
        />
      )}

      {/* FAB */}
      {canCreateClient && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => router.push('/(tabs)/clients/create')}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={t('clients.createNew')}
        >
          <Text style={styles.fabIcon}>+</Text>
        </TouchableOpacity>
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
    searchContainer: {
      paddingHorizontal: 28,
      paddingTop: 12,
      paddingBottom: 12,
      backgroundColor: c.bg,
      borderBottomWidth: 1,
      borderBottomColor: c.border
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
      borderColor: c.border
    },
    filterContainer: {
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 28,
      paddingVertical: 10,
      backgroundColor: c.bg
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
      paddingHorizontal: 28,
      paddingTop: 20,
      paddingBottom: 100,
      gap: 12
    },
    card: {
      backgroundColor: c.card,
      borderRadius: 18,
      padding: 18,
      borderWidth: 1,
      borderColor: c.border
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center'
    },
    avatar: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: c.primary,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 12
    },
    avatarText: {
      fontSize: 18,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.primaryText
    },
    cardInfo: {
      flex: 1
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginBottom: 4
    },
    clientName: {
      fontSize: 16,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.text,
      letterSpacing: -0.3,
      flex: 1
    },
    unsyncedDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: c.statusInactive
    },
    typeBadge: {
      alignSelf: 'flex-start',
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 20
    },
    typeBadgeText: {
      fontSize: 11,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600'
    },
    contactInfo: {
      marginTop: 12,
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: c.borderLight,
      gap: 6
    },
    contactRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center'
    },
    contactLabel: {
      fontSize: 13,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted
    },
    contactValue: {
      fontSize: 13,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.text,
      flex: 1,
      textAlign: 'right',
      marginLeft: 16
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
    },
    fab: {
      position: 'absolute',
      right: 28,
      bottom: 24,
      width: 56,
      height: 56,
      borderRadius: 18,
      backgroundColor: c.primary,
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: c.border
    },
    fabIcon: {
      fontSize: 28,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.primaryText,
      marginTop: -2
    }
  });
