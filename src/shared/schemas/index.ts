import { z } from 'zod'

export const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
})

export const clientSchema = z.object({
  name: z.string().min(1, 'Name is required').max(255),
  type: z.enum(['individual', 'company', 'contact']).default('individual'),
  tax_id: z.string().max(50).optional().nullable(),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  address: z.object({
    street: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
  }).optional().nullable(),
})

export const invoiceItemSchema = z.object({
  product_id: z.string().min(1),
  sku: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  quantity: z.number().positive('Quantity must be positive'),
  unit_price: z.number().min(0),
  base_unit_price: z.number().min(0).default(0),
  cost_price: z.number().min(0).default(0),
  discount_amount: z.number().min(0).default(0),
  tax_amount: z.number().min(0).default(0),
  total: z.number().min(0),
  tax_rate_id: z.string().nullable().optional(),
  tax_rate_value: z.number().min(0).default(0),
  tax_rate_type: z.enum(['percentage', 'fixed']).default('percentage'),
  manual_discount_type: z.enum(['percentage', 'fixed']).nullable().optional(),
  manual_discount_value: z.number().min(0).default(0),
  applied_rules_json: z.string().nullable().optional(),
})

export const invoiceSchema = z.object({
  client_id: z.string().min(1, 'Client is required'),
  payment_type: z.enum(['cash', 'credit']).default('cash'),
  due_date: z.string().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  salesman_id: z.string().optional().nullable(),
  items: z.array(invoiceItemSchema).min(1, 'At least one item is required'),
})

export const quoteItemSchema = z.object({
  product_id: z.string().min(1),
  sku: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  quantity: z.number().positive('Quantity must be positive'),
  unit_price: z.number().min(0),
  discount_amount: z.number().min(0).default(0),
  tax_amount: z.number().min(0).default(0),
  total: z.number().min(0),
  applied_rules_json: z.string().nullable().optional(),
})

export const quoteSchema = z.object({
  client_id: z.string().min(1, 'Client is required'),
  expiry_date: z.string().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  items: z.array(quoteItemSchema).min(1, 'At least one item is required'),
})

const QR_LOGIN_PATH = /^\/qr\/login\/([a-zA-Z0-9_-]+)$/

/**
 * Parse a QR login URL like https://barberos.hondukash.com/qr/login/TOKEN
 * Returns { domain, token } or null if invalid.
 */
export function parseQRLoginUrl(raw: string): { domain: string; token: string } | null {
  try {
    const url = new URL(raw)
    const match = url.pathname.match(QR_LOGIN_PATH)
    if (!match) return null
    return { domain: url.host, token: match[1] }
  } catch {
    return null
  }
}

export type LoginInput = z.infer<typeof loginSchema>
export type ClientInput = z.infer<typeof clientSchema>
export type InvoiceInput = z.infer<typeof invoiceSchema>
export type InvoiceItemInput = z.infer<typeof invoiceItemSchema>
export type QuoteInput = z.infer<typeof quoteSchema>
export type QuoteItemInput = z.infer<typeof quoteItemSchema>
