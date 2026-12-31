import type { Locale } from '../lib/types'
import { en } from './en'
import { es, type Messages } from './es'
import { eu } from './eu'
import { zh } from './zh'

export type Key = keyof Messages
export const MESSAGES: Record<Locale, Messages> = { es, en, eu, zh }
export const LOCALE_NAMES: Record<Locale, string> = { es: 'Español', en: 'English', eu: 'Euskara', zh: '中文' }

export function detectLocale(): Locale {
  for (const lang of navigator.languages) {
    const code = lang.slice(0, 2).toLowerCase()
    if (Object.hasOwn(MESSAGES, code)) return code as Locale
  }
  return 'en'
}

export type Translate = (key: Key, ...args: (string | number)[]) => string
export const translator = (locale: Locale): Translate => (key, ...args) =>
  MESSAGES[locale][key].replace(/\{(\d)\}/g, (_, i) => String(args[Number(i)] ?? ''))
