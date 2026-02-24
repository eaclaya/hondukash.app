import type es from './translations/es'

type Translations = typeof es

type Join<K, P> = K extends string | number
  ? P extends string | number
    ? `${K}${"" extends P ? "" : "."}${P}`
    : never
  : never

type Paths<T> = T extends object
  ? {
      [K in keyof T]-?: T[K] extends string
        ? `${K & string}`
        : Join<K & string, Paths<T[K]>>
    }[keyof T]
  : never

export type TranslationKey = Paths<Translations>
