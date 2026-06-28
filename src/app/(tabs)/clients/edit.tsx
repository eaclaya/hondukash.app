import { useState, useEffect, useMemo } from 'react'
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native'
import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import Svg, { Path } from 'react-native-svg'
import { database } from '@/db'
import { useTranslation } from '@/i18n'
import { useConfigStore } from '@/stores/config'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { runSync } from '@/sync/engine'
import { showToast } from '@/components/Toast'
import LocationPicker from '@/components/LocationPicker'
import { useTheme } from '@/theme'
import type { Colors } from '@/theme'
import type Client from '@/db/models/Client'
import type PriceList from '@/db/models/PriceList'

export default function EditClientScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const router = useRouter()
  const { t } = useTranslation()
  const { config } = useConfigStore()
  const { isConnected } = useNetworkStatus()
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [client, setClient] = useState<Client | null>(null)

  const [name, setName] = useState('')
  const [type, setType] = useState<string>('individual')
  const [taxId, setTaxId] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [street, setStreet] = useState('')
  const [city, setCity] = useState('')
  const [state, setState] = useState('')
  const [salesmanId, setSalesmanId] = useState<string | null>(null)
  const [priceListId, setPriceListId] = useState<string | null>(null)
  const [priceLists, setPriceLists] = useState<PriceList[]>([])
  const [locationCoords, setLocationCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [scrollEnabled, setScrollEnabled] = useState(true)

  const CLIENT_TYPES = [
    { value: 'individual', label: t('clientTypes.individual') },
    { value: 'company', label: t('clientTypes.company') },
    { value: 'contact', label: t('clientTypes.contact') },
  ]

  useEffect(() => {
    database
      .get<PriceList>('price_lists')
      .query()
      .fetch()
      .then(setPriceLists)
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!id) return

    let isMounted = true

    async function loadClient() {
      try {
        const record = await database.get<Client>('clients').find(id)
        if (!isMounted) return

        setClient(record)
        setName(record.name)
        setType(record.type)
        setTaxId(record.taxId || '')
        setEmail(record.email || '')
        setPhone(record.phone || '')
        setSalesmanId(record.salesmanId)
        setPriceListId(record.priceListId)

        if (record.addressJson) {
          try {
            const address = JSON.parse(record.addressJson)
            setStreet(address.street || '')
            setCity(address.city || '')
            setState(address.state || '')
          } catch {
            // Invalid JSON, ignore
          }
        }

        if (record.locationJson) {
          try {
            setLocationCoords(JSON.parse(record.locationJson))
          } catch {
            // Invalid JSON, ignore
          }
        }
      } catch (error) {
        if (__DEV__) console.warn('Failed to load client:', error)
        Alert.alert(t('common.error'), t('clients.loadFailed'))
        router.back()
      } finally {
        if (isMounted) setIsLoading(false)
      }
    }

    loadClient()
    return () => {
      isMounted = false
    }
  }, [id])

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert(t('common.validation'), t('clients.nameRequired'))
      return
    }

    if (!client) return

    setIsSaving(true)

    try {
      const addressObj: Record<string, string> = {}
      if (street.trim()) addressObj.street = street.trim()
      if (city.trim()) addressObj.city = city.trim()
      if (state.trim()) addressObj.state = state.trim()

      // Merge location coords into address object for the API
      if (locationCoords) {
        addressObj.lat = String(locationCoords.lat)
        addressObj.lng = String(locationCoords.lng)
      }

      await database.write(async () => {
        await client.update((c) => {
          c.name = name.trim()
          c.type = type
          c.taxId = taxId.trim() || null
          c.email = email.trim() || null
          c.phone = phone.trim() || null
          c.addressJson =
            Object.keys(addressObj).length > 0
              ? JSON.stringify(addressObj)
              : null
          c.locationJson = locationCoords ? JSON.stringify(locationCoords) : null
          c.salesmanId = salesmanId
          c.priceListId = priceListId
          c.isLocal = true
        })
      })

      showToast(t('common.success'), 'success')
      if (isConnected) {
        runSync().catch((e) => console.warn('[sync] post-save sync failed:', e.message))
      }
      router.back()
    } catch (error) {
      if (__DEV__) console.warn('Failed to update client:', error)
      Alert.alert(t('common.error'), t('clients.updateFailed'))
    } finally {
      setIsSaving(false)
    }
  }

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <Stack.Screen
          options={{
            title: t('clients.editClient'),
            headerBackTitleVisible: false,
            headerBackVisible: false,
            headerLeft: () => (
              <TouchableOpacity
                onPress={() => router.navigate(`/(tabs)/clients/${id}`)}
                accessibilityRole="button"
                accessibilityLabel={t('common.back')}
                style={{
                  padding: 8,
                  marginLeft: -8,
                  backgroundColor: 'transparent',
                  shadowColor: 'transparent',
                  shadowOpacity: 0,
                  shadowRadius: 0,
                  elevation: 0,
                }}
              >
                <BackArrowIcon color={colors.text} size={24} />
              </TouchableOpacity>
            )
          }}
        />
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    )
  }

  return (
    <KeyboardAvoidingView
      style={styles.flexFull}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={scrollEnabled}
        nestedScrollEnabled
      >
        <Stack.Screen
          options={{
            title: t('clients.editClient'),
            headerBackTitleVisible: false,
            headerBackVisible: false,
            headerLeft: () => (
              <TouchableOpacity
                onPress={() => router.navigate(`/(tabs)/clients/${id}`)}
                accessibilityRole="button"
                accessibilityLabel={t('common.back')}
                style={{
                  padding: 8,
                  marginLeft: -8,
                  backgroundColor: 'transparent',
                  shadowColor: 'transparent',
                  shadowOpacity: 0,
                  shadowRadius: 0,
                  elevation: 0,
                }}
              >
                <BackArrowIcon color={colors.text} size={24} />
              </TouchableOpacity>
            )
          }}
        />

        {/* Name */}
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>
            {t('clients.name')} <Text style={styles.required}>*</Text>
          </Text>
          <TextInput
            style={styles.input}
            placeholder={t('clients.namePlaceholder')}
            placeholderTextColor={colors.placeholder}
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
            accessibilityLabel={t('clients.name')}
          />
        </View>

        {/* Type Picker */}
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>{t('clients.type')}</Text>
          <View style={styles.typeSelector}>
            {CLIENT_TYPES.map((option) => (
              <TouchableOpacity
                key={option.value}
                style={[
                  styles.typeOption,
                  type === option.value && styles.typeOptionActive,
                ]}
                onPress={() => setType(option.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected: type === option.value }}
              >
                <Text
                  style={[
                    styles.typeOptionText,
                    type === option.value && styles.typeOptionTextActive,
                  ]}
                >
                  {option.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Tax ID */}
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>{t('clients.taxId')}</Text>
          <TextInput
            style={styles.input}
            placeholder={t('clients.taxIdPlaceholder')}
            placeholderTextColor={colors.placeholder}
            value={taxId}
            onChangeText={setTaxId}
            autoCapitalize="none"
            accessibilityLabel={t('clients.taxId')}
          />
        </View>

        {/* Email */}
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>{t('clients.email')}</Text>
          <TextInput
            style={styles.input}
            placeholder={t('clients.emailPlaceholder')}
            placeholderTextColor={colors.placeholder}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            accessibilityLabel={t('clients.email')}
          />
        </View>

        {/* Phone */}
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>{t('clients.phone')}</Text>
          <TextInput
            style={styles.input}
            placeholder={t('clients.phonePlaceholder')}
            placeholderTextColor={colors.placeholder}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            accessibilityLabel={t('clients.phone')}
          />
        </View>

        {/* Salesman Selector */}
        {config?.salesman?.enabled && config.salesman.salesmen?.length > 0 && (
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>{t('clients.salesman')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pickerScroll}>
              <View style={styles.pickerRow}>
                <TouchableOpacity
                  style={[
                    styles.pickerChip,
                    salesmanId === null && styles.pickerChipActive,
                  ]}
                  onPress={() => setSalesmanId(null)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: salesmanId === null }}
                >
                  <Text
                    style={[
                      styles.pickerChipText,
                      salesmanId === null && styles.pickerChipTextActive,
                    ]}
                  >
                    {t('clients.noSalesman')}
                  </Text>
                </TouchableOpacity>
                {config.salesman.salesmen.map((s) => (
                  <TouchableOpacity
                    key={s.id}
                    style={[
                      styles.pickerChip,
                      salesmanId === s.id && styles.pickerChipActive,
                    ]}
                    onPress={() => setSalesmanId(s.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: salesmanId === s.id }}
                  >
                    <Text
                      style={[
                        styles.pickerChipText,
                        salesmanId === s.id && styles.pickerChipTextActive,
                      ]}
                    >
                      {s.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
          </View>
        )}

        {/* Price List Selector */}
        {priceLists.length > 0 && (
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>{t('clients.priceList')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pickerScroll}>
              <View style={styles.pickerRow}>
                <TouchableOpacity
                  style={[
                    styles.pickerChip,
                    priceListId === null && styles.pickerChipActive,
                  ]}
                  onPress={() => setPriceListId(null)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: priceListId === null }}
                >
                  <Text
                    style={[
                      styles.pickerChipText,
                      priceListId === null && styles.pickerChipTextActive,
                    ]}
                  >
                    {t('clients.noPriceList')}
                  </Text>
                </TouchableOpacity>
                {priceLists.map((pl) => (
                  <TouchableOpacity
                    key={pl.id}
                    style={[
                      styles.pickerChip,
                      priceListId === pl.id && styles.pickerChipActive,
                    ]}
                    onPress={() => setPriceListId(pl.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: priceListId === pl.id }}
                  >
                    <Text
                      style={[
                        styles.pickerChipText,
                        priceListId === pl.id && styles.pickerChipTextActive,
                      ]}
                    >
                      {pl.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
          </View>
        )}

        {/* Address Section */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{t('clients.address')}</Text>
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>{t('clients.street')}</Text>
          <TextInput
            style={styles.input}
            placeholder={t('clients.streetPlaceholder')}
            placeholderTextColor={colors.placeholder}
            value={street}
            onChangeText={setStreet}
            autoCapitalize="words"
            textContentType="streetAddressLine1"
            accessibilityLabel={t('clients.street')}
          />
        </View>

        <View style={styles.rowFields}>
          <View style={[styles.fieldGroup, styles.flexFull]}>
            <Text style={styles.label}>{t('clients.city')}</Text>
            <TextInput
              style={styles.input}
              placeholder={t('clients.cityPlaceholder')}
              placeholderTextColor={colors.placeholder}
              value={city}
              onChangeText={setCity}
              autoCapitalize="words"
              textContentType="addressCity"
              accessibilityLabel={t('clients.city')}
            />
          </View>
          <View style={[styles.fieldGroup, styles.flexFull]}>
            <Text style={styles.label}>{t('clients.stateDept')}</Text>
            <TextInput
              style={styles.input}
              placeholder={t('clients.departmentPlaceholder')}
              placeholderTextColor={colors.placeholder}
              value={state}
              onChangeText={setState}
              autoCapitalize="words"
              textContentType="addressState"
              accessibilityLabel={t('clients.state')}
            />
          </View>
        </View>

        {/* Location Section */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{t('clients.location')}</Text>
        </View>

        <View style={styles.fieldGroup}>
          <LocationPicker value={locationCoords} onChange={setLocationCoords} onScrollEnabled={setScrollEnabled} />
        </View>

        {/* Save Button */}
        <TouchableOpacity
          style={[styles.saveButton, isSaving && styles.saveButtonDisabled]}
          onPress={handleSave}
          disabled={isSaving}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={t('clients.updateClient')}
        >
          <Text style={styles.saveButtonText}>
            {isSaving ? t('common.saving') : t('clients.updateClient')}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    flexFull: {
      flex: 1,
    },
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
    fieldGroup: {
      marginBottom: 16,
    },
    label: {
      fontSize: 11,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.88,
      marginBottom: 6,
    },
    required: {
      color: c.danger,
    },
    input: {
      backgroundColor: c.card,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 18,
      paddingVertical: 14,
      fontSize: 15,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.text,
    },
    typeSelector: {
      flexDirection: 'row',
      gap: 8,
    },
    typeOption: {
      flex: 1,
      paddingVertical: 14,
      paddingHorizontal: 12,
      borderRadius: 14,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center',
    },
    typeOptionActive: {
      backgroundColor: c.primary,
      borderColor: c.primary,
    },
    typeOptionText: {
      fontSize: 14,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.textSecondary,
    },
    typeOptionTextActive: {
      color: c.primaryText,
    },
    pickerScroll: {
      marginTop: 8,
    },
    pickerRow: {
      flexDirection: 'row',
      gap: 8,
    },
    pickerChip: {
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 14,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.border,
    },
    pickerChipActive: {
      backgroundColor: c.primary,
      borderColor: c.primary,
    },
    pickerChipText: {
      fontSize: 14,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.textSecondary,
    },
    pickerChipTextActive: {
      color: c.primaryText,
    },
    sectionHeader: {
      marginTop: 8,
      marginBottom: 16,
      paddingTop: 16,
      borderTopWidth: 1,
      borderTopColor: c.borderLight,
    },
    sectionTitle: {
      fontSize: 11,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.88,
    },
    rowFields: {
      flexDirection: 'row',
      gap: 12,
    },
    saveButton: {
      backgroundColor: c.primary,
      borderRadius: 18,
      paddingVertical: 18,
      alignItems: 'center',
      marginTop: 16,
    },
    saveButtonDisabled: {
      opacity: 0.5,
    },
    saveButtonText: {
      color: c.primaryText,
      fontSize: 16,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
    },
  })

function BackArrowIcon({ color = '#000000', size = 24 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 19l-7-7 7-7"
        stroke={color}
        strokeWidth={2.5}
        strokeLinejoin="round"
      />
    </Svg>
  )
}
