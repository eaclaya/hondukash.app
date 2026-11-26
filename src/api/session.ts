import * as SecureStore from '@/lib/storage'
import { useAuthStore } from '@/stores/auth'
import { useConfigStore } from '@/stores/config'
import type { AppConfig } from '@/shared/types'
import { getConfig } from './config'
import { refreshToken } from './auth'
import { setAuthToken } from './client'

const TOKEN_REFRESHED_AT_KEY = 'token_refreshed_at'
/** Tokens last 30 days; renewing weekly keeps a device that syncs now and then signed in. */
const TOKEN_REFRESH_AFTER_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Read `GET /config` for the current store and take its permissions as the user's: the login
 * payload carries the first store's permissions only, and a role can change between logins.
 */
export async function refreshAppConfig(): Promise<AppConfig> {
  const storeId = useAuthStore.getState().store?.id ?? null
  const cfg = await getConfig(storeId)
  useConfigStore.getState().setConfig(cfg)
  if (Array.isArray(cfg.user?.permissions)) {
    useAuthStore.getState().setPermissions(cfg.user.permissions)
  }
  return cfg
}

/** Mark a token as just issued (login). */
export async function markTokenIssued(): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_REFRESHED_AT_KEY, String(Date.now())).catch(() => {})
}

/**
 * Renew the token once it is a week old. The server deletes the old token when it issues the new
 * one, so the new one is stored before anything else runs.
 */
export async function refreshTokenIfDue(now: number = Date.now()): Promise<void> {
  const last = Number(await SecureStore.getItemAsync(TOKEN_REFRESHED_AT_KEY).catch(() => null))
  if (!last) {
    // A session from before this was tracked: start the clock instead of renewing blind.
    await markTokenIssued()
    return
  }
  if (now - last < TOKEN_REFRESH_AFTER_MS) return
  const token = await refreshToken()
  await setAuthToken(token)
  await markTokenIssued()
}
