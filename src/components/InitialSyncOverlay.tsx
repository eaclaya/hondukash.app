import { View, Text, Image, StyleSheet, ActivityIndicator } from 'react-native'
import { useSyncStore } from '@/stores/sync'
import { useTranslation } from '@/i18n'
import { useTheme } from '@/theme'

const APP_LOGO = require('@/../assets/icon.png')

/**
 * Full-screen loading view shown during the initial bootstrap sync.
 * Displays a progress bar so the user knows data is loading.
 */
export default function InitialSyncOverlay() {
  const totalRecords = useSyncStore((s) => s.totalRecords)
  const pulledRecords = useSyncStore((s) => s.pulledRecords)
  const { t } = useTranslation()
  const { colors } = useTheme()

  const hasProgress = totalRecords != null && totalRecords > 0
  const percent = hasProgress ? Math.min(Math.round((pulledRecords / totalRecords) * 100), 99) : 0

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      <Image source={APP_LOGO} style={styles.logo} />
      <ActivityIndicator size="small" color={colors.primary} style={styles.spinner} />
      <Text style={[styles.title, { color: colors.text }]}>
        {t('sync.initialSync')}
      </Text>
      <Text style={[styles.subtitle, { color: colors.textMuted }]}>
        {t('sync.initialSyncHint')}
      </Text>
      {hasProgress && (
        <View style={styles.progressContainer}>
          <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
            <View style={[styles.progressFill, { backgroundColor: colors.primary, width: `${percent}%` }]} />
          </View>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  logo: {
    width: 80,
    height: 80,
    borderRadius: 20,
    marginBottom: 32,
  },
  spinner: {
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontFamily: 'DMSans_600SemiBold',
    fontWeight: '600',
    letterSpacing: -0.3,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    fontFamily: 'DMSans_400Regular',
    fontWeight: '400',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  progressContainer: {
    width: '100%',
    alignItems: 'center',
  },
  progressTrack: {
    width: '100%',
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
})
