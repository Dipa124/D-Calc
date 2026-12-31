import { useEffect, useRef, type ReactNode } from 'react'
import { patchProject, useStore } from '../lib/store'
import { BANDS, TIERS, type BandId, type Project, type Quote, type TierQuote } from '../lib/types'
import type { Spot } from '../three/stage'
import { AnimatedMoney } from '../ui/AnimatedMoney'
import { Choice, NumberField } from '../ui/fields'
import { Icon, type IconName } from '../ui/Icon'
import { useI18n } from '../ui/i18n-context'

const LEVELS: IconName[] = ['down', 'check', 'star', 'gem']
export const BAND_ICONS: Record<BandId, IconName> = {
  material: 'spool', machine: 'clock', labour: 'brush', risk: 'alert', overhead: 'home', delivery: 'truck', tax: 'percent', profit: 'coins',
}

export interface Shape { positions: Float32Array; holes: number }

/** The price and the piece itself, cut into slices as tall as each cost. */
export function Stage({ project, quote, tier, shape, band, onBand, onPick, children }: {
  project: Project; quote: Quote; tier: TierQuote; shape: Shape | undefined; band: number
  onBand: (i: number) => void; onPick: (id: BandId) => void; children: ReactNode
}) {
  const { t, money, number } = useI18n()
  const theme = useStore((s) => s.theme)
  const figure = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<ReturnType<typeof import('../three/stage').mountStage>>(null)
  const amounts = BANDS.map((b) => tier.bands[b.id])
  const sum = amounts.reduce((a, n) => a + Math.max(0, n), 0)
  const shares = amounts.map((n) => (sum ? Math.max(0, n) / sum : 0))
  const loss = tier.profit < -0.004
  const latest = useRef({ shares, theme, shape, loss })
  latest.current = { shares, theme, shape, loss }

  useEffect(() => {
    let gone = false
    /** Joins each slice with its row; straight to the DOM, it runs every frame. */
    const connect = (spots: Spot[]) => {
      const box = figure.current!
      const paths = box.querySelectorAll('path')
      const dots = box.querySelectorAll('circle')
      const rows = box.querySelectorAll<HTMLElement>('dl > div')
      const list = box.querySelector('dl')!
      const edge = list.offsetLeft - canvas.current!.offsetLeft
      spots.forEach((s, i) => {
        const row = rows[BANDS.length - 1 - i]!
        const y = list.offsetTop - canvas.current!.offsetTop + row.offsetTop + row.offsetHeight / 2
        const show = s.printed && latest.current.shares[i]! > 0.004
        paths[i]!.setAttribute('d', show ? `M${s.x} ${s.y}L${edge - 22} ${y}H${edge}` : '')
        dots[i]!.setAttribute('cx', String(s.x))
        dots[i]!.setAttribute('cy', String(s.y))
        dots[i]!.setAttribute('r', show ? '3.5' : '0')
      })
    }
    const begin = () => import('../three/stage').then(({ mountStage }) => {
      if (gone) return
      const now = latest.current
      stage.current = mountStage(canvas.current!, BANDS.map((b) => b.color), now.theme, connect)
      stage.current.shares(now.shares)
      stage.current.lose(now.loss)
      stage.current.show(now.shape?.positions ?? null, now.shape?.holes ?? 0)
    }).catch(() => { figure.current?.classList.add('flat') /* No WebGL: a plain bar takes its place. */ })
    // The form comes first; the piece waits until the browser has nothing better to do.
    const idle = 'requestIdleCallback' in window ? requestIdleCallback(begin, { timeout: 900 }) : +setTimeout(begin, 150)
    return () => {
      gone = true
      if ('cancelIdleCallback' in window) cancelIdleCallback(idle)
      else clearTimeout(idle)
      stage.current?.dispose()
      stage.current = null
    }
  }, [])
  const sizes = shares.map((s) => s.toFixed(4)).join()
  useEffect(() => stage.current?.shares(latest.current.shares), [sizes])
  useEffect(() => stage.current?.theme(theme), [theme])
  useEffect(() => stage.current?.hover(band), [band])
  useEffect(() => stage.current?.lose(loss), [loss])
  const shown = useRef(shape)
  useEffect(() => {
    if (shown.current === shape) return
    shown.current = shape
    stage.current?.show(shape?.positions ?? null, shape?.holes ?? 0)
  }, [shape])

  return (
    <aside className="stage" id="price" aria-label={t('price')}>
      <div className="headline">
        <h2>{t('price')}</h2>
        <AnimatedMoney value={tier.price} />
        <p className={loss ? 'note bad' : 'note'}>
          {loss ? t('loss', money(-tier.profit)) : tier.net > 0 && t('keepOf', money(tier.profit), money(tier.net))}
        </p>
      </div>
      <div className="figure" ref={figure} onPointerLeave={() => onBand(-1)}>
        <canvas ref={canvas} aria-hidden="true" />
        <div className="strip" aria-hidden="true">{[...BANDS].reverse().map((b) => <i key={b.id} style={{ background: b.color, flexGrow: Math.round(shares[BANDS.indexOf(b)]! * 1000) }} />)}</div>
        <svg aria-hidden="true">{BANDS.map((b, i) => <g key={b.id} className={band === i ? 'on' : ''}><path /><circle fill={b.color} /></g>)}</svg>
        <dl aria-label={t('whereItGoes')}>
          {BANDS.map((b, i) => (
            <div key={b.id} data-band={b.id} className={`${band === i ? 'on' : ''}${shares[i]! > 0.0005 ? '' : ' none'}`} onPointerEnter={() => onBand(i)}>
              <dt><i className="chip" aria-hidden="true"><Icon name={BAND_ICONS[b.id]} /></i><button type="button" onClick={() => onPick(b.id)} onFocus={() => onBand(i)} onBlur={() => onBand(-1)}>{t(b.id)}</button></dt>
              <dd>{money(amounts[i]!)}<em>{number(shares[i]! * 100, 0)} %</em></dd>
            </div>
          )).reverse()}
        </dl>
      </div>
      <div className="deal">
        <Choice
          className="tiers" legend={t('tier')} value={project.selectedTier}
          onChange={(selectedTier) => patchProject({ selectedTier })}
          options={TIERS.map((id, i) => ({ value: id, label: t(id), icon: LEVELS[i], detail: money(quote.tiers[i]!.price) }))}
        />
        <NumberField
          className="own" label={t('ownLabel')} hint={t('breakEven', money(quote.breakEven))} unit={project.currency} step={0.5} value={tier.price}
          onChange={(ownPrice) => patchProject({ ownPrice, selectedTier: 'own' })}
        />
        {children}
      </div>
    </aside>
  )
}
