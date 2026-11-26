import { useState } from 'react';
import { useAuthStore } from '@/stores/auth';
import { useConfigStore } from '@/stores/config';
import { login as apiLogin, logout as apiLogout, qrLogin as apiQrLogin } from '@/api/auth';
import { markTokenIssued, refreshAppConfig } from '@/api/session';
import { setTenantDomain, setAuthToken, clearCredentials } from '@/api/client';
import * as SecureStore from '@/lib/storage';
import { useSyncStore } from '@/stores/sync';
import { database } from '@/db';
import { useTranslation } from '@/i18n';
import { Platform } from 'react-native';
import type { QRLoginData } from '@/shared/types';

const LAST_ACCOUNT_KEY = 'last_account';

/**
 * Where a business code logs in. A development build can point codes at local tenants with
 * `EXPO_PUBLIC_DEV_TENANT_ORIGIN=http://{code}.hondukash.test`; without it, and always in a
 * release build, a code is `<code>.hondukash.com`.
 */
function tenantDomain(code: string): string {
  const template = __DEV__ ? process.env.EXPO_PUBLIC_DEV_TENANT_ORIGIN : undefined;
  return template ? template.replace('{code}', code) : `${code}.hondukash.com`;
}

export function useAuth() {
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const auth = useAuthStore();
  const syncStore = useSyncStore();
  const configStore = useConfigStore();
  const { t } = useTranslation();

  /**
   * A session that expired keeps its local data for the same person to sync on
   * re-login; a different account on this device starts from an empty database.
   */
  const claimLocalDataFor = async (tenantCode: string, userId: string) => {
    const account = `${tenantCode}:${userId}`;
    const previous = await SecureStore.getItemAsync(LAST_ACCOUNT_KEY);

    if (previous && previous !== account) {
      await database.write(() => database.unsafeResetDatabase());
      syncStore.reset();
    }

    await SecureStore.setItemAsync(LAST_ACCOUNT_KEY, account);
  };

  const fetchConfigAfterLogin = async () => {
    try {
      await markTokenIssued();
      await refreshAppConfig();
    } catch {
      // Config fetch failure is non-fatal at login time
    }
  };

  const loginWithQR = async (qrData: QRLoginData) => {
    setIsLoggingIn(true);
    setLoginError(null);

    try {
      // Set tenant domain so the API client targets the right server
      await setTenantDomain(qrData.domain);

      // Exchange QR token for full auth session
      const deviceName = `${Platform.OS}-${Platform.Version}`;
      const response = await apiQrLogin(qrData.token, deviceName);

      // Store auth token
      await setAuthToken(response.token);

      await claimLocalDataFor(qrData.domain.split('.')[0], response.user.id);

      // Update auth state
      auth.setTenantCode(qrData.domain.split('.')[0]);
      auth.setAuth({
        user: response.user,
        store: response.store,
        stores: response.stores,
        tenant: response.tenant
      });

      // Fetch config after login
      await fetchConfigAfterLogin();

      return true;
    } catch (error: any) {
      const serverMsg = error.response?.data?.message;
      const status = error.response?.status;
      const detail = __DEV__ && status ? ` (${status}: ${serverMsg || error.message})` : '';
      setLoginError((serverMsg || t('qrScan.scanFailed')) + detail);
      return false;
    } finally {
      setIsLoggingIn(false);
    }
  };

  const login = async (email: string, password: string) => {
    if (!auth.tenantCode) {
      setLoginError(t('auth.businessCodeMissing'));
      return false;
    }

    setIsLoggingIn(true);
    setLoginError(null);

    try {
      // Set tenant domain for API calls
      const domain = tenantDomain(auth.tenantCode);
      await setTenantDomain(domain);

      const deviceName = `${Platform.OS}-${Platform.Version}`;
      const response = await apiLogin(email, password, deviceName);

      // Store auth token
      await setAuthToken(response.token);

      await claimLocalDataFor(auth.tenantCode, response.user.id);

      // Update auth state
      auth.setAuth({
        user: response.user,
        store: response.store,
        stores: response.stores,
        tenant: response.tenant
      });

      // Fetch config after login
      await fetchConfigAfterLogin();

      return true;
    } catch (error: any) {
      if (__DEV__) console.warn('[auth:login]', error.response?.status, error.response?.data);
      const message =
        error.response?.data?.message ||
        error.response?.data?.errors?.email?.[0] ||
        (error.code === 'ERR_NETWORK' ? t('auth.networkError') : null) ||
        (error.message ? `${t('auth.loginFailed')} (${error.message})` : t('auth.loginFailed'));
      setLoginError(message);
      return false;
    } finally {
      setIsLoggingIn(false);
    }
  };

  const logout = async () => {
    try {
      await apiLogout();
    } catch {
      // Ignore network errors on logout
    } finally {
      await database.write(() => database.unsafeResetDatabase());
      await SecureStore.deleteItemAsync(LAST_ACCOUNT_KEY);
      await clearCredentials();
      auth.clearAuth();
      configStore.clearConfig();
      syncStore.reset();
    }
  };

  return {
    login,
    loginWithQR,
    logout,
    isLoggingIn,
    loginError,
    setLoginError
  };
}
