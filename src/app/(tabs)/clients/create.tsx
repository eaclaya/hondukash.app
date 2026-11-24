import { useState, useEffect, useMemo, type ReactNode } from 'react'
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
  BackHandler,
} from 'react-native'
import { Stack, useRouter, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { database } from '@/db'
import { useTranslation } from '@/i18n'
import { useConfigStore } from '@/stores/config'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import { runSync } from '@/sync/engine'
import { showToast } from '@/components/Toast'
import LocationPicker from '@/components/LocationPicker'
import BottomSheet from '@/components/BottomSheet'
import { ChevronRightIcon } from '@/components/ActionIcons'
import { useTheme } from '@/theme'
import type { Colors } from '@/theme'
import type Client from '@/db/models/Client'
import type PriceList from '@/db/models/PriceList'
import { useInvoiceDraftStore } from '@/stores/invoice-draft'

type SectionKey = 'address' | 'location' | 'assignment'
type PickerKind = 'salesman' | 'priceList'

interface PickerOption {
  id: string | null
  label: string
}

export default function CreateClientScreen() {
  const router = useRouter()
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>()
  const { t } = useTranslation()
  const { config } = useConfigStore()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const styles = useMemo(() => createStyles(colors), [colors])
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
  const { isConnected } = useNetworkStatus()
  const [isSaving, setIsSaving] = useState(false)
  const [locationCoords, setLocationCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [scrollEnabled, setScrollEnabled] = useState(true)
  // New client: optional sections start collapsed (no data yet).
  const [expanded, setExpanded] = useState<Record<SectionKey, boolean>>({
    address: false,
    location: false,
    assignment: false,
  })
  // Kind is kept after closing so the sheet's content doesn't swap while it slides out.
  const [pickerKind, setPickerKind] = useState<PickerKind>('salesman')
  const [pickerVisible, setPickerVisible] = useState(false)
  const openPicker = (kind: PickerKind) => {
    setPickerKind(kind)
    setPickerVisible(true)
  }

  useEffect(() => {
    if (returnTo !== 'invoice') return

    const onBackPress = () => {
      router.back()
      router.navigate('/(tabs)/invoices/create')
      return true
    }

    const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress)
    return () => subscription.remove()
  }, [returnTo])

  useEffect(() => {
    database
      .get<PriceList>('price_lists')
      .query()
      .fetch()
      .then(setPriceLists)
      .catch(() => {})
  }, [])

  const CLIENT_TYPES = [
    { value: 'individual', label: t('clientTypes.individual') },
    { value: 'company', label: t('clientTypes.company') },
    { value: 'contact', label: t('clientTypes.contact') },
  ]

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert(t('common.validation'), t('clients.nameRequired'))
      return
    }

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

      const createdClient = await database.write(async () => {
        return await database.get<Client>('clients').create((client) => {
          client.name = name.trim()
          client.type = type
          client.taxId = taxId.trim() || null
          client.email = email.trim() || null
          client.phone = phone.trim() || null
          client.addressJson =
            Object.keys(addressObj).length > 0
              ? JSON.stringify(addressObj)
              : null
          client.locationJson = locationCoords ? JSON.stringify(locationCoords) : null
          client.balance = 0
          client.isLocal = true
          client.isActive = true
          client.salesmanId = salesmanId
          client.priceListId = priceListId
        })
      })

      showToast(t('common.success'), 'success')
      if (isConnected) {
        runSync().catch((e) => console.warn('[sync] post-save sync failed:', e.message))
      }

      if (returnTo === 'invoice') {
        const draft = useInvoiceDraftStore.getState()
        draft.setClient(
          createdClient.id,
          createdClient.name,
          createdClient.priceListId,
          createdClient.salesmanId
        )
        if (createdClient.priceListId) {
          draft.setInvoicePriceList(createdClient.priceListId)
        }
        draft.nextStep()
        router.back()
        router.navigate('/(tabs)/invoices/create')
      } else {
        router.back()
      }
    } catch (error) {
      if (__DEV__) console.warn('Failed to create client:', error)
      Alert.alert(t('common.error'), t('clients.createFailed'))
    } finally {
      setIsSaving(false)
    }
  }

  const handleCancel = () => {
    if (returnTo === 'invoice') {
      router.back()
      router.navigate('/(tabs)/invoices/create')
    } else {
      if (router.canGoBack()) router.back()
      else router.navigate('/(tabs)/clients')
    }
  }

  const toggleSection = (key: SectionKey) =>
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }))

  const showSalesman = !!(config?.salesman?.enabled && config.salesman.salesmen?.length > 0)
  const showPriceList = priceLists.length > 0

  const salesmanOptions: PickerOption[] = [
    { id: null, label: t('clients.noSalesman') },
    ...(config?.salesman?.salesmen ?? []).map((s) => ({ id: s.id as string | null, label: s.name })),
  ]
  const priceListOptions: PickerOption[] = [
    { id: null, label: t('clients.noPriceList') },
    ...priceLists.map((pl) => ({ id: pl.id as string | null, label: pl.name })),
  ]

  const salesmanLabel = salesmanOptions.find((o) => o.id === salesmanId)?.label ?? t('clients.noSalesman')
  const priceListLabel = priceListOptions.find((o) => o.id === priceListId)?.label ?? t('clients.noPriceList')

  const headerOptions = {
    title: t('clients.newClient'),
    headerBackVisible: false,
    headerLeft: () => (
      <TouchableOpacity
        onPress={handleCancel}
        accessibilityRole="button"
        accessibilityLabel={t('common.cancel')}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Text style={styles.headerCancel}>{t('common.cancel')}</Text>
      </TouchableOpacity>
    ),
    headerRight: () => (
      <TouchableOpacity
        onPress={handleSave}
        disabled={isSaving}
        accessibilityRole="button"
        accessibilityLabel={t('clients.saveClient')}
        accessibilityState={{ disabled: isSaving }}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        {isSaving ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <Text style={styles.headerSave}>{t('common.save')}</Text>
        )}
      </TouchableOpacity>
    ),
  }

  const pickerOptions = pickerKind === 'salesman' ? salesmanOptions : priceListOptions
  const pickerSelected = pickerKind === 'salesman' ? salesmanId : priceListId
  const onPickerSelect = (value: string | null) => {
    if (pickerKind === 'salesman') setSalesmanId(value)
    else setPriceListId(value)
    setPickerVisible(false)
  }

  return (
    <View style={styles.flexFull}>
      <Stack.Screen options={headerOptions} />
      <ScrollView
        style={styles.container}
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 24 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        scrollEnabled={scrollEnabled}
        nestedScrollEnabled
      >
        {/* Basic info */}
        <FormSection title={t('clients.basicInfo')} styles={styles} colors={colors}>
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
                    numberOfLines={1}
                  >
                    {option.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={styles.fieldGroupLast}>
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
        </FormSection>

        {/* Contact info */}
        <FormSection title={t('clients.contactInfo')} styles={styles} colors={colors}>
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

          <View style={styles.fieldGroupLast}>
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
        </FormSection>

        {/* Address */}
        <FormSection
          title={t('clients.address')}
          styles={styles}
          colors={colors}
          expanded={expanded.address}
          onToggle={() => toggleSection('address')}
          summary={[street, city, state].filter((v) => v.trim()).join(', ')}
        >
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
            <View style={[styles.fieldGroupLast, styles.flexFull]}>
              <Text style={styles.label} numberOfLines={1}>{t('clients.city')}</Text>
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
            <View style={[styles.fieldGroupLast, styles.flexFull]}>
              <Text style={styles.label} numberOfLines={1}>{t('clients.stateDept')}</Text>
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
        </FormSection>

        {/* Location */}
        <FormSection
          title={t('clients.location')}
          styles={styles}
          colors={colors}
          expanded={expanded.location}
          onToggle={() => toggleSection('location')}
          summary={locationCoords ? `${locationCoords.lat.toFixed(5)}, ${locationCoords.lng.toFixed(5)}` : ''}
        >
          <LocationPicker value={locationCoords} onChange={setLocationCoords} onScrollEnabled={setScrollEnabled} />
        </FormSection>

        {/* Assignment */}
        {(showSalesman || showPriceList) && (
          <FormSection
            title={t('clients.assignment')}
            styles={styles}
            colors={colors}
            expanded={expanded.assignment}
            onToggle={() => toggleSection('assignment')}
            summary={[
              showSalesman && salesmanId ? salesmanLabel : null,
              showPriceList && priceListId ? priceListLabel : null,
            ].filter(Boolean).join(' · ')}
          >
            <View style={styles.pickerGroup}>
              {showSalesman && (
                <PickerRow
                  label={t('clients.salesman')}
                  value={salesmanLabel}
                  onPress={() => openPicker('salesman')}
                  styles={styles}
                  colors={colors}
                />
              )}
              {showPriceList && (
                <PickerRow
                  label={t('clients.priceList')}
                  value={priceListLabel}
                  onPress={() => openPicker('priceList')}
                  styles={styles}
                  colors={colors}
                />
              )}
            </View>
          </FormSection>
        )}
      </ScrollView>

      <BottomSheet
        visible={pickerVisible}
        onClose={() => setPickerVisible(false)}
        title={pickerKind === 'salesman' ? t('clients.selectSalesman') : t('clients.selectPriceList')}
      >
        <ScrollView style={styles.sheetList} keyboardShouldPersistTaps="handled">
          {pickerOptions.map((option) => {
            const selected = option.id === pickerSelected
            return (
              <TouchableOpacity
                key={option.id ?? '__none__'}
                style={styles.sheetOption}
                onPress={() => onPickerSelect(option.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
              >
                <Text
                  style={[styles.sheetOptionText, selected && styles.sheetOptionTextSelected]}
                  numberOfLines={1}
                >
                  {option.label}
                </Text>
                {selected && <Text style={styles.sheetCheck}>{'✓'}</Text>}
              </TouchableOpacity>
            )
          })}
        </ScrollView>
      </BottomSheet>
    </View>
  )
}

type FormStyles = ReturnType<typeof createStyles>

/** Titled group of fields. Collapsible when `onToggle` is given; otherwise always open. */
function FormSection({
  title,
  children,
  styles,
  colors,
  expanded = true,
  onToggle,
  summary,
}: {
  title: string
  children: ReactNode
  styles: FormStyles
  colors: Colors
  expanded?: boolean
  onToggle?: () => void
  summary?: string
}) {
  const header = (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle} numberOfLines={1}>{title}</Text>
      {onToggle && (
        <View style={expanded ? styles.chevronOpen : undefined}>
          <ChevronRightIcon color={colors.textMuted} />
        </View>
      )}
    </View>
  )

  return (
    <View style={styles.section}>
      {onToggle ? (
        <TouchableOpacity
          onPress={onToggle}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityState={{ expanded }}
        >
          {header}
          {!expanded && !!summary && (
            <Text style={styles.sectionSummary} numberOfLines={1}>{summary}</Text>
          )}
        </TouchableOpacity>
      ) : (
        header
      )}
      {expanded && <View style={styles.sectionBody}>{children}</View>}
    </View>
  )
}

/** Field-styled row that opens a picker: label left, current value + chevron right. */
function PickerRow({
  label,
  value,
  onPress,
  styles,
  colors,
}: {
  label: string
  value: string
  onPress: () => void
  styles: FormStyles
  colors: Colors
}) {
  return (
    <TouchableOpacity
      style={styles.pickerRow}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
    >
      <Text style={styles.pickerRowLabel} numberOfLines={1}>{label}</Text>
      <Text style={styles.pickerRowValue} numberOfLines={1}>{value}</Text>
      <ChevronRightIcon color={colors.textMuted} />
    </TouchableOpacity>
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
      paddingHorizontal: 16,
      paddingTop: 12,
    },
    headerCancel: {
      fontSize: 16,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.textSecondary,
    },
    headerSave: {
      fontSize: 16,
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.primary,
    },
    section: {
      backgroundColor: c.card,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 16,
      paddingVertical: 12,
      marginBottom: 12,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      minHeight: 24,
    },
    sectionTitle: {
      flex: 1,
      fontSize: 11,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.88,
    },
    chevronOpen: {
      transform: [{ rotate: '90deg' }],
    },
    sectionSummary: {
      marginTop: 2,
      fontSize: 14,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.text,
    },
    sectionBody: {
      marginTop: 10,
    },
    fieldGroup: {
      marginBottom: 12,
    },
    fieldGroupLast: {
      marginBottom: 0,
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
      backgroundColor: c.bgSecondary,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: 14,
      paddingVertical: 12,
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
      paddingVertical: 10,
      paddingHorizontal: 8,
      borderRadius: 14,
      backgroundColor: c.bgSecondary,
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
    rowFields: {
      flexDirection: 'row',
      gap: 12,
    },
    pickerGroup: {
      gap: 8,
    },
    pickerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minHeight: 48,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: 14,
      backgroundColor: c.bgSecondary,
      borderWidth: 1,
      borderColor: c.border,
    },
    pickerRowLabel: {
      flexShrink: 0,
      maxWidth: '45%',
      fontSize: 14,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textSecondary,
    },
    pickerRowValue: {
      flex: 1,
      textAlign: 'right',
      fontSize: 14,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.text,
    },
    sheetList: {
      marginBottom: 8,
    },
    sheetOption: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 48,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: c.borderLight,
    },
    sheetOptionText: {
      flex: 1,
      fontSize: 15,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.text,
    },
    sheetOptionTextSelected: {
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      color: c.primary,
    },
    sheetCheck: {
      fontSize: 16,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.primary,
    },
  })
