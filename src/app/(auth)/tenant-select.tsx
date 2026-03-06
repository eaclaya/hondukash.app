import { useState, useMemo } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, Image } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuthStore } from '@/stores/auth';
import { useTranslation } from '@/i18n';
import { useTheme } from '@/theme';
import type { Colors } from '@/theme';

export default function TenantSelectScreen() {
  const [businessCode, setBusinessCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { setTenantCode } = useAuthStore();
  const router = useRouter();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const handleContinue = () => {
    const code = businessCode.trim().toLowerCase();
    if (!code) {
      setError(t('auth.businessCodeRequired'));
      return;
    }
    if (!/^[a-z0-9-]+$/.test(code)) {
      setError(t('auth.businessCodeInvalid'));
      return;
    }
    setError(null);
    setTenantCode(code);
    router.push('/(auth)/login');
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={styles.content}>
        <View style={styles.header}>
          <Image source={require('../../../assets/icon.png')} style={styles.logoIcon} />
          <Text style={styles.logo}>HonduKash</Text>
        </View>

        <View style={styles.form}>
          <TextInput
            style={[styles.input, error ? styles.inputError : null]}
            value={businessCode}
            onChangeText={(text) => {
              setBusinessCode(text);
              setError(null);
            }}
            placeholder={t('auth.businessCodePlaceholder')}
            placeholderTextColor={colors.placeholder}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="go"
            onSubmitEditing={handleContinue}
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <Text style={styles.hint}>{t('auth.businessCodeHint')}</Text>

          <TouchableOpacity style={styles.button} onPress={handleContinue} activeOpacity={0.8}>
            <Text style={styles.buttonText}>{t('auth.continue')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: c.bgSecondary
    },
    content: {
      flex: 1,
      justifyContent: 'center',
      paddingHorizontal: 24
    },
    header: {
      alignItems: 'center',
      marginBottom: 48
    },
    logoIcon: {
      width: 80,
      height: 80,
      marginBottom: 12,
      borderRadius: 20
    },
    logo: {
      fontSize: 36,
      fontWeight: '700',
      fontFamily: 'DMSans_700Bold',
      color: c.primary,
      letterSpacing: -1.44
    },
    subtitle: {
      fontSize: 16,
      fontFamily: 'DMSans_400Regular',
      color: c.textSecondary,
      marginTop: 4
    },
    form: {
      backgroundColor: c.card,
      borderRadius: 18,
      padding: 24,
      borderWidth: 1,
      borderColor: c.border
    },
    label: {
      fontSize: 14,
      fontWeight: '600',
      fontFamily: 'DMSans_600SemiBold',
      color: c.textSecondary,
      marginBottom: 8
    },
    input: {
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 14,
      paddingHorizontal: 18,
      paddingVertical: 16,
      fontSize: 15,
      fontFamily: 'DMSans_400Regular',
      color: c.text,
      backgroundColor: c.card
    },
    inputError: {
      borderColor: c.danger
    },
    error: {
      color: c.danger,
      fontSize: 13,
      fontFamily: 'DMSans_400Regular',
      marginTop: 6
    },
    hint: {
      color: c.textMuted,
      fontSize: 13,
      fontFamily: 'DMSans_400Regular',
      marginTop: 8,
      marginBottom: 24
    },
    button: {
      backgroundColor: c.primary,
      borderRadius: 18,
      paddingVertical: 18,
      alignItems: 'center'
    },
    buttonText: {
      color: c.primaryText,
      fontSize: 14,
      fontWeight: '600',
      fontFamily: 'DMSans_600SemiBold'
    }
  });
