import { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Alert, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { Stack } from 'expo-router'
import { useTranslation } from '@/i18n'
import { useTheme } from '@/theme'
import { useAuthStore } from '@/stores/auth'
import { useRegisterStore } from '@/stores/register'
import { openRegister, closeRegister } from '@/api/register'
import { formatCurrency, formatDate } from '@/shared/utils'
import { hasPermission } from '@/shared/utils/permissions'
import { createScreenStyles } from '@/components/screenStyles'
import { showToast } from '@/components/Toast'
import { apiError } from '@/api/errors'
import { newUuid } from '@/shared/utils/uuid'

/**
 * The user's cash register for this store (checkout contract D §4.5): open one of the drawers they
 * may open, or close their own with a blind count. On-duty cashiers cannot sell until it is open.
 */
export default function RegisterScreen() {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const s = useMemo(() => createScreenStyles(colors), [colors])
  const storeId = useAuthStore((st) => st.store?.id ?? '')
  const user = useAuthStore((st) => st.user)
  const { status, isLoading, refresh, setStatus } = useRegisterStore()
  const [drawerId, setDrawerId] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  // Kept across retries of the same open so the server opens the register once.
  const [openKey, setOpenKey] = useState(newUuid)

  const canOpen = hasPermission(user, 'cash_management:open_session')
  const canClose = hasPermission(user, 'cash_management:close_session')
  const own = status?.own_session ?? null

  useEffect(() => {
    refresh()
  }, [refresh])

  useEffect(() => {
    if (!drawerId && status?.openable_drawers?.length === 1) setDrawerId(status.openable_drawers[0].id)
  }, [status, drawerId])

  const handleOpen = async () => {
    const opening = parseFloat(amount)
    if (!drawerId || isNaN(opening) || opening < 0) {
      Alert.alert(t('common.validation'), t('register.openInvalid'))
      return
    }
    setBusy(true)
    try {
      await openRegister({ storeId, drawerId, openingAmount: opening, clientUuid: openKey })
      setAmount('')
      setOpenKey(newUuid())
      await refresh()
      showToast(t('register.opened'), 'success')
    } catch (e) {
      Alert.alert(t('common.error'), apiError(e))
    } finally {
      setBusy(false)
    }
  }

  const handleClose = () => {
    const counted = parseFloat(amount)
    if (!own || isNaN(counted) || counted < 0) {
      Alert.alert(t('common.validation'), t('register.countInvalid'))
      return
    }
    Alert.alert(t('register.closeTitle'), t('register.closeConfirm', { amount: formatCurrency(counted) }), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('register.close'),
        style: 'destructive',
        onPress: async () => {
          setBusy(true)
          try {
            const closed = await closeRegister({ sessionId: own.id, countedAmount: counted })
            setAmount('')
            const refreshed = await refresh()
            if (refreshed) setStatus(refreshed)
            const variance = closed.variance ?? 0
            Alert.alert(
              t('register.closed'),
              t('register.closedSummary', {
                expected: formatCurrency(closed.expected_amount ?? 0),
                counted: formatCurrency(closed.closing_amount ?? counted),
                variance: formatCurrency(variance),
              })
            )
          } catch (e) {
            Alert.alert(t('common.error'), apiError(e))
          } finally {
            setBusy(false)
          }
        },
      },
    ])
  }

  return (
    <ScrollView style={s.container} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: t('register.title') }} />

      {isLoading && !status && <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />}

      {status && !status.enabled && <Text style={s.hint}>{t('register.disabled')}</Text>}

      {status?.enabled && own && (
        <>
          <Text style={s.sectionTitle}>{t('register.yourRegister')}</Text>
          <View style={s.card}>
            <View style={s.row}>
              <Text style={s.rowLabel}>{t('register.drawer')}</Text>
              <Text style={s.rowValue}>{own.drawer?.name ?? '—'}</Text>
            </View>
            <View style={s.row}>
              <Text style={s.rowLabel}>{t('register.session')}</Text>
              <Text style={s.rowValue}>{own.session_number ?? '—'}</Text>
            </View>
            <View style={s.row}>
              <Text style={s.rowLabel}>{t('register.openedAt')}</Text>
              <Text style={s.rowValue}>{own.opened_at ? formatDate(own.opened_at) : '—'}</Text>
            </View>
            <View style={[s.row, s.lastRow]}>
              <Text style={s.rowLabel}>{t('register.openingAmount')}</Text>
              <Text style={s.rowValue}>{formatCurrency(own.opening_amount)}</Text>
            </View>
          </View>

          {canClose ? (
            <>
              <Text style={s.sectionTitle}>{t('register.closeTitle')}</Text>
              <View style={s.card}>
                <Text style={s.hint}>{t('register.blindCountHint')}</Text>
                <TextInput
                  style={s.input}
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="numeric"
                  placeholder={t('register.countedAmount')}
                  placeholderTextColor={colors.placeholder}
                />
              </View>
              <TouchableOpacity style={[s.button, busy && s.buttonDisabled]} onPress={handleClose} disabled={busy}>
                {busy ? <ActivityIndicator color={colors.primaryText} /> : <Text style={s.buttonText}>{t('register.close')}</Text>}
              </TouchableOpacity>
            </>
          ) : (
            <Text style={s.hint}>{t('register.noClosePermission')}</Text>
          )}
        </>
      )}

      {status?.enabled && !own && (
        <>
          {status.on_duty && <Text style={s.error}>{t('register.mustOpen')}</Text>}
          {status.openable_drawers.length > 0 && canOpen ? (
            <>
              <Text style={s.sectionTitle}>{t('register.openTitle')}</Text>
              <View style={s.card}>
                <View style={s.chipRow}>
                  {status.openable_drawers.map((d) => (
                    <TouchableOpacity key={d.id} style={[s.chip, drawerId === d.id && s.chipActive]} onPress={() => setDrawerId(d.id)}>
                      <Text style={[s.chipText, drawerId === d.id && s.chipTextActive]}>{d.name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  style={s.input}
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="numeric"
                  placeholder={t('register.openingAmount')}
                  placeholderTextColor={colors.placeholder}
                />
              </View>
              <TouchableOpacity style={[s.button, (busy || !drawerId) && s.buttonDisabled]} onPress={handleOpen} disabled={busy || !drawerId}>
                {busy ? <ActivityIndicator color={colors.primaryText} /> : <Text style={s.buttonText}>{t('register.open')}</Text>}
              </TouchableOpacity>
            </>
          ) : (
            <Text style={s.hint}>{canOpen ? t('register.noDrawers') : t('register.noOpenPermission')}</Text>
          )}

          {status.store_sessions.length > 0 && (
            <>
              <Text style={s.sectionTitle}>{t('register.openInStore')}</Text>
              <View style={s.card}>
                {status.store_sessions.map((session, i) => (
                  <View key={session.id} style={[s.row, i === status.store_sessions.length - 1 && s.lastRow]}>
                    <Text style={s.rowLabel}>{session.drawer?.name ?? session.session_number}</Text>
                    <Text style={s.rowValue}>{session.cashier_name ?? ''}</Text>
                  </View>
                ))}
              </View>
            </>
          )}
        </>
      )}
    </ScrollView>
  )
}
