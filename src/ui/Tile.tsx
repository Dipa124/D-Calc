import { createContext, use, type ReactNode } from 'react'
import { BANDS, type BandId } from '../lib/types'
import { useI18n } from './i18n-context'

export const BandsContext = createContext<Record<BandId, number> | null>(null)

/** A group of fields next to what it adds to the price. */
export function Tile({ tone, title, hint, lit, children }: {
  tone: BandId; title: string; hint?: string; lit?: boolean; children: ReactNode
}) {
  const { t, money } = useI18n()
  const bands = use(BandsContext)!
  return (
    <section data-band={tone} className={lit ? 'tile lit' : 'tile'}>
      <header>
        <h3>{title}</h3>
        <p className="cost"><i style={{ background: BANDS.find((b) => b.id === tone)!.color }} />{title !== t(tone) && `${t(tone)}: `}<b>{money(bands[tone])}</b></p>
        {hint && <p>{hint}</p>}
      </header>
      <div>{children}</div>
    </section>
  )
}
