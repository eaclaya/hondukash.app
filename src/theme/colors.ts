export interface Colors {
  bg: string
  bgSecondary: string
  card: string
  text: string
  textSecondary: string
  textMuted: string
  placeholder: string
  border: string
  borderLight: string
  primary: string
  primaryText: string
  danger: string
  dangerBg: string
  statusActive: string
  statusInactive: string
  badge: string
  badgeText: string
  overlay: string
}

export const lightColors: Colors = {
  bg: '#ffffff',
  bgSecondary: '#f5f5f5',
  card: '#ffffff',
  text: '#000000',
  textSecondary: '#555555',
  textMuted: '#888888',
  placeholder: '#999999',
  border: '#d4d4d4',
  borderLight: '#ebebeb',
  primary: '#000000',
  primaryText: '#ffffff',
  danger: '#000000',
  dangerBg: '#f0f0f0',
  statusActive: '#000000',
  statusInactive: '#aaaaaa',
  badge: '#f0f0f0',
  badgeText: '#000000',
  overlay: 'rgba(0,0,0,0.5)',
}

export const darkColors: Colors = {
  bg: '#000000',
  bgSecondary: '#0a0a0a',
  card: '#111111',
  text: '#ffffff',
  textSecondary: '#aaaaaa',
  textMuted: '#666666',
  placeholder: '#555555',
  border: '#2a2a2a',
  borderLight: '#1a1a1a',
  primary: '#ffffff',
  primaryText: '#000000',
  danger: '#ffffff',
  dangerBg: '#1a1a1a',
  statusActive: '#ffffff',
  statusInactive: '#555555',
  badge: '#1a1a1a',
  badgeText: '#ffffff',
  overlay: 'rgba(0,0,0,0.7)',
}
