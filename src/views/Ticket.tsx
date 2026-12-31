import { useRef, type CSSProperties, type ReactNode } from 'react'
import { patchProject } from '../lib/store'
import { BANDS, TIERS, type BandId, type Project, type Quote, type TierQuote } from '../lib/types'
import { AnimatedMoney } from '../ui/AnimatedMoney'
import { Choice, NumberField } from '../ui/fields'
import { useI18n } from '../ui/i18n-context'

const R = 172
const LENGTH = 2 * Math.PI * R
const GAP = 4

/** The price as a sundial: each arc is a cost and the shadow points at it. */
export function Ticket({ project, quote, tier, band, onBand, onPick, children }: {
  project: Project; quote: Quote; tier: TierQuote; band: number; onBand: (i: number) => void; onPick: (id: BandId) => void; children: ReactNode
}) {
  const { t, money, number } = useI18n()
  const amounts = BANDS.map((b) => tier.bands[b.id])
  const sum = amounts.reduce((a, n) => a + Math.max(0, n), 0)
  const shares = amounts.map((n) => (sum ? Math.max(0, n) / sum : 0))
  const starts = shares.map((_, i) => shares.slice(0, i).reduce((a, n) => a + n, 0))
  const loss = tier.profit < -0.004
  const target = band >= 0 ? band : BANDS.findIndex((b) => b.id === 'profit')
  const hand = (starts[target]! + shares[target]! / 2) * 360
  // Always the short way round.
  const turn = useRef(hand)
  turn.current += ((hand - turn.current) % 360 + 540) % 360 - 180
  return (
    <aside className="ticket" id="price" aria-label={t('price')}>
      <div className="dial" onPointerLeave={() => onBand(-1)}>
        <svg viewBox="-220 -220 440 440" aria-hidden="true">
          <circle className="plate" r="214" />
          {Array.from({ length: 100 }, (_, i) => (
            <line key={i} className="tick" y1={-206} y2={i % 5 ? -200 : -194} transform={`rotate(${i * 3.6})`} />
          ))}
          <g fill="none" strokeWidth="26" transform="rotate(-90)">
            <circle className="track" r={R} />
            {BANDS.map((b, i) => shares[i]! > 0.003 && (
              <circle key={b.id} className={band >= 0 && band !== i ? 'arc off' : 'arc'} r={R} stroke={b.color}
                strokeDasharray={`${Math.max(1, shares[i]! * LENGTH - GAP)} ${LENGTH}`} strokeDashoffset={-starts[i]! * LENGTH}
                onPointerEnter={() => onBand(i)} onClick={() => onPick(b.id)} />
            ))}
          </g>
          {/* The shadow is the hand. When you lose money, it looks back. */}
          <g className="hand" style={{ transform: `rotate(${turn.current}deg)` }}>
            <path d="M-20 0 L-34 -156 Q0 -166 34 -156 L20 0 Q0 16 -20 0 Z" />
            {loss && <g className="stare"><path d="M-26 -128 Q-15 -141 -4 -128 Q-15 -120 -26 -128 Z M4 -128 Q15 -141 26 -128 Q15 -120 4 -128 Z" /><circle cx="-14" cy="-129" r="4.5" /><circle cx="14" cy="-129" r="4.5" /></g>}
          </g>
        </svg>
        <div className="face">
          <h2>{band >= 0 ? t(BANDS[band]!.id) : t('price')}</h2>
          {band >= 0
            ? <p className="amount" style={{ '--len': money(amounts[band]!).length } as CSSProperties}>{money(amounts[band]!)}</p>
            : <AnimatedMoney value={tier.price} />}
          <p className="sub">{band >= 0 ? `${number(shares[band]! * 100, 0)} %` : t(tier.tier)}</p>
        </div>
      </div>
      <p className={loss ? 'note bad' : 'note'}>
        {loss ? t('loss', money(-tier.profit)) : tier.net > 0 && t('keepOf', money(tier.profit), money(tier.net))}
        <br />{t('breakEven', money(quote.breakEven))}
      </p>
      <Choice
        className="tiers" legend={t('tier')} value={project.selectedTier}
        onChange={(selectedTier) => patchProject({ selectedTier })}
        options={TIERS.map((id, i) => ({ value: id, label: t(id), detail: money(quote.tiers[i]!.price) }))}
      />
      <NumberField
        className="own" label={t('ownLabel')} unit={project.currency} step={0.5} value={tier.price}
        onChange={(ownPrice) => patchProject({ ownPrice, selectedTier: 'own' })}
      />
      <dl aria-label={t('whereItGoes')} onPointerLeave={() => onBand(-1)}>
        {BANDS.map((b, i) => (
          <div key={b.id} className={band === i ? 'on' : ''} onPointerEnter={() => onBand(i)}>
            <dt><i style={{ background: b.color }} /><button type="button" onClick={() => onPick(b.id)} onFocus={() => onBand(i)} onBlur={() => onBand(-1)}>{t(b.id)}</button></dt>
            <dd>{money(amounts[i]!)}<em>{number(shares[i]! * 100, 0)} %</em></dd>
          </div>
        ))}
      </dl>
      {children}
    </aside>
  )
}
