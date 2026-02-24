import { useCallback } from 'react'
import { useLocaleStore } from './store'
import es from './translations/es'
import en from './translations/en'
import type { TranslationKey } from './types'

const translations = { es, en } as const

function getNestedValue(obj: Record<string, unknown>, path: string): string {
  const value = path.split('.').reduce<unknown>((acc, key) => {
    if (acc && typeof acc === 'object') return (acc as Record<string, unknown>)[key]
    return undefined
  }, obj)
  return typeof value === 'string' ? value : path
}

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (_, key) => {
    const val = params[key]
    return val !== undefined ? String(val) : `{${key}}`
  })
}

export function useTranslation() {
  const locale = useLocaleStore((s) => s.locale)

  const t = useCallback(
    (key: TranslationKey | (string & {}), params?: Record<string, string | number>): string => {
      const value = getNestedValue(
        translations[locale] as unknown as Record<string, unknown>,
        key,
      )
      return interpolate(value, params)
    },
    [locale],
  )

  return { t, locale }
}
