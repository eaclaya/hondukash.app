import apiClient from './client'

/** A cash register shift as `GET /api/v1/register` describes it (checkout contract D §4.5). */
export interface RegisterSession {
  id: string
  session_number: string | null
  store_id: string
  status: string
  drawer: RegisterDrawer | null
  cashier_id: string | null
  cashier_name?: string | null
  opened_at: string | null
  opening_amount: number
  closed_at: string | null
  /** Blind count: the expected amount and variance come back only once counted. */
  closing_amount: number | null
  expected_amount: number | null
  variance: number | null
}

export interface RegisterDrawer {
  id: string
  identifier: string | null
  name: string
  /** The account a cash payment into this register posts to. */
  deposit_account_id: string | null
}

export interface RegisterStatus {
  /** Cash management is on for the tenant. */
  enabled: boolean
  /** The user is an authorized operator of an active register in this store. */
  on_duty: boolean
  require_open_register: boolean
  own_session: RegisterSession | null
  /** Every open register in the store, anyone's. */
  store_sessions: RegisterSession[]
  /** Registers the user may open; only when they have none open. */
  openable_drawers: RegisterDrawer[]
}

export async function getRegisterStatus(storeId: string): Promise<RegisterStatus> {
  const response = await apiClient.get<RegisterStatus>('/api/v1/register', { params: { store_id: storeId } })
  return response.data
}

export async function openRegister(input: {
  storeId: string
  drawerId: string
  openingAmount: number
  clientUuid: string
  notes?: string | null
}): Promise<RegisterSession> {
  const response = await apiClient.post<{ session: RegisterSession }>('/api/v1/register/open', {
    store_id: input.storeId,
    drawer_id: input.drawerId,
    opening_amount: input.openingAmount,
    client_uuid: input.clientUuid,
    notes: input.notes ?? null,
  })
  return response.data.session
}

export async function closeRegister(input: {
  sessionId: string
  countedAmount: number
  notes?: string | null
}): Promise<RegisterSession> {
  const response = await apiClient.post<{ session: RegisterSession }>(`/api/v1/register/${input.sessionId}/close`, {
    counted_amount: input.countedAmount,
    notes: input.notes ?? null,
  })
  return response.data.session
}

/** A cash sale still owed, for the till to collect (contract D §7.1). */
export interface PendingCollection {
  id: string
  invoice_number: string | null
  client_name: string | null
  total: number
  balance: number
  issue_date: string | null
  created_at: string | null
}

export async function getPendingCollections(storeId: string, search?: string): Promise<PendingCollection[]> {
  const response = await apiClient.get<{ data?: PendingCollection[] } | PendingCollection[]>('/api/v1/sync/pending-collections', {
    params: { store_id: storeId, search: search || undefined },
  })
  const body = response.data as any
  return Array.isArray(body) ? body : (body?.data ?? body?.invoices ?? [])
}

export interface CollectPaymentInput {
  storeId: string
  invoiceId: string
  clientUuid: string
  amount: number
  method: string
  accountId: string
  cashTendered?: number
  cashSessionId?: string | null
  referenceNumber?: string | null
  occurredAt: string
}

export interface CollectPaymentResult {
  payment: { id: string; amount: number; method: string; change_given: number | null }
  invoice: { id: string; invoice_number: string | null; balance: number; status: string }
  cash_session_id: string | null
  replayed: boolean
}

export async function collectInvoicePayment(input: CollectPaymentInput): Promise<CollectPaymentResult> {
  const response = await apiClient.post<CollectPaymentResult>('/api/v1/sync/invoice-payments', {
    store_id: input.storeId,
    invoice_id: input.invoiceId,
    client_uuid: input.clientUuid,
    amount: input.amount,
    method: input.method,
    account_id: input.accountId,
    cash_tendered: input.method === 'cash' ? input.cashTendered ?? input.amount : 0,
    cash_session_id: input.cashSessionId ?? null,
    reference_number: input.referenceNumber ?? null,
    occurred_at: input.occurredAt,
  })
  return response.data
}
