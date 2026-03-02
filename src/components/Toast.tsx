import { useEffect, useRef, useMemo } from 'react'
import { Animated, StyleSheet, Text } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { create } from 'zustand'
import { useTheme } from '@/theme'
import type { Colors } from '@/theme'

type ToastType = 'success' | 'info' | 'warning'

interface ToastState {
  message: string
  type: ToastType
  visible: boolean
  show: (message: string, type?: ToastType) => void
  hide: () => void
}

const useToastStore = create<ToastState>((set) => ({
  message: '',
  type: 'info',
  visible: false,
  show: (message, type = 'info') => set({ message, type, visible: true }),
  hide: () => set({ visible: false }),
}))

export function showToast(message: string, type: ToastType = 'info') {
  useToastStore.getState().show(message, type)
}

const AUTO_DISMISS_MS = 4000

export default function Toast() {
  const { message, type, visible, hide } = useToastStore()
  const insets = useSafeAreaInsets()
  const opacity = useRef(new Animated.Value(0)).current
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const { colors } = useTheme()
  const s = useMemo(() => createStyles(colors), [colors])

  const toastColors = useMemo(
    () => ({
      success: { bg: colors.statusActive, text: colors.primaryText },
      info: { bg: colors.primary, text: colors.primaryText },
      warning: { bg: colors.textMuted, text: colors.bg },
    }),
    [colors]
  )

  useEffect(() => {
    if (visible) {
      Animated.timing(opacity, {
        toValue: 1,
        duration: 250,
        useNativeDriver: true,
      }).start()

      timer.current = setTimeout(() => {
        Animated.timing(opacity, {
          toValue: 0,
          duration: 250,
          useNativeDriver: true,
        }).start(() => hide())
      }, AUTO_DISMISS_MS)
    }

    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [visible, message])

  if (!visible) return null

  const activeColors = toastColors[type]

  return (
    <Animated.View
      style={[
        s.container,
        { backgroundColor: activeColors.bg, bottom: insets.bottom + 16, opacity },
      ]}
      pointerEvents="none"
    >
      <Text style={[s.text, { color: activeColors.text }]}>{message}</Text>
    </Animated.View>
  )
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    container: {
      position: 'absolute',
      left: 16,
      right: 16,
      borderRadius: 12,
      paddingHorizontal: 20,
      paddingVertical: 14,
      zIndex: 9999,
      elevation: 10,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.15,
      shadowRadius: 6,
    },
    text: {
      fontSize: 14,
      fontWeight: '500',
      textAlign: 'center',
      lineHeight: 20,
    },
  })
