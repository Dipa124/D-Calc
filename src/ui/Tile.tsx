import { createContext, use, useState, type CSSProperties, type ReactNode } from 'react'
import { BANDS, type BandId } from '../lib/types'
import { Icon3D } from '../three/Icon3D'
import type { ToyName } from '../three/objects'
import { useI18n } from './i18n-context'

export const BandsContext = createContext<Record<BandId, number> | null>(null)

/** An instrument plate: its ruler fills with the share of the price it costs. */
export function Tile({ tone, icon, title, hint, wide, lit, children }: {
  tone: BandId; icon: ToyName; title: string; hint?: string; wide?: boolean; lit?: boolean; children: ReactNode
}) {
  const { t, money } = useI18n()
  const bands = use(BandsContext)!
  const [busy, setBusy] = useState(false)
  const sum = Object.values(bands).reduce((a, n) => a + Math.max(0, n), 0)
  const style = {
    '--tone': BANDS.find((b) => b.id === tone)!.color,
    '--share': sum ? Math.max(0, bands[tone]) / sum : 0,
  } as CSSProperties
  return (
    <section
      data-band={tone}
      className={`tile${wide ? ' wide' : ''}${lit ? ' lit' : ''}`}
      style={style}
      onFocus={() => setBusy(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setBusy(false)}
    >
      <header>
        <div>
          <h3>{title}</h3>
          <p className="cost"><i />{t(tone)}: <b>{money(bands[tone])}</b></p>
          {hint && <p>{hint}</p>}
        </div>
        <Icon3D name={icon} color={BANDS.find((b) => b.id === tone)!.color} active={busy || lit} />
      </header>
      {children}
    </section>
  )
}
