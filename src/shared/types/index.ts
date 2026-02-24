export interface UserProfile {
  id: string
  name: string
  email: string
  role: string
  permissions: string[]
}

export interface StoreInfo {
  id: string
  name: string
  code: string
  address?: Record<string, string> | null
}

export interface TenantInfo {
  id: string
  domain: string
}

export interface LoginResponse {
  token: string
  user: UserProfile
  store: StoreInfo
  stores: Array<{ id: string; name: string; code: string }>
  tenant: TenantInfo
}

export interface SyncChanges {
  [tableName: string]: {
    created: any[]
    updated: any[]
    deleted: string[]
  }
}

export interface PullResponse {
  changes: SyncChanges
  timestamp: number
}

export interface PushPayload {
  changes: SyncChanges
  store_id: string
  last_pulled_at: number
}

export interface PushResponse {
  ok: boolean
  id_mappings: Record<string, Record<string, any>>
}

export interface ProductData {
  id: string
  server_id: string
  sku: string | null
  name: string
  description: string | null
  barcode: string | null
  is_service: boolean
  base_price: number
  base_cost: number
  category_id: string | null
  tax_rate_id: string | null
  is_active: boolean
}

export interface ProductStoreData {
  id: string
  product_id: string
  store_id: string
  quantity: number
  reserved_quantity: number
  price: number | null
  cost: number | null
  location: string | null
}

export interface ClientData {
  id: string
  server_id: string | null
  name: string
  type: 'individual' | 'company' | 'contact'
  tax_id: string | null
  email: string | null
  phone: string | null
  address: Record<string, string> | null
  balance: number
  is_active: boolean
}

export interface InvoiceData {
  id: string
  server_id: string | null
  local_draft_number: string
  invoice_number: string | null
  client_id: string
  store_id: string
  status: 'draft' | 'sent' | 'partial' | 'paid' | 'overdue' | 'cancelled'
  payment_type: 'cash' | 'credit'
  issue_date: string
  due_date: string | null
  subtotal: number
  tax_amount: number
  discount_amount: number
  total: number
  notes: string | null
  is_synced: boolean
  sync_error: string | null
}

export interface InvoiceItemData {
  id: string
  invoice_id: string
  product_server_id: string
  quantity: number
  unit_price: number
  discount_amount: number
  tax_amount: number
  total: number
}

export type SyncStatus = 'idle' | 'pulling' | 'pushing' | 'error' | 'success'
