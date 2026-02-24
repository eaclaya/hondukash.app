import apiClient from './client'
import type { PullResponse, PushResponse } from '@/shared/types'

/**
 * Bootstrap: Full data download for the user's store.
 */
export async function bootstrap(storeId: string): Promise<PullResponse> {
  const response = await apiClient.get<PullResponse>('/api/mobile/sync/bootstrap', {
    params: { store_id: storeId },
  })
  return response.data
}

/**
 * Pull: Get changes since last sync timestamp.
 */
export async function pull(
  storeId: string,
  lastPulledAt: number
): Promise<PullResponse> {
  const response = await apiClient.get<PullResponse>('/api/mobile/sync/pull', {
    params: {
      store_id: storeId,
      last_pulled_at: lastPulledAt,
    },
  })
  return response.data
}

/**
 * Push: Send local changes to server.
 */
export async function push(
  storeId: string,
  changes: Record<string, any>,
  lastPulledAt: number
): Promise<PushResponse> {
  const response = await apiClient.post<PushResponse>('/api/mobile/sync/push', {
    changes,
    store_id: storeId,
    last_pulled_at: lastPulledAt,
  })
  return response.data
}
