import { useCallback, useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, Alert, FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { Stack } from 'expo-router'
import { useTranslation } from '@/i18n'
import { useTheme } from '@/theme'
import { useAuthStore } from '@/stores/auth'
import { useConfigStore } from '@/stores/config'
import { useRegisterStore } from '@/stores/register'
import { collectInvoicePayment, getPendingCollections, type PendingCollection } from '@/api/register'
import { formatCurrency, formatDate } from '@/shared/utils'
import { accountForMethod, changeDue } from '@/shared/utils/payments'
import { cashAccountFor, registerDecision } from '@/shared/checkout/register'
import { cents } from '@/shared/pricing/money'
import { newUuid } from '@/shared/utils/uuid'
import BottomSheet from '@/components/BottomSheet'
import SearchField from '@/components/SearchField'
import { createScreenStyles } from '@/components/screenStyles'
import { showToast } from '@/components/Toast'
import { runSync } from '@/sync/engine'
import { apiError } from '@/api/errors'

/**
 * Cash sales still owed in this store, for the till to collect (checkout contract D §7.1): a floor
 * seller pushes the sale unpaid, the cashier takes the money into their register here. Online only.
 */
export default function CollectionsScreen() {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const s = useMemo(() => createScreenStyles(colors), [colors])
  const storeId = useAuthStore((st) => st.store?.id ?? '')
  const payments = useConfigStore((st) => st.config?.payments)
  const { status, refresh: refreshRegister } = useRegisterStore()
  const decision = registerDecision(status)
  const [search, setSearch] = useState('')
  const [rows, setRows] = useState<PendingCollection[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<PendingCollection | null>(null)
  const [method, setMethod] = useState<string | null>(null)
  const [accountId, setAccountId] = useState<string | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [tendered, setTendered] = useState('')
  const [collectKey, setCollectKey] = useState(newUuid)
  const [busy, setBusy] = useState(false)

  const methods = (payments?.methods ?? []).filter((m) => m.value !== 'store_credit' && (m.value !== 'cash' || decision.cashAllowed))

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setRows(await getPendingCollections(storeId, search.trim() || undefined))
    } catch (e) {
      setError(apiError(e))
    } finally {
      setLoading(false)
    }
  }, [storeId, search])

  useEffect(() => {
    refreshRegister()
  }, [refreshRegister])

  useEffect(() => {
    const timer = setTimeout(load, 300)
    return () => clearTimeout(timer)
  }, [load])

  const register = decision.cashRegisters.find((r) => r.id === sessionId) ?? null

  const chooseMethod = (value: string) => {
    setMethod(value)
    const session = value === 'cash' ? decision.cashRegisters.find((r) => r.id === (sessionId ?? decision.defaultSessionId)) : null
    setAccountId(value === 'cash' ? cashAccountFor(session, accountForMethod(payments, value, null)) : accountForMethod(payments, value, accountId))
  }

  const startCollect = (row: PendingCollection) => {
    setSelected(row)
    setAmount(String(row.balance))
    setTendered('')
    setSessionId(decision.defaultSessionId)
    setCollectKey(newUuid())
    if (methods[0]) chooseMethod(methods[0].value)
  }

  const submit = async () => {
    if (!selected || !method || !accountId) return
    const value = cents(parseFloat(amount))
    if (!(value > 0) || value > selected.balance + 0.001) {
      Alert.alert(t('common.validation'), t('collections.amountInvalid', { balance: formatCurrency(selected.balance) }))
      return
    }
    const cash = method === 'cash' ? cents(parseFloat(tendered) || value) : 0
    if (method === 'cash' && cash < value) {
      Alert.alert(t('common.validation'), t('createInvoice.cashShort', { total: formatCurrency(value) }))
      return
    }
    if (method === 'cash' && decision.cashRegisters.length > 1 && !sessionId) {
      Alert.alert(t('common.validation'), t('collections.pickRegister'))
      return
    }
    setBusy(true)
    try {
      const result = await collectInvoicePayment({
        storeId,
        invoiceId: selected.id,
        clientUuid: collectKey,
        amount: value,
        method,
        accountId,
        cashTendered: cash,
        cashSessionId: sessionId ?? decision.defaultSessionId,
        occurredAt: new Date().toISOString(),
      })
      setSelected(null)
      showToast(
        result.payment.change_given ? t('collections.collectedWithChange', { change: formatCurrency(result.payment.change_given) }) : t('collections.collected'),
        'success'
      )
      load()
      runSync().catch(() => {})
    } catch (e) {
      Alert.alert(t('common.error'), apiError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={s.container}>
      <Stack.Screen options={{ title: t('collections.title') }} />
      <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
        <SearchField value={search} onChangeText={setSearch} placeholder={t('collections.search')} />
        {error && <Text style={s.error}>{error}</Text>}
      </View>
      <FlatList
        data={rows}
        keyExtractor={(row) => row.id}
        contentContainerStyle={s.content}
        refreshing={loading}
        onRefresh={load}
        ListEmptyComponent={!loading ? <Text style={s.hint}>{t('collections.empty')}</Text> : null}
        renderItem={({ item, index }) => (
          <TouchableOpacity
            style={[s.card, { marginTop: index === 0 ? 12 : 8 }]}
            onPress={() => startCollect(item)}
            activeOpacity={0.7}
            accessibilityRole="button"
          >
            <View style={s.row}>
              <Text style={s.rowLabel}>{item.invoice_number ?? '—'}</Text>
              <Text style={s.rowValue}>{formatCurrency(item.balance)}</Text>
            </View>
            <View style={[s.row, s.lastRow]}>
              <Text style={s.rowLabel} numberOfLines={1}>{item.client_name ?? ''}</Text>
              <Text style={s.rowValue}>{item.issue_date ? formatDate(item.issue_date) : ''}</Text>
            </View>
          </TouchableOpacity>
        )}
      />

      <BottomSheet
        visible={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `${t('collections.collect')} · ${selected.invoice_number ?? ''}` : ''}
        footer={
          <TouchableOpacity style={[s.button, busy && s.buttonDisabled]} onPress={submit} disabled={busy}>
            {busy ? <ActivityIndicator color={colors.primaryText} /> : <Text style={s.buttonText}>{t('collections.collect')}</Text>}
          </TouchableOpacity>
        }
      >
        <View style={s.chipRow}>
          {methods.map((m) => (
            <TouchableOpacity key={m.value} style={[s.chip, method === m.value && s.chipActive]} onPress={() => chooseMethod(m.value)}>
              <Text style={[s.chipText, method === m.value && s.chipTextActive]}>{m.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {method === 'cash' && decision.cashRegisters.length > 1 && (
          <View style={s.chipRow}>
            {decision.cashRegisters.map((r) => (
              <TouchableOpacity
                key={r.id}
                style={[s.chip, sessionId === r.id && s.chipActive]}
                onPress={() => {
                  setSessionId(r.id)
                  setAccountId(cashAccountFor(r, accountId))
                }}
              >
                <Text style={[s.chipText, sessionId === r.id && s.chipTextActive]}>{r.drawer?.name ?? r.session_number}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <TextInput
          style={s.input}
          value={amount}
          onChangeText={setAmount}
          keyboardType="numeric"
          placeholder={t('collections.amount')}
          placeholderTextColor={colors.placeholder}
        />
        {method === 'cash' && (
          <>
            <TextInput
              style={s.input}
              value={tendered}
              onChangeText={setTendered}
              keyboardType="numeric"
              placeholder={t('createInvoice.cashTendered')}
              placeholderTextColor={colors.placeholder}
            />
            <Text style={s.hint}>
              {t('createInvoice.change')}: {formatCurrency(changeDue('cash', parseFloat(tendered) || 0, parseFloat(amount) || 0))}
            </Text>
          </>
        )}
        {register && <Text style={s.hint}>{register.drawer?.name}</Text>}
      </BottomSheet>
    </View>
  )
}
