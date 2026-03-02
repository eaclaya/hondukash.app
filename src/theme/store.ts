import { create } from 'zustand'
import * as SecureStore from 'expo-secure-store'

const THEME_KEY = 'app_theme'

export type ThemeMode = 'system' | 'light' | 'dark'

interface ThemeState {
  themeMode: ThemeMode
  setThemeMode: (mode: ThemeMode) => void
  loadPersistedTheme: () => Promise<void>
}

export const useThemeStore = create<ThemeState>((set) => ({
  themeMode: 'system',

  setThemeMode: (mode) => {
    set({ themeMode: mode })
    SecureStore.setItemAsync(THEME_KEY, mode).catch(() => {})
  },

  loadPersistedTheme: async () => {
    try {
      const stored = await SecureStore.getItemAsync(THEME_KEY)
      if (stored === 'system' || stored === 'light' || stored === 'dark') {
        set({ themeMode: stored })
      }
    } catch {
      // Default to 'system'
    }
  },
}))
