const SENSITIVE_KEYS = new Set(['auth_token', 'tenant_domain', 'auth_state'])

function isElectron(): boolean {
  return typeof window !== 'undefined' && !!(window as any).electronAPI
}

export async function getItemAsync(key: string): Promise<string | null> {
  if (SENSITIVE_KEYS.has(key) && isElectron()) {
    return (window as any).electronAPI.getSecureItem(key)
  }
  return localStorage.getItem(key)
}

export async function setItemAsync(key: string, value: string): Promise<void> {
  if (SENSITIVE_KEYS.has(key) && isElectron()) {
    return (window as any).electronAPI.setSecureItem(key, value)
  }
  localStorage.setItem(key, value)
}

export async function deleteItemAsync(key: string): Promise<void> {
  if (SENSITIVE_KEYS.has(key) && isElectron()) {
    return (window as any).electronAPI.deleteSecureItem(key)
  }
  localStorage.removeItem(key)
}
