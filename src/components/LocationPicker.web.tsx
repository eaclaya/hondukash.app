import { useMemo } from 'react'
import { View, Text, StyleSheet } from 'react-native'
import { useTranslation } from '@/i18n'
import { useTheme } from '@/theme'
import type { Colors } from '@/theme'

interface LocationPickerProps {
  value: { lat: number; lng: number } | null
  onChange?: (coords: { lat: number; lng: number }) => void
  readOnly?: boolean
}

export default function LocationPicker({ value }: LocationPickerProps) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const styles = useMemo(() => createStyles(colors), [colors])

  if (!value) {
    return <Text style={styles.unavailable}>{t('clients.locationDesktopUnavailable')}</Text>
  }

  return (
    <View style={styles.container}>
      <Text style={styles.coords}>
        {value.lat.toFixed(6)}, {value.lng.toFixed(6)}
      </Text>
    </View>
  )
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    container: {
      backgroundColor: c.bgSecondary,
      borderRadius: 10,
      padding: 16,
      borderWidth: 1,
      borderColor: c.border,
    },
    coords: {
      fontSize: 14,
      fontFamily: 'DMSans_400Regular',
      color: c.text,
      textAlign: 'center',
    },
    unavailable: {
      fontSize: 14,
      fontFamily: 'DMSans_400Regular',
      color: c.textMuted,
      fontStyle: 'italic',
      paddingVertical: 4,
    },
  })
