import type { CSSProperties } from 'react'
import { useI18n } from './i18n-context'

const DIGITS = '0123456789'

/** Every figure rolls to its new place, like a counter; screen readers only hear the final price. */
export function AnimatedMoney({ value }: { value: number }) {
  const { money } = useI18n()
  const final = money(value)
  const chars = [...final]
  return (
    <p className="amount" style={{ '--len': final.length } as CSSProperties}>
      <span aria-hidden="true">
        {chars.map((c, i) => {
          // Counted from the right, so cents stay cents when the price grows a figure.
          const key = chars.length - i
          return DIGITS.includes(c)
            ? <span key={key} className="digit" style={{ '--n': c } as CSSProperties}><i>{c}</i><b>{[...DIGITS].map((d) => <i key={d}>{d}</i>)}</b></span>
            : <span key={key}>{c}</span>
        })}
      </span>
      <span className="sr" aria-live="polite">{final}</span>
    </p>
  )
}
