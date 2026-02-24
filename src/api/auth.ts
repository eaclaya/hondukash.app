import apiClient from './client'
import type { LoginResponse, UserProfile, StoreInfo, TenantInfo } from '@/shared/types'

interface ProfileResponse {
  user: UserProfile
  stores: Array<{ id: string; name: string; code: string; address?: Record<string, string> | null }>
  tenant: TenantInfo
}

/**
 * Authenticate with email and password against the tenant domain.
 */
export async function login(
  email: string,
  password: string,
  deviceName: string
): Promise<LoginResponse> {
  const response = await apiClient.post<LoginResponse>('/api/mobile/auth/login', {
    email,
    password,
    device_name: deviceName,
  })
  return response.data
}

/**
 * Logout and revoke the current token.
 */
export async function logout(): Promise<void> {
  await apiClient.post('/api/mobile/auth/logout')
}

/**
 * Refresh the current token (extend expiry).
 */
export async function refreshToken(): Promise<string> {
  const response = await apiClient.post<{ token: string }>('/api/mobile/auth/refresh')
  return response.data.token
}

/**
 * Get the current user's profile.
 */
export async function getProfile(): Promise<ProfileResponse> {
  const response = await apiClient.get<ProfileResponse>('/api/mobile/user/profile')
  return response.data
}
