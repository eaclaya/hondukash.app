import { create } from 'zustand'
import * as SecureStore from '@/lib/storage'
import type { UserProfile, StoreInfo, TenantInfo } from '@/shared/types'

const AUTH_STATE_KEY = 'auth_state'

interface AuthState {
  isAuthenticated: boolean
  isLoading: boolean
  user: UserProfile | null
  store: StoreInfo | null
  stores: Array<{ id: string; name: string; code: string }>
  tenant: TenantInfo | null
  tenantCode: string | null

  // Actions
  setAuth: (data: {
    user: UserProfile
    store: StoreInfo
    stores: Array<{ id: string; name: string; code: string }>
    tenant: TenantInfo
  }) => void
  setTenantCode: (code: string) => void
  setStore: (store: StoreInfo) => void
  /** Permissions as `GET /config` resolves them for the current store. */
  setPermissions: (permissions: string[]) => void
  clearAuth: () => void
  expireSession: () => void
  loadPersistedAuth: () => Promise<void>
  persistAuth: () => Promise<void>
}

export const useAuthStore = create<AuthState>((set, get) => ({
  isAuthenticated: false,
  isLoading: true,
  user: null,
  store: null,
  stores: [],
  tenant: null,
  tenantCode: null,

  setAuth: (data) => {
    set({
      isAuthenticated: true,
      isLoading: false,
      user: data.user,
      store: data.store,
      stores: data.stores,
      tenant: data.tenant,
    })
    // Persist after state update
    get().persistAuth()
  },

  setTenantCode: (code) => {
    set({ tenantCode: code })
  },

  setStore: (store) => {
    set({ store })
    get().persistAuth()
  },

  setPermissions: (permissions) => {
    const user = get().user
    if (!user) return
    const same = user.permissions.length === permissions.length && user.permissions.every((p) => permissions.includes(p))
    if (same) return
    set({ user: { ...user, permissions } })
    get().persistAuth()
  },

  clearAuth: () => {
    set({
      isAuthenticated: false,
      isLoading: false,
      user: null,
      store: null,
      stores: [],
      tenant: null,
      tenantCode: null,
    })
    SecureStore.deleteItemAsync(AUTH_STATE_KEY).catch(() => {})
  },

  /**
   * Sign out because the server rejected the token, keeping the tenant code and
   * leaving the local database alone so queued sales survive the re-login.
   */
  expireSession: () => {
    if (!get().isAuthenticated) return
    set({
      isAuthenticated: false,
      isLoading: false,
      user: null,
      store: null,
      stores: [],
      tenant: null,
    })
    SecureStore.deleteItemAsync(AUTH_STATE_KEY).catch(() => {})
  },

  loadPersistedAuth: async () => {
    try {
      const stored = await SecureStore.getItemAsync(AUTH_STATE_KEY)
      if (stored) {
        const parsed = JSON.parse(stored)
        set({
          isAuthenticated: true,
          isLoading: false,
          user: parsed.user,
          store: parsed.store,
          stores: parsed.stores,
          tenant: parsed.tenant,
          tenantCode: parsed.tenantCode,
        })
      } else {
        set({ isLoading: false })
      }
    } catch {
      set({ isLoading: false })
    }
  },

  persistAuth: async () => {
    const { user, store, stores, tenant, tenantCode } = get()
    try {
      await SecureStore.setItemAsync(
        AUTH_STATE_KEY,
        JSON.stringify({ user, store, stores, tenant, tenantCode })
      )
    } catch {
      // Secure store may fail silently
    }
  },
}))
