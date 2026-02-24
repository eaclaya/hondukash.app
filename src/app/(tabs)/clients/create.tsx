import { useState } from 'react'
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native'
import { Stack, useRouter } from 'expo-router'
import { database } from '@/db'
import { useTranslation } from '@/i18n'
import type Client from '@/db/models/Client'

export default function CreateClientScreen() {
  const router = useRouter()
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [type, setType] = useState<string>('individual')
  const [taxId, setTaxId] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [street, setStreet] = useState('')
  const [city, setCity] = useState('')
  const [state, setState] = useState('')
  const [isSaving, setIsSaving] = useState(false)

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

      await database.write(async () => {
        await database.get<Client>('clients').create((client) => {
          client.name = name.trim()
          client.type = type
          client.taxId = taxId.trim() || null
          client.email = email.trim() || null
          client.phone = phone.trim() || null
          client.addressJson =
            Object.keys(addressObj).length > 0
              ? JSON.stringify(addressObj)
              : null
          client.balance = 0
          client.isSynced = false
        })
      })

      router.back()
    } catch (error) {
      console.error('Failed to create client:', error)
      Alert.alert(t('common.error'), t('clients.createFailed'))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Stack.Screen options={{ title: t('clients.newClient') }} />

        {/* Name */}
        <View style={styles.fieldGroup}>
          <Text style={styles.label}>
            {t('clients.name')} <Text style={styles.required}>*</Text>
          </Text>
          <TextInput
            style={styles.input}
            placeholder={t('clients.namePlaceholder')}
            placeholderTextColor="#94a3b8"
            value={name}
            onChangeText={setName}
            autoCapitalize="words"
            autoFocus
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
            placeholderTextColor="#94a3b8"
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
            placeholderTextColor="#94a3b8"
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
            placeholderTextColor="#94a3b8"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            accessibilityLabel={t('clients.phone')}
          />
        </View>

        {/* Address Section */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{t('clients.address')}</Text>
        </View>

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>{t('clients.street')}</Text>
          <TextInput
            style={styles.input}
            placeholder={t('clients.streetPlaceholder')}
            placeholderTextColor="#94a3b8"
            value={street}
            onChangeText={setStreet}
            autoCapitalize="words"
            textContentType="streetAddressLine1"
            accessibilityLabel={t('clients.street')}
          />
        </View>

        <View style={styles.rowFields}>
          <View style={[styles.fieldGroup, styles.flex]}>
            <Text style={styles.label}>{t('clients.city')}</Text>
            <TextInput
              style={styles.input}
              placeholder={t('clients.cityPlaceholder')}
              placeholderTextColor="#94a3b8"
              value={city}
              onChangeText={setCity}
              autoCapitalize="words"
              textContentType="addressCity"
              accessibilityLabel={t('clients.city')}
            />
          </View>
          <View style={[styles.fieldGroup, styles.flex]}>
            <Text style={styles.label}>{t('clients.stateDept')}</Text>
            <TextInput
              style={styles.input}
              placeholder={t('clients.departmentPlaceholder')}
              placeholderTextColor="#94a3b8"
              value={state}
              onChangeText={setState}
              autoCapitalize="words"
              textContentType="addressState"
              accessibilityLabel={t('clients.state')}
            />
          </View>
        </View>

        {/* Save Button */}
        <TouchableOpacity
          style={[styles.saveButton, isSaving && styles.saveButtonDisabled]}
          onPress={handleSave}
          disabled={isSaving}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={t('clients.saveClient')}
        >
          <Text style={styles.saveButtonText}>
            {isSaving ? t('common.saving') : t('clients.saveClient')}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  fieldGroup: {
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 6,
  },
  required: {
    color: '#dc2626',
  },
  input: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 15,
    color: '#0f172a',
  },
  typeSelector: {
    flexDirection: 'row',
    gap: 8,
  },
  typeOption: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    alignItems: 'center',
  },
  typeOptionActive: {
    backgroundColor: '#1e40af',
    borderColor: '#1e40af',
  },
  typeOptionText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#64748b',
  },
  typeOptionTextActive: {
    color: '#ffffff',
  },
  sectionHeader: {
    marginTop: 8,
    marginBottom: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0f172a',
  },
  rowFields: {
    flexDirection: 'row',
    gap: 12,
  },
  saveButton: {
    backgroundColor: '#1e40af',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 16,
  },
  saveButtonDisabled: {
    opacity: 0.5,
  },
  saveButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
})
