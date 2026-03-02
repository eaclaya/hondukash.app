import apiClient from './client'
import type { PushEntityResult } from '@/shared/types'

/**
 * Shape returned by each sync endpoint.
 * API returns WDB-compatible changes wrapped with pagination.
 */
export interface SyncEndpointResponse {
  changes: Record<string, { created: any[]; updated: any[]; deleted: string[] }>
  timestamp: number
  pagination: {
    has_more: boolean
    next_cursor: string | null
    count: number
  }
}

/**
 * Fetch a single page from a sync endpoint.
 * Auth token is injected by the axios interceptor.
 */
export async function fetchSyncPage(
  endpoint: string,
  storeId: string,
  since: number | null,
  cursor: string | null,
): Promise<SyncEndpointResponse> {
  const params: Record<string, any> = { store_id: storeId }
  if (since !== null) params.last_pulled_at = since
  if (cursor) params.cursor = cursor

  const response = await apiClient.get<SyncEndpointResponse>(
    `/api/v1/sync/${endpoint}`,
    { params }
  )

  return response.data
}

/**
 * Push created/updated clients to server.
 */
export async function pushClients(
  storeId: string,
  changes: { created: any[]; updated: any[]; deleted: string[] }
): Promise<PushEntityResult> {
  const response = await apiClient.post<PushEntityResult>(
    '/api/v1/sync/clients',
    { store_id: storeId, changes }
  )
  return response.data
}

/**
 * Push invoices with their items to server.
 */
export async function pushInvoices(
  storeId: string,
  changes: { created: any[]; updated: any[]; deleted: string[] },
  clientIdMappings: Record<string, string>
): Promise<PushEntityResult> {
  const response = await apiClient.post<PushEntityResult>(
    '/api/v1/sync/invoices',
    {
      store_id: storeId,
      changes,
      client_id_mappings: clientIdMappings,
    }
  )
  return response.data
}

/**
 * Push quotes with their items to server.
 */
export async function pushQuotes(
  storeId: string,
  changes: { created: any[]; updated: any[]; deleted: string[] },
  clientIdMappings: Record<string, string>
): Promise<PushEntityResult> {
  const response = await apiClient.post<PushEntityResult>(
    '/api/v1/sync/quotes',
    {
      store_id: storeId,
      changes,
      client_id_mappings: clientIdMappings,
    }
  )
  return response.data
}
