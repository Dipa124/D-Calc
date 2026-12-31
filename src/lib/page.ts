import type { Locale } from './types'

/** The language this page was built in: its address decides it, so search engines always get what the address promises. */
export const PAGE = (typeof document === 'undefined' ? 'es' : document.documentElement.lang) as Locale
export const ROOT = PAGE === 'es' ? './' : '../'
/** The dev server only has the Spanish page: there the language changes in place. */
export const FIXED = import.meta.env.PROD
export const goTo = (locale: Locale, how: 'assign' | 'replace' = 'assign') =>
  location[how](ROOT + (locale === 'es' ? '' : `${locale}/`) + location.hash)
