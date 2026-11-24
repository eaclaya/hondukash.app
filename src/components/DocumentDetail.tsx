import { useMemo, type ReactNode } from 'react'
import { View, Text, TouchableOpacity, Image, StyleSheet, ActivityIndicator } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme, type Colors } from '@/theme'
import { useTranslation } from '@/i18n'
import { formatCurrency } from '@/shared/utils'
import BottomSheet from '@/components/BottomSheet'

const PLACEHOLDER_IMAGE = require('@/../assets/img/placeholder.png')

/** Height the sticky action bar takes above the safe area; scroll content pads by this. */
export const STICKY_BAR_HEIGHT = 84

function useDetailStyles() {
  const { colors } = useTheme()
  return { colors, styles: useMemo(() => createStyles(colors), [colors]) }
}

export function Badge({ label, bg, color }: { label: string; bg: string; color: string }) {
  const { styles } = useDetailStyles()
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color }]} numberOfLines={1}>{label}</Text>
    </View>
  )
}

/** Top summary: badges, the big total and one line of context (client · date). */
export function DocumentSummary({
  badges,
  total,
  title,
  subtitle,
  children,
}: {
  badges: ReactNode
  total: number
  title?: string
  subtitle?: string
  children?: ReactNode
}) {
  const { styles } = useDetailStyles()
  return (
    <View style={styles.summary}>
      <View style={styles.badgeRow}>{badges}</View>
      <Text style={styles.summaryTotal} numberOfLines={1} adjustsFontSizeToFit>
        {formatCurrency(total)}
      </Text>
      {!!title && <Text style={styles.summaryTitle} numberOfLines={1}>{title}</Text>}
      {!!subtitle && <Text style={styles.summarySubtitle} numberOfLines={1}>{subtitle}</Text>}
      {children}
    </View>
  )
}

export function Section({ title, children }: { title?: string; children: ReactNode }) {
  const { styles } = useDetailStyles()
  return (
    <View style={styles.section}>
      {!!title && <Text style={styles.sectionTitle}>{title}</Text>}
      <View style={styles.card}>{children}</View>
    </View>
  )
}

export function InfoRow({ label, value, last, valueStyle }: { label: string; value: string; last?: boolean; valueStyle?: object }) {
  const { styles } = useDetailStyles()
  return (
    <View style={[styles.infoRow, last && styles.lastRow]}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={[styles.infoValue, valueStyle]} numberOfLines={2}>{value}</Text>
    </View>
  )
}

export interface DetailItem {
  id: string
  name: string
  thumbUrl?: string | null
  quantity: number
  unitPrice: number
  discountAmount: number
  total: number
}

export function ItemsSection({ items }: { items: DetailItem[] }) {
  const { t } = useTranslation()
  const { styles } = useDetailStyles()
  return (
    <Section title={t('invoices.items', { count: items.length })}>
      {items.length === 0 ? (
        <Text style={styles.noDataText}>{t('invoices.noItems')}</Text>
      ) : (
        items.map((item, index) => (
          <View key={item.id} style={[styles.itemRow, index === items.length - 1 && styles.lastRow]}>
            <Image source={item.thumbUrl ? { uri: item.thumbUrl } : PLACEHOLDER_IMAGE} style={styles.itemImage} />
            <View style={styles.itemInfo}>
              <Text style={styles.itemName} numberOfLines={2}>{item.name}</Text>
              <Text style={styles.itemDetails} numberOfLines={1}>
                {item.quantity} x {formatCurrency(item.unitPrice)}
                {item.discountAmount > 0 ? ` (-${formatCurrency(item.discountAmount)})` : ''}
              </Text>
            </View>
            <Text style={styles.itemTotal}>{formatCurrency(item.total)}</Text>
          </View>
        ))
      )}
    </Section>
  )
}

export function TotalsSection({ subtotal, discount, tax, total }: { subtotal: number; discount?: number; tax: number; total: number }) {
  const { t } = useTranslation()
  const { styles, colors } = useDetailStyles()
  return (
    <Section title={t('invoices.totals')}>
      <InfoRow label={t('invoices.subtotal')} value={formatCurrency(subtotal)} />
      {!!discount && discount > 0 && (
        <InfoRow label={t('invoices.discount')} value={`-${formatCurrency(discount)}`} valueStyle={{ color: colors.danger }} />
      )}
      <InfoRow label={t('invoices.tax')} value={formatCurrency(tax)} />
      <View style={[styles.infoRow, styles.lastRow, styles.totalRow]}>
        <Text style={styles.totalLabel}>{t('invoices.total')}</Text>
        <Text style={styles.totalValue}>{formatCurrency(total)}</Text>
      </View>
    </Section>
  )
}

export function NotesSection({ notes }: { notes: string }) {
  const { t } = useTranslation()
  const { styles } = useDetailStyles()
  return (
    <Section title={t('invoices.notes')}>
      <Text style={styles.notesText}>{notes}</Text>
    </Section>
  )
}

export interface DocumentAction {
  key: string
  label: string
  onPress: () => void
  destructive?: boolean
}

/**
 * Bottom bar pinned above the safe area with the one action that fits the
 * document's state, plus a "more" button for the rest.
 */
export function StickyActionBar({
  primary,
  moreLabel,
  onMore,
  busy,
}: {
  primary?: DocumentAction
  moreLabel?: string
  onMore?: () => void
  busy?: boolean
}) {
  const insets = useSafeAreaInsets()
  const { styles, colors } = useDetailStyles()
  if (!primary && !onMore) return null
  return (
    <View style={[styles.stickyBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      {primary && (
        <TouchableOpacity
          style={[styles.primaryButton, primary.destructive && styles.destructiveButton]}
          onPress={primary.onPress}
          disabled={busy}
          activeOpacity={0.8}
          accessibilityRole="button"
        >
          {busy ? (
            <ActivityIndicator color={colors.primaryText} />
          ) : (
            <Text style={[styles.primaryButtonText, primary.destructive && styles.destructiveButtonText]} numberOfLines={1}>
              {primary.label}
            </Text>
          )}
        </TouchableOpacity>
      )}
      {onMore && (
        <TouchableOpacity
          style={[styles.moreButton, !primary && styles.moreButtonWide]}
          onPress={onMore}
          accessibilityRole="button"
          accessibilityLabel={moreLabel}
        >
          {primary ? (
            <Text style={styles.moreDots}>•••</Text>
          ) : (
            <Text style={styles.moreText}>{moreLabel}</Text>
          )}
        </TouchableOpacity>
      )}
    </View>
  )
}

/** Sheet listing the secondary document actions. */
export function ActionsSheet({
  visible,
  onClose,
  title,
  actions,
}: {
  visible: boolean
  onClose: () => void
  title: string
  actions: DocumentAction[]
}) {
  const { styles } = useDetailStyles()
  return (
    <BottomSheet visible={visible} onClose={onClose} title={title}>
      <View style={styles.sheetList}>
        {actions.map((action, index) => (
          <TouchableOpacity
            key={action.key}
            style={[styles.sheetRow, index === actions.length - 1 && styles.lastRow]}
            onPress={() => { onClose(); setTimeout(action.onPress, 250) }}
            accessibilityRole="button"
          >
            <Text style={[styles.sheetRowText, action.destructive && styles.sheetRowDestructive]}>{action.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </BottomSheet>
  )
}

const createStyles = (c: Colors) =>
  StyleSheet.create({
    badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 20 },
    badgeText: { fontSize: 12, fontFamily: 'DMSans_600SemiBold', fontWeight: '600', letterSpacing: 0.66 },
    summary: {
      backgroundColor: c.card,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: c.border,
      padding: 16,
      marginBottom: 16,
      gap: 4,
    },
    summaryTotal: {
      marginTop: 8,
      fontSize: 28,
      fontFamily: 'DMSans_700Bold',
      fontWeight: '700',
      color: c.text,
      letterSpacing: -1.12,
    },
    summaryTitle: { fontSize: 15, fontFamily: 'DMSans_600SemiBold', fontWeight: '600', color: c.text },
    summarySubtitle: { fontSize: 13, fontFamily: 'DMSans_400Regular', fontWeight: '400', color: c.textSecondary },
    section: { marginBottom: 16 },
    sectionTitle: {
      fontSize: 11,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.88,
      marginBottom: 8,
    },
    card: {
      backgroundColor: c.card,
      borderRadius: 20,
      paddingHorizontal: 16,
      paddingVertical: 4,
      borderWidth: 1,
      borderColor: c.border,
    },
    infoRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: c.borderLight,
    },
    lastRow: { borderBottomWidth: 0 },
    infoLabel: { fontSize: 14, fontFamily: 'DMSans_400Regular', fontWeight: '400', color: c.textSecondary },
    infoValue: {
      fontSize: 14,
      fontFamily: 'DMSans_500Medium',
      fontWeight: '500',
      color: c.text,
      flex: 1,
      textAlign: 'right',
      marginLeft: 16,
    },
    itemRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: c.borderLight,
    },
    itemImage: { width: 36, height: 36, borderRadius: 6, backgroundColor: c.bgSecondary, marginRight: 12 },
    itemInfo: { flex: 1, marginRight: 12 },
    itemName: { fontSize: 14, fontFamily: 'DMSans_600SemiBold', fontWeight: '600', color: c.text, marginBottom: 2 },
    itemDetails: { fontSize: 13, fontFamily: 'DMSans_400Regular', fontWeight: '400', color: c.textMuted },
    itemTotal: { fontSize: 14, fontFamily: 'DMSans_600SemiBold', fontWeight: '600', color: c.text },
    totalRow: { paddingTop: 12, marginTop: 2, borderTopWidth: 2, borderTopColor: c.border },
    totalLabel: { fontSize: 16, fontFamily: 'DMSans_700Bold', fontWeight: '700', color: c.text },
    totalValue: { fontSize: 20, fontFamily: 'DMSans_700Bold', fontWeight: '700', color: c.primary, letterSpacing: -0.8 },
    notesText: {
      fontSize: 14,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.text,
      lineHeight: 22,
      paddingVertical: 10,
    },
    noDataText: {
      fontSize: 14,
      fontFamily: 'DMSans_400Regular',
      fontWeight: '400',
      color: c.textMuted,
      fontStyle: 'italic',
      paddingVertical: 12,
    },
    stickyBar: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      flexDirection: 'row',
      gap: 10,
      paddingHorizontal: 16,
      paddingTop: 12,
      backgroundColor: c.bg,
      borderTopWidth: 1,
      borderTopColor: c.border,
    },
    primaryButton: {
      flex: 1,
      height: 56,
      backgroundColor: c.primary,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 16,
    },
    primaryButtonText: { color: c.primaryText, fontSize: 16, fontFamily: 'DMSans_600SemiBold', fontWeight: '600' },
    destructiveButton: { backgroundColor: c.danger },
    destructiveButtonText: { color: '#fff' },
    moreButton: {
      width: 56,
      height: 56,
      borderRadius: 18,
      backgroundColor: c.card,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    moreButtonWide: { flex: 1, width: undefined },
    moreDots: { color: c.text, fontSize: 14, letterSpacing: 1, fontFamily: 'DMSans_700Bold', fontWeight: '700' },
    moreText: { color: c.text, fontSize: 16, fontFamily: 'DMSans_600SemiBold', fontWeight: '600' },
    sheetList: {
      backgroundColor: c.bgSecondary,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: c.border,
      marginBottom: 12,
    },
    sheetRow: {
      paddingHorizontal: 16,
      paddingVertical: 16,
      borderBottomWidth: 1,
      borderBottomColor: c.borderLight,
    },
    sheetRowText: { fontSize: 15, fontFamily: 'DMSans_500Medium', fontWeight: '500', color: c.text },
    sheetRowDestructive: { color: c.danger },
  })
