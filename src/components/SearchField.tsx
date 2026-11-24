import { useMemo } from 'react'
import { View, TextInput, TouchableOpacity, StyleSheet, type TextInputProps } from 'react-native'
import { useTheme, type Colors } from '@/theme'
import { useTranslation } from '@/i18n'
import { ScanIcon, FilterIcon, SearchIcon } from '@/components/ActionIcons'

interface SearchFieldProps extends Pick<TextInputProps, 'autoFocus' | 'onSubmitEditing'> {
  value: string
  onChangeText: (value: string) => void
  placeholder: string
  /** Shows a barcode-scan button inside the field. */
  onScanPress?: () => void
  /** Shows a filter button next to the field. */
  onFilterPress?: () => void
  /** Highlights the filter button when non-default filters are applied. */
  filterActive?: boolean
}

/**
 * Compact search input used at the top of browse and selection screens.
 * Keeps the existing input styling (bgSecondary fill, 16 radius, hairline border)
 * at a 44pt height so headers stay short.
 */
export default function SearchField({
  value,
  onChangeText,
  placeholder,
  onScanPress,
  onFilterPress,
  filterActive,
  autoFocus,
  onSubmitEditing,
}: SearchFieldProps) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const styles = useMemo(() => createStyles(colors), [colors])

  return (
    <View style={styles.row}>
      <View style={styles.inputWrap}>
        <SearchIcon color={colors.placeholder} />
        <TextInput
          style={styles.input}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder}
          value={value}
          onChangeText={onChangeText}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          autoFocus={autoFocus}
          onSubmitEditing={onSubmitEditing}
          returnKeyType="search"
          accessibilityLabel={placeholder}
        />
        {onScanPress && (
          <TouchableOpacity
            onPress={onScanPress}
            style={styles.inlineButton}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={t('common.scanBarcode')}
          >
            <ScanIcon color={colors.textSecondary} />
          </TouchableOpacity>
        )}
      </View>
      {onFilterPress && (
        <TouchableOpacity
          onPress={onFilterPress}
          style={[styles.filterButton, filterActive && styles.filterButtonActive]}
          accessibilityRole="button"
          accessibilityLabel={t('common.filter')}
          accessibilityState={{ selected: !!filterActive }}
        >
          <FilterIcon color={filterActive ? colors.primaryText : colors.text} />
        </TouchableOpacity>
      )}
    </View>
  )
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    inputWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      height: 44,
      backgroundColor: c.bgSecondary,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.border,
      paddingLeft: 14,
      paddingRight: 10,
      gap: 8,
    },
    input: {
      flex: 1,
      height: '100%',
      fontSize: 15,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.text,
    },
    inlineButton: {
      paddingHorizontal: 4,
      paddingVertical: 4,
    },
    filterButton: {
      width: 44,
      height: 44,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.bgSecondary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    filterButtonActive: {
      backgroundColor: c.primary,
      borderColor: c.primary,
    },
  })
