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
  /** The login payload sends the store's address as an object. */
  address?: Record<string, unknown> | string | null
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
  base_currency: string
  currency_symbol: string
  tax_rate: number
  tax_inclusive_pricing: boolean
  /** Stored costs include recoverable purchase tax (checkout contract E §3.2). */
  recoverable_purchase_tax?: boolean
  /** The tenant's zone and business date when the config was served. */
  timezone?: string
  today?: string
  invoice_pattern: string
  quote_pattern: string
}

export interface AppConfigFeatures {
  /** Cash management module on for the tenant (registers, cash sessions). */
  cash_management?: boolean
}

export interface AppConfigInvoices {
  discount_enabled: boolean
  discount_type: 'percentage' | 'fixed'
  predefined_discount_rates: number[]
  discount_applies_to: 'listing_price' | 'base_price'
  discount_approval_threshold: number | null
  discount_display_mode?: string
  require_open_register?: boolean
  credit?: AppConfigCredit
  types?: AppConfigInvoiceType[]
}

/** `CreditSettings::forFrontend()`: the terms a credit sale may use. */
export interface AppConfigCredit {
  terms: number[]
  default: number | null
  maxTerm: number | null
  exactDueDate: boolean
  requiresAuthorization: boolean
}

export interface AppConfigInvoiceType {
  id: string
  code: string
  name: string
  prefix: string | null
  is_system: boolean
  uses_sequences: boolean
  affects_stock: boolean
  stock_at_creation: boolean
  account_at_creation: boolean
  defaults: { price_list_id: string | null; payment_type: 'cash' | 'credit' | null; due_in_days: number | null }
}

// ── Pricing types ─────────────────────────────────────────

export interface PricingCondition {
  field: string
  operator: string
  value: any
}

export type PricingConditionGroup = {
  all?: (PricingCondition | PricingConditionGroup)[]
  any?: (PricingCondition | PricingConditionGroup)[]
} | PricingCondition

export interface PricingRuleConfig {
  id: string
  name: string
  rule_type: 'discount_percent' | 'discount_fixed' | 'special_price'
  value: number
  conditions: PricingConditionGroup | null
  priority: number
  is_stackable: boolean
  valid_from: string | null
  valid_to: string | null
}

export interface AppConfigPricing {
  invoice_layer_enabled: boolean
  line_item_layer_enabled: boolean
  price_lists: Array<{
    id: string
    name: string
    is_default: boolean
    sort_order: number
  }>
  pricing_rules: PricingRuleConfig[]
}

export interface AppConfigClients {
  salesman_assignment_enabled: boolean
  salesman_restrict_invoicing: boolean
  client_location_enabled: boolean
}

export interface AppConfigSalesman {
  enabled: boolean
  type?: 'user'
  salesmen: Array<{ id: string; name: string; type?: 'user' }>
  /** The user, when their role sells; null otherwise or when the feature is off. */
  default_for_current_user?: { id: string; name: string; type?: 'user' } | null
  current_user_is_salesman: boolean
  can_change_salesman: boolean
  restrict_clients_by_salesman: boolean
}

export interface AppConfigUser {
  id: string
  name: string
  role: string
  permissions: string[]
}

export interface PaymentMethod {
  value: string
  label: string
  /** The accounts this method may post to (cash → cash accounts, transfer/check/card → bank). */
  account_ids?: string[]
}

export interface PaymentAccount {
  id: string
  code: string
  name: string
  label: string
  is_cash_account: boolean
  is_bank_account: boolean
  is_register_default?: boolean
}

export interface AppConfigPayments {
  methods: PaymentMethod[]
  accounts: PaymentAccount[]
  cash_method?: string
}

export interface AppConfig {
  accounting: AppConfigAccounting
  features: AppConfigFeatures
  invoices: AppConfigInvoices
  clients: AppConfigClients
  salesman: AppConfigSalesman
  user: AppConfigUser
  payments?: AppConfigPayments
  pricing?: AppConfigPricing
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

/**
 * Why a pushed document was refused. `invalid` and `rejected` will not pass on a retry: the seller
 * has to change the sale. `register_required` and `server` will (checkout contract E §3.4).
 */
export type PushErrorCode = 'invalid' | 'rejected' | 'register_required' | 'server'

export interface PushEntityResult {
  ok: boolean
  id_mappings: Record<string, string | { server_id: string; [key: string]: any }>
  errors?: Array<{
    local_id: string
    index: number
    /** Absent on client pushes and on older servers. */
    code?: PushErrorCode
    retryable?: boolean
    action?: string
    errors: Record<string, any>
  }>
  /** Cash placed off the seller's register (`late_for_register`, `foreign_register`, …). */
  warnings?: Array<{ local_id: string; index: number; code: string; message: string }>
  /** Client pushes only: a client created pending approval cannot be sold to yet. */
  approval_statuses?: Record<string, string>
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
  images?: Array<{ id: number; url: string; thumb: string }>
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
  price_list_id: string | null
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
  price_list_id: string | null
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
  store_id: string | null
  price: number
}

export interface CategoryData {
  id: string
  server_id: string
  name: string
  parent_id: string | null
  categorizable_type: string | null
}

export interface TaxRateData {
  id: string
  server_id: string
  name: string
  tax_rate: number
  calculation_type: string
  is_default: boolean
}

export type SyncStatus = 'idle' | 'pulling' | 'pushing' | 'error' | 'success'
