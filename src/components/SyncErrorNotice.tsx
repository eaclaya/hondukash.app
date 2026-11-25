import { useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from '@/i18n'
import { useTheme, type Colors } from '@/theme'
import { errorMessages, parseSyncError } from '@/sync/syncState'

/**
 * Why the server refused a document, in words: whether it will go on its own (retried each
 * sync) or needs the seller, then the server's own messages.
 */
export default function SyncErrorNotice({ json }: { json: string | null }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const s = useMemo(() => createStyles(colors), [colors])
  const error = parseSyncError(json)
  if (!error) return null

  const headline = error.retryable ? t('invoices.syncRetrying') : t('invoices.syncNeedsAction')
  const messages = errorMessages(error.errors)

  return (
    <View style={s.container}>
      <Text style={[s.text, s.headline]}>{headline}</Text>
      {messages.map((message, i) => (
        <Text key={i} style={s.text}>
          {message}
        </Text>
      ))}
    </View>
  )
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    container: {
      marginTop: 8,
      backgroundColor: c.dangerBg,
      borderRadius: 14,
      padding: 12,
    },
    text: {
      fontSize: 13,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.danger,
    },
    headline: {
      fontFamily: 'DMSans_600SemiBold',
      fontWeight: '600',
      marginBottom: 4,
    },
  })
