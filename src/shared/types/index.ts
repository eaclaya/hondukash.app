// ── Auth types ──────────────────────────────────────────────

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
  address?: string | null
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

export interface QRLoginData {
  domain: string
  token: string
}

// ── AppConfig types ────────────────────────────────────────

export interface AppConfigAccounting {
  default_tax_rate_id: string | null
  multi_currency: boolean
  default_currency: string
}

export interface AppConfigFeatures {
  quotes_enabled: boolean
  price_lists_enabled: boolean
  discounts_enabled: boolean
  multi_store: boolean
}

export interface AppConfigInvoices {
  allow_credit: boolean
  default_payment_type: 'cash' | 'credit'
  require_client: boolean
  auto_print: boolean
}

export interface AppConfigClients {
  allow_create: boolean
  allow_edit: boolean
  require_tax_id: boolean
}

export interface AppConfigSalesman {
  enabled: boolean
  commission_tracking: boolean
  salesmen: SalesmanConfig[]
}

export interface AppConfigUser {
  active_store_id: string
  default_store_id: string
}

export interface AppConfig {
  accounting: AppConfigAccounting
  features: AppConfigFeatures
  invoices: AppConfigInvoices
  clients: AppConfigClients
  salesman: AppConfigSalesman
  user: AppConfigUser
}

// ── Discount types ─────────────────────────────────────────

export interface DiscountSettings {
  discount_type: 'percentage' | 'fixed'
  default_discount: number
  applies_to: 'all' | 'no_price_list' | 'none'
}

export interface SalesmanConfig {
  id: string
  name: string
  commission_rate: number
}

// ── Sync types ─────────────────────────────────────────────

export interface SyncChanges {
  [tableName: string]: {
    created: any[]
    updated: any[]
    deleted: string[]
  }
}

export interface PaginatedResponse<T = any> {
  data: T[]
  next_cursor: string | null
}

export interface PushEntityResult {
  success: Array<{ local_id: string; server_id: string; [key: string]: any }>
  errors: Array<{ local_id: string; error: string }>
  id_mappings: Record<string, string>
}

export interface PushResponse {
  clients?: PushEntityResult
  invoices?: PushEntityResult
  quotes?: PushEntityResult
}

// ── Domain data types ──────────────────────────────────────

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
  is_local: boolean
  salesman_id: string | null
  price_list_id: string | null
}

export interface InvoiceData {
  id: string
  server_id: string | null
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
  balance: number
  notes: string | null
  tags_json: string | null
  meta_json: string | null
  salesman_id: string | null
  is_local: boolean
}

export interface InvoiceItemData {
  id: string
  invoice_id: string
  product_id: string
  sku: string | null
  description: string | null
  quantity: number
  unit_price: number
  base_unit_price: number
  cost_price: number
  discount_amount: number
  tax_amount: number
  total: number
  tax_rate_id: string | null
  tax_rate_value: number
  tax_rate_type: 'percentage' | 'fixed'
  manual_discount_type: 'percentage' | 'fixed' | null
  manual_discount_value: number
  applied_rules_json: string | null
}

export interface QuoteData {
  id: string
  server_id: string | null
  quote_number: string | null
  client_id: string
  store_id: string
  status: 'draft' | 'sent' | 'accepted' | 'rejected' | 'expired' | 'cancelled'
  issue_date: string
  expiry_date: string | null
  subtotal: number
  tax_amount: number
  total: number
  notes: string | null
  tags_json: string | null
  meta_json: string | null
  is_local: boolean
}

export interface QuoteItemData {
  id: string
  quote_id: string
  product_id: string
  sku: string | null
  description: string | null
  quantity: number
  unit_price: number
  discount_amount: number
  tax_amount: number
  total: number
  applied_rules_json: string | null
}

export interface PriceListData {
  id: string
  server_id: string
  name: string
  description: string | null
  discount_type: 'percentage' | 'fixed'
  default_discount: number
  is_default: boolean
  is_active: boolean
  sort_order: number
}

export interface PriceListProductData {
  id: string
  price_list_id: string
  product_id: string
  store_id: string
  price: number
}

export type SyncStatus = 'idle' | 'pulling' | 'pushing' | 'error' | 'success'
