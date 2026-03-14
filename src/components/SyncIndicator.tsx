import { useEffect, useRef } from 'react'
import { Animated, Easing, StyleSheet } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { useSyncStore } from '@/stores/sync'
import { useTheme } from '@/theme'

export default function SyncIndicator() {
  const isSyncing = useSyncStore((s) => s.isSyncing)
  const { colors } = useTheme()
  const spin = useRef(new Animated.Value(0)).current

  useEffect(() => {
    if (isSyncing) {
      spin.setValue(0)
      Animated.loop(
        Animated.timing(spin, {
          toValue: 1,
          duration: 1000,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      ).start()
    } else {
      spin.stopAnimation()
    }
  }, [isSyncing, spin])

  if (!isSyncing) return null

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  })

  return (
    <Animated.View style={[styles.container, { transform: [{ rotate }] }]}>
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
        <Path
          d="M21 2v6h-6M3 22v-6h6"
          stroke={colors.textSecondary}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path
          d="M3 12a9 9 0 0115.36-6.36L21 8M21 12a9 9 0 01-15.36 6.36L3 16"
          stroke={colors.textSecondary}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  container: {
    marginRight: 16,
  },
})
