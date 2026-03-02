import { create } from 'zustand'
import * as SecureStore from 'expo-secure-store'
import type { AppConfig } from '@/shared/types'

const CONFIG_KEY = 'app_config'

interface ConfigState {
  config: AppConfig | null
  isLoading: boolean

  setConfig: (config: AppConfig) => void
  loadPersistedConfig: () => Promise<void>
  clearConfig: () => void
}

export const useConfigStore = create<ConfigState>((set) => ({
  config: null,
  isLoading: true,

  setConfig: (config) => {
    set({ config, isLoading: false })
    SecureStore.setItemAsync(CONFIG_KEY, JSON.stringify(config)).catch(() => {})
  },

  loadPersistedConfig: async () => {
    try {
      const stored = await SecureStore.getItemAsync(CONFIG_KEY)
      if (stored) {
        set({ config: JSON.parse(stored), isLoading: false })
      } else {
        set({ isLoading: false })
      }
    } catch {
      set({ isLoading: false })
    }
  },

  clearConfig: () => {
    set({ config: null, isLoading: false })
    SecureStore.deleteItemAsync(CONFIG_KEY).catch(() => {})
  },
}))
