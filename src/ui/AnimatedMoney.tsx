import { useEffect, useRef, type CSSProperties } from 'react'
import { useI18n } from './i18n-context'

/** Counts to the new price; screen readers only hear the final one. */
export function AnimatedMoney({ value }: { value: number }) {
  const { money } = useI18n()
  const el = useRef<HTMLSpanElement>(null)
  const shown = useRef(value)
  useEffect(() => {
    const from = shown.current
    const start = performance.now()
    const time = matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden ? 0 : 450
    let frame = 0
    const step = (now: number) => {
      const p = time ? Math.min(1, Math.max(0, (now - start) / time)) : 1
      shown.current = from + (value - from) * (1 - (1 - p) ** 3)
      el.current!.textContent = money(p === 1 ? value : shown.current)
      if (p < 1) frame = requestAnimationFrame(step)
    }
    step(start)
    return () => cancelAnimationFrame(frame)
  }, [value, money])
  const final = money(value)
  return (
    <p className="amount" style={{ '--len': final.length } as CSSProperties}>
      <span ref={el} aria-hidden="true" />
      <span className="sr" aria-live="polite">{final}</span>
    </p>
  )
}
