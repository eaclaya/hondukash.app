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
import { useTranslation } from '@/i18n'
import { useTheme, type Colors } from '@/theme'
import type Client from '@/db/models/Client'

export default function ClientsScreen() {
  const router = useRouter()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const [clients, setClients] = useState<Client[]>([])
  const [search, setSearch] = useState('')
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    const sub = database
      .get<Client>('clients')
      .query()
      .observe()
      .subscribe((records) => {
        setClients(records)
        setIsLoading(false)
      })

    return () => sub.unsubscribe()
  }, [])

  const filteredClients = useMemo(() => {
    if (!search.trim()) return clients

    const query = search.toLowerCase()
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        (c.phone && c.phone.toLowerCase().includes(query)) ||
        (c.email && c.email.toLowerCase().includes(query)) ||
        (c.taxId && c.taxId.toLowerCase().includes(query))
    )
  }, [clients, search])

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

  const renderClient = ({ item }: { item: Client }) => {
    const badge = getTypeBadge(item.type)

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
            <Text style={styles.avatarText}>
              {item.name.charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={styles.cardInfo}>
            <View style={styles.nameRow}>
              <Text style={styles.clientName} numberOfLines={1}>
                {item.name}
              </Text>
              {item.isLocal && (
                <View style={styles.unsyncedDot} />
              )}
            </View>
            <View style={[styles.typeBadge, { backgroundColor: badge.bg }]}>
              <Text style={[styles.typeBadgeText, { color: badge.color }]}>
                {badge.label}
              </Text>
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
    )
  }

  const renderEmpty = () => {
    if (isLoading) return null
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyIcon}>C</Text>
        <Text style={styles.emptyTitle}>{t('clients.noClients')}</Text>
        <Text style={styles.emptySubtitle}>
          {search.trim()
            ? t('clients.noClientsSearch')
            : t('clients.noClientsHint')}
        </Text>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: t('clients.title') }} />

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
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={renderEmpty}
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* FAB */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => router.push('/(tabs)/clients/create')}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={t('clients.createNew')}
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
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: c.bg,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  searchInput: {
    backgroundColor: c.bgSecondary,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 15,
    color: c.text,
  },
  listContent: {
    padding: 16,
    paddingBottom: 100,
    gap: 12,
  },
  card: {
    backgroundColor: c.card,
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  avatarText: {
    fontSize: 18,
    fontWeight: '700',
    color: c.primaryText,
  },
  cardInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  clientName: {
    fontSize: 16,
    fontWeight: '600',
    color: c.text,
    flex: 1,
  },
  unsyncedDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: c.statusInactive,
  },
  typeBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typeBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  contactInfo: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: c.borderLight,
    gap: 6,
  },
  contactRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  contactLabel: {
    fontSize: 13,
    color: c.textMuted,
  },
  contactValue: {
    fontSize: 13,
    color: c.text,
    fontWeight: '500',
    flex: 1,
    textAlign: 'right',
    marginLeft: 16,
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
    fontWeight: '700',
    color: c.textMuted,
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: c.text,
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 14,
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
    borderRadius: 28,
    backgroundColor: c.primary,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: c.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  fabIcon: {
    fontSize: 28,
    fontWeight: '400',
    color: c.primaryText,
    marginTop: -2,
  },
})
