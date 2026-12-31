import type { CSSProperties, ReactNode } from 'react'
import { patchProject } from '../lib/store'
import { BANDS, TIERS, type Project, type Quote, type TierQuote } from '../lib/types'
import { AnimatedMoney } from '../ui/AnimatedMoney'
import { Choice } from '../ui/fields'
import { useI18n } from '../ui/i18n-context'

const R = 172
const LENGTH = 2 * Math.PI * R
const GAP = 3

/** The price as a chronograph: each arc is a cost and the hand points at it. */
export function Ticket({ project, quote, tier, band, onBand, children }: {
  project: Project; quote: Quote; tier: TierQuote; band: number; onBand: (i: number) => void; children: ReactNode
}) {
  const { t, money, number } = useI18n()
  const amounts = BANDS.map((b) => tier.bands[b.id])
  const sum = amounts.reduce((a, n) => a + Math.max(0, n), 0)
  const shares = amounts.map((n) => (sum ? Math.max(0, n) / sum : 0))
  const starts = shares.map((_, i) => shares.slice(0, i).reduce((a, n) => a + n, 0))
  const loss = tier.profit < -0.004
  const target = band >= 0 ? band : BANDS.findIndex((b) => b.id === 'profit')
  const hand = (starts[target]! + shares[target]! / 2) * 360
  return (
    <aside className="ticket" id="price" aria-label={t('price')}>
      <div className="dial" onPointerLeave={() => onBand(-1)}>
        <svg viewBox="-220 -220 440 440" aria-hidden="true">
          <defs>
            <linearGradient id="bezel" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#f0cb8c" /><stop offset="0.3" stopColor="#6e4d23" /><stop offset="0.55" stopColor="#d9a75c" /><stop offset="0.8" stopColor="#4a3318" /><stop offset="1" stopColor="#c08d45" />
            </linearGradient>
            <radialGradient id="face"><stop offset="0" stopColor="#2a1e29" /><stop offset="0.7" stopColor="#170f16" /><stop offset="1" stopColor="#0b070b" /></radialGradient>
          </defs>
          <circle r="214" fill="url(#bezel)" /><circle r="207" fill="#0b070b" /><circle r="204" fill="url(#face)" />
          {Array.from({ length: 120 }, (_, i) => (
            <line key={i} y1={-200} y2={i % 10 ? -194 : -186} stroke={i % 10 ? '#7b6443' : '#e2b874'} strokeWidth={i % 10 ? 1 : 2.2} transform={`rotate(${i * 3})`} />
          ))}
          <g fill="none" strokeWidth="17" transform="rotate(-90)">
            <circle r={R} stroke="#ffffff10" />
            {BANDS.map((b, i) => shares[i]! > 0.003 && (
              <circle key={b.id} className={band >= 0 && band !== i ? 'arc off' : 'arc'} r={R} stroke={b.color}
                strokeDasharray={`${Math.max(1, shares[i]! * LENGTH - GAP)} ${LENGTH}`} strokeDashoffset={-starts[i]! * LENGTH}
                onPointerEnter={() => onBand(i)} />
            ))}
          </g>
          <circle r="156" fill="none" stroke="#7b6443" strokeWidth="0.8" />
          <g className="hand" style={{ transform: `rotate(${hand}deg)` }}><path d="M0 -188 L6 -148 L0 -140 L-6 -148 Z" fill="#f1e7da" /></g>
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
      <dl aria-label={t('whereItGoes')} onPointerLeave={() => onBand(-1)}>
        {BANDS.map((b, i) => (
          <div key={b.id} className={band === i ? 'on' : ''} onPointerEnter={() => onBand(i)}>
            <dt><i style={{ background: b.color }} />{t(b.id)}</dt>
            <dd>{money(amounts[i]!)}<em>{number(shares[i]! * 100, 0)} %</em></dd>
          </div>
        ))}
      </dl>
      {children}
    </aside>
  )
}
