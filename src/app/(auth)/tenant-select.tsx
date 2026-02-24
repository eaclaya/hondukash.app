import { useState } from 'react'
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native'
import { useRouter } from 'expo-router'
import { useAuthStore } from '@/stores/auth'
import { useTranslation } from '@/i18n'

export default function TenantSelectScreen() {
  const [businessCode, setBusinessCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { setTenantCode } = useAuthStore()
  const router = useRouter()
  const { t } = useTranslation()

  const handleContinue = () => {
    const code = businessCode.trim().toLowerCase()
    if (!code) {
      setError(t('auth.businessCodeRequired'))
      return
    }
    if (!/^[a-z0-9-]+$/.test(code)) {
      setError(t('auth.businessCodeInvalid'))
      return
    }
    setError(null)
    setTenantCode(code)
    router.push('/(auth)/login')
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={styles.content}>
        <View style={styles.header}>
          <Text style={styles.logo}>HonduKash</Text>
          <Text style={styles.subtitle}>{t('auth.mobileSales')}</Text>
        </View>

        <View style={styles.form}>
          <Text style={styles.label}>{t('auth.businessCode')}</Text>
          <TextInput
            style={[styles.input, error ? styles.inputError : null]}
            value={businessCode}
            onChangeText={(text) => {
              setBusinessCode(text)
              setError(null)
            }}
            placeholder={t('auth.businessCodePlaceholder')}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="go"
            onSubmitEditing={handleContinue}
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <Text style={styles.hint}>
            {t('auth.businessCodeHint')}
          </Text>

          <TouchableOpacity
            style={styles.button}
            onPress={handleContinue}
            activeOpacity={0.8}
          >
            <Text style={styles.buttonText}>{t('auth.continue')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  header: {
    alignItems: 'center',
    marginBottom: 48,
  },
  logo: {
    fontSize: 36,
    fontWeight: '700',
    color: '#1e40af',
  },
  subtitle: {
    fontSize: 16,
    color: '#64748b',
    marginTop: 4,
  },
  form: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: '#0f172a',
    backgroundColor: '#f8fafc',
  },
  inputError: {
    borderColor: '#ef4444',
  },
  error: {
    color: '#ef4444',
    fontSize: 13,
    marginTop: 6,
  },
  hint: {
    color: '#94a3b8',
    fontSize: 13,
    marginTop: 8,
    marginBottom: 24,
  },
  button: {
    backgroundColor: '#1e40af',
    borderRadius: 10,
    paddingVertical: 16,
    alignItems: 'center',
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
})
