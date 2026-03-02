import apiClient from './client'
import type { AppConfig } from '@/shared/types'

/**
 * Fetch app configuration for the current authenticated user.
 */
export async function getConfig(): Promise<AppConfig> {
  const response = await apiClient.get<AppConfig>('/api/v1/config')
  return response.data
}
