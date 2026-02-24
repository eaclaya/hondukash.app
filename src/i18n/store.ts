import { create } from 'zustand'
import * as SecureStore from 'expo-secure-store'

const LOCALE_KEY = 'app_locale'

export type Locale = 'es' | 'en'

interface LocaleState {
  locale: Locale
  setLocale: (locale: Locale) => void
  loadPersistedLocale: () => Promise<void>
}

export const useLocaleStore = create<LocaleState>((set) => ({
  locale: 'es',

  setLocale: (locale) => {
    set({ locale })
    SecureStore.setItemAsync(LOCALE_KEY, locale).catch(() => {})
  },

  loadPersistedLocale: async () => {
    try {
      const stored = await SecureStore.getItemAsync(LOCALE_KEY)
      if (stored === 'en' || stored === 'es') {
        set({ locale: stored })
      }
    } catch {
      // Default to 'es'
    }
  },
}))
