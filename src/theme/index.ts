import { useColorScheme } from 'react-native'
import { useThemeStore, type ThemeMode } from './store'
import { lightColors, darkColors, type Colors } from './colors'

export { useThemeStore, type ThemeMode } from './store'
export { type Colors } from './colors'

export function useTheme() {
  const systemScheme = useColorScheme()
  const { themeMode, setThemeMode } = useThemeStore()

  const isDark =
    themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark')

  const colors: Colors = isDark ? darkColors : lightColors

  return { colors, isDark, themeMode, setThemeMode }
}
