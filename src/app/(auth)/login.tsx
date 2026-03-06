import { useState, useMemo } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, ActivityIndicator, Image } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/hooks/useAuth';
import { useAuthStore } from '@/stores/auth';
import { useTranslation } from '@/i18n';
import { useTheme } from '@/theme';
import type { Colors } from '@/theme';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { login, isLoggingIn, loginError, setLoginError } = useAuth();
  const { tenantCode } = useAuthStore();
  const router = useRouter();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const handleLogin = async () => {
    if (!email.trim()) {
      setLoginError(t('auth.emailRequired'));
      return;
    }
    if (!password) {
      setLoginError(t('auth.passwordRequired'));
      return;
    }

    const success = await login(email.trim(), password);
    if (success) {
      router.replace('/(tabs)');
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={styles.content}>
        <View style={styles.header}>
          <Image source={require('../../../assets/icon.png')} style={styles.logoIcon} />
          <Text style={styles.logo}>HonduKash</Text>
        </View>

        <View style={styles.form}>
          <Text style={styles.label}>{t('auth.email')}</Text>
          <TextInput
            style={[styles.input, loginError ? styles.inputError : null]}
            value={email}
            onChangeText={(text) => {
              setEmail(text);
              setLoginError(null);
            }}
            placeholder={t('auth.emailPlaceholder')}
            placeholderTextColor={colors.placeholder}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            returnKeyType="next"
          />

          <Text style={[styles.label, { marginTop: 16 }]}>{t('auth.password')}</Text>
          <TextInput
            style={[styles.input, loginError ? styles.inputError : null]}
            value={password}
            onChangeText={(text) => {
              setPassword(text);
              setLoginError(null);
            }}
            placeholder={t('auth.passwordPlaceholder')}
            placeholderTextColor={colors.placeholder}
            secureTextEntry
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={handleLogin}
          />

          {loginError && <Text style={styles.error}>{loginError}</Text>}

          <TouchableOpacity
            style={[styles.button, isLoggingIn ? styles.buttonDisabled : null]}
            onPress={handleLogin}
            disabled={isLoggingIn}
            activeOpacity={0.8}
          >
            {isLoggingIn ? <ActivityIndicator color={colors.primaryText} /> : <Text style={styles.buttonText}>{t('auth.signIn')}</Text>}
          </TouchableOpacity>

          <TouchableOpacity style={styles.backLink} onPress={() => router.back()}>
            <Text style={styles.backLinkText}>{t('auth.changeBusinessCode')}</Text>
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
    tenantBadge: {
      marginTop: 8,
      backgroundColor: c.badge,
      paddingHorizontal: 12,
      paddingVertical: 4,
      borderRadius: 12
    },
    tenantText: {
      fontSize: 14,
      color: c.primary,
      fontWeight: '500',
      fontFamily: 'DMSans_500Medium'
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
      marginTop: 12
    },
    button: {
      backgroundColor: c.primary,
      borderRadius: 18,
      paddingVertical: 18,
      alignItems: 'center',
      marginTop: 24
    },
    buttonDisabled: {
      opacity: 0.7
    },
    buttonText: {
      color: c.primaryText,
      fontSize: 14,
      fontWeight: '600',
      fontFamily: 'DMSans_600SemiBold'
    },
    backLink: {
      marginTop: 16,
      alignItems: 'center'
    },
    backLinkText: {
      color: c.textSecondary,
      fontSize: 14,
      fontFamily: 'DMSans_500Medium'
    }
  });
