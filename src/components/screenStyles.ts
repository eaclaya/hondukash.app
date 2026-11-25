import { StyleSheet } from 'react-native'
import type { Colors } from '@/theme'

/** The card-and-row layout of the settings screens, shared by the register and collection screens. */
export const createScreenStyles = (c: Colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: c.bgSecondary },
    content: { paddingHorizontal: 20, paddingBottom: 40 },
    sectionTitle: {
      fontSize: 11, fontWeight: '400', fontFamily: 'DMSans_400Regular', color: c.textMuted,
      textTransform: 'uppercase', letterSpacing: 0.88, marginBottom: 6, marginTop: 24,
    },
    card: { backgroundColor: c.card, borderRadius: 18, paddingHorizontal: 16, borderWidth: 1, borderColor: c.border },
    row: {
      flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14,
      borderBottomWidth: 1, borderBottomColor: c.borderLight,
    },
    lastRow: { borderBottomWidth: 0 },
    rowLabel: { fontSize: 14, fontWeight: '400', fontFamily: 'DMSans_400Regular', color: c.textSecondary },
    rowValue: {
      fontSize: 14, fontWeight: '500', fontFamily: 'DMSans_500Medium', color: c.text, flex: 1, textAlign: 'right', marginLeft: 16,
    },
    hint: { fontSize: 13, fontFamily: 'DMSans_400Regular', fontWeight: '400', color: c.textMuted, marginTop: 8 },
    error: { fontSize: 13, fontFamily: 'DMSans_400Regular', fontWeight: '400', color: c.danger, marginTop: 8 },
    input: {
      backgroundColor: c.bgSecondary, borderRadius: 14, borderWidth: 1, borderColor: c.border, paddingHorizontal: 16,
      paddingVertical: 12, fontSize: 15, fontFamily: 'DMSans_400Regular', fontWeight: '400', color: c.text, marginVertical: 10,
    },
    button: { backgroundColor: c.primary, borderRadius: 18, paddingVertical: 15, alignItems: 'center', marginTop: 16 },
    buttonDisabled: { opacity: 0.5 },
    buttonText: { color: c.primaryText, fontSize: 15, fontWeight: '600', fontFamily: 'DMSans_600SemiBold' },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 12 },
    chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
    chipActive: { backgroundColor: c.primary, borderColor: c.primary },
    chipText: { fontSize: 14, fontFamily: 'DMSans_500Medium', fontWeight: '500', color: c.text },
    chipTextActive: { color: c.primaryText },
  })
