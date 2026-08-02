import apiClient from './client'
import type { LoginResponse, UserProfile, StoreInfo, TenantInfo } from '@/shared/types'

interface ProfileResponse {
  user: UserProfile
  stores: Array<{ id: string; name: string; code: string; address?: string | null }>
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
  const response = await apiClient.post<LoginResponse>('/api/v1/auth/login', {
    email,
    password,
    device_name: deviceName,
    platform: 'mobile',
  })
  return response.data
}

/**
 * Logout and revoke the current token.
 */
export async function logout(): Promise<void> {
  await apiClient.post('/api/v1/auth/logout')
}

/**
 * Refresh the current token (extend expiry).
 */
export async function refreshToken(): Promise<string> {
  const response = await apiClient.post<{ token: string }>('/api/v1/auth/refresh')
  return response.data.token
}

/**
 * Exchange a QR login token for a full auth session.
 */
export async function qrLogin(
  token: string,
  deviceName: string
): Promise<LoginResponse> {
  const response = await apiClient.post<LoginResponse>('/api/v1/auth/qr-login', {
    token,
    device_name: deviceName,
    platform: 'mobile',
  })
  return response.data
}

/**
 * Get the current user's profile.
 */
export async function getProfile(): Promise<ProfileResponse> {
  const response = await apiClient.get<ProfileResponse>('/api/v1/user/profile')
  return response.data
}
