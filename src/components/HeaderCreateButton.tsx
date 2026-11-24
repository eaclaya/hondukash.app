import { TouchableOpacity, StyleSheet } from 'react-native'
import { useTheme } from '@/theme'
import { PlusIcon } from '@/components/ActionIcons'

/** Small round "create" button for stack headers — replaces list FABs so nothing overlaps content. */
export default function HeaderCreateButton({ onPress, accessibilityLabel }: { onPress: () => void; accessibilityLabel: string }) {
  const { colors } = useTheme()
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.button, { backgroundColor: colors.primary }]}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      <PlusIcon color={colors.primaryText} size={18} />
    </TouchableOpacity>
  )
}

const styles = StyleSheet.create({
  button: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
