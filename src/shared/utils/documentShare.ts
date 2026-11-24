import { Linking, Share } from 'react-native'
import { formatCurrency, formatDate } from './index'

export interface ShareableDocument {
  /** e.g. "Factura FAC-001" */
  title: string
  clientName?: string
  issueDate?: string | null
  dueDate?: string | null
  items: { name: string; quantity: number; total: number }[]
  total: number
  /** Pre-translated "Total" label */
  totalLabel: string
}

/** Plain-text summary of an invoice or quote, used for the native share sheet and WhatsApp. */
export function buildDocumentSummary(doc: ShareableDocument): string {
  const lines: string[] = [doc.title]
  if (doc.clientName) lines.push(doc.clientName)
  if (doc.issueDate) lines.push(formatDate(doc.issueDate))
  if (doc.dueDate) lines.push(formatDate(doc.dueDate))
  if (doc.items.length) {
    lines.push('')
    for (const item of doc.items) {
      lines.push(`${item.quantity} x ${item.name} — ${formatCurrency(item.total)}`)
    }
  }
  lines.push('', `${doc.totalLabel}: ${formatCurrency(doc.total)}`)
  return lines.join('\n')
}

export async function shareDocument(doc: ShareableDocument): Promise<void> {
  const message = buildDocumentSummary(doc)
  try {
    await Share.share({ message, title: doc.title })
  } catch (e) {
    if (__DEV__) console.warn('Share failed:', e)
  }
}

/**
 * Opens WhatsApp with the summary pre-filled. When a phone is known it opens that chat
 * directly (digits only; a local 8-digit Honduran number gets the 504 prefix).
 */
export async function sendDocumentByWhatsApp(doc: ShareableDocument, phone?: string | null): Promise<void> {
  const text = encodeURIComponent(buildDocumentSummary(doc))
  let digits = (phone || '').replace(/\D/g, '')
  if (digits.length === 8) digits = `504${digits}`
  const url = digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`
  try {
    await Linking.openURL(url)
  } catch (e) {
    if (__DEV__) console.warn('WhatsApp open failed:', e)
    await shareDocument(doc)
  }
}
