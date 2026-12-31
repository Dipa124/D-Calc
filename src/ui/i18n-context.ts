import { useMemo } from 'react'
import { translator } from '../i18n'
import { formatMoney } from '../lib/currency'
import { useStore } from '../lib/store'

export function useI18n() {
  const locale = useStore((s) => s.locale)
  const currency = useStore((s) => s.project.currency)
  return useMemo(() => ({
    locale,
    currency,
    t: translator(locale),
    money: (n: number, c = currency) => formatMoney(n, c, locale),
    number: (n: number, digits = 1) => n.toLocaleString(locale, { maximumFractionDigits: digits }),
    date: (ms: number) => new Date(ms).toLocaleDateString(locale, { dateStyle: 'medium' }),
  }), [locale, currency])
}
