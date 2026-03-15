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
import { database } from '@/db'
import { runSync } from '@/sync/engine'
import { formatCurrency } from '@/shared/utils'
import { useTranslation } from '@/i18n'
import { useConfigStore } from '@/stores/config'
import { useTheme, type Colors } from '@/theme'
import LocationPicker from '@/components/LocationPicker'
import { useClient } from '@/hooks/useClients'
import { useFeatureAccess } from '@/hooks/useFeatureAccess'
import type PriceList from '@/db/models/PriceList'

export default function ClientDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const { t } = useTranslation()
  const { config } = useConfigStore()
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const { client, isLoading } = useClient(id)
  const { canUpdateClient, canDeleteClient } = useFeatureAccess()
  const [priceListName, setPriceListName] = useState<string | null>(null)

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

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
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

      {/* Client Header */}
      <View style={styles.header}>
        <View style={styles.avatarLarge}>
          <Text style={styles.avatarLargeText}>
            {client.name.charAt(0).toUpperCase()}
          </Text>
        </View>
        <Text style={styles.clientName}>{client.name}</Text>
        <View style={styles.headerBadges}>
          <View style={[styles.typeBadge, { backgroundColor: badge.bg }]}>
            <Text style={[styles.typeBadgeText, { color: badge.color }]}>
              {badge.label}
            </Text>
          </View>
          {client.isLocal && (
            <View style={styles.unsyncedBadge}>
              <Text style={styles.unsyncedBadgeText}>{t('status.notSynced')}</Text>
            </View>
          )}
        </View>
      </View>

      {/* Contact Information */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('clients.contactInfo')}</Text>
        <View style={styles.infoCard}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('clients.email')}</Text>
            <Text style={styles.infoValue}>
              {client.email || t('clients.notProvided')}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('clients.phone')}</Text>
            <Text style={styles.infoValue}>
              {client.phone || t('clients.notProvided')}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('clients.taxId')}</Text>
            <Text style={styles.infoValue}>
              {client.taxId || t('clients.notProvided')}
            </Text>
          </View>
        </View>
      </View>

      {/* Address */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('clients.address')}</Text>
        <View style={styles.infoCard}>
          {address ? (
            <>
              {address.street && (
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>{t('clients.street')}</Text>
                  <Text style={styles.infoValue}>{address.street}</Text>
                </View>
              )}
              {address.city && (
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>{t('clients.city')}</Text>
                  <Text style={styles.infoValue}>{address.city}</Text>
                </View>
              )}
              {address.state && (
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>{t('clients.state')}</Text>
                  <Text style={styles.infoValue}>{address.state}</Text>
                </View>
              )}
            </>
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
            {client.salesmanId && (
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>{t('clients.salesman')}</Text>
                <Text style={styles.infoValue}>
                  {getSalesmanName(client.salesmanId) || t('clients.noSalesman')}
                </Text>
              </View>
            )}
            {client.priceListId && (
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>{t('clients.priceList')}</Text>
                <Text style={styles.infoValue}>
                  {priceListName || t('clients.noPriceList')}
                </Text>
              </View>
            )}
          </View>
        </View>
      )}

      {/* Financial */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{t('clients.financial')}</Text>
        <View style={styles.infoCard}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>{t('clients.balance')}</Text>
            <Text
              style={[
                styles.balanceValue,
                client.balance > 0 && styles.balancePositive,
                client.balance < 0 && styles.balanceNegative,
              ]}
            >
              {formatCurrency(client.balance)}
            </Text>
          </View>
        </View>
      </View>

      {(client.isLocal || canDeleteClient) && (
        <TouchableOpacity style={styles.deleteButton} onPress={handleDelete}>
          <Text style={styles.deleteButtonText}>{t('common.delete')}</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  )
}

const createStyles = (c: Colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: c.bgSecondary,
  },
  content: {
    paddingHorizontal: 28,
    paddingTop: 20,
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
  header: {
    alignItems: 'center',
    marginBottom: 28,
  },
  avatarLarge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: c.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  avatarLargeText: {
    fontSize: 28,
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
    color: c.primaryText,
    letterSpacing: -1.12,
  },
  clientName: {
    fontSize: 24,
    fontFamily: 'DMSans_700Bold',
    fontWeight: '700',
    color: c.text,
    letterSpacing: -0.88,
    marginBottom: 8,
    textAlign: 'center',
  },
  headerBadges: {
    flexDirection: 'row',
    gap: 8,
  },
  typeBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 20,
  },
  typeBadgeText: {
    fontSize: 12,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
  },
  unsyncedBadge: {
    backgroundColor: c.badge,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 20,
  },
  unsyncedBadgeText: {
    fontSize: 12,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
    color: c.badgeText,
  },
  section: {
    marginBottom: 24,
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
    padding: 20,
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
  infoLabel: {
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    color: c.textSecondary,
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
    paddingVertical: 4,
  },
  deleteButton: {
    backgroundColor: c.danger,
    borderRadius: 18,
    padding: 18,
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
