import apiClient from './client'
import type { AppConfig } from '@/shared/types'

/**
 * Fetch app configuration for the current authenticated user. With a store, permissions and price
 * lists are resolved for that store; without one the server uses the user's first store.
 */
export async function getConfig(storeId?: string | null): Promise<AppConfig> {
  const response = await apiClient.get<AppConfig>('/api/v1/config', {
    params: storeId ? { store_id: storeId } : undefined,
  })
  return response.data
}
