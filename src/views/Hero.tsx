import { useEffect, useRef } from 'react'
import { useStore } from '../lib/store'
import { BANDS, type BandId } from '../lib/types'
import type { ToyName } from '../three/objects'
import { useI18n } from '../ui/i18n-context'

/** Someone with saved work wants the figures, not the welcome. */
const returning = (() => { try { return localStorage.getItem('dcalc:v10') !== null } catch { return false } })()
const PIECES: Record<BandId, ToyName> = {
  material: 'spool', machine: 'printer', labour: 'wrench', risk: 'spaghetti', overhead: 'magnet', delivery: 'parcel', profit: 'coins', tax: 'stamp',
}

/** Every cost is a piece on the table, and the dearer it is the longer its shadow. */
export function Hero({ bands, onOpen, onPick }: { bands: Record<BandId, number>; onOpen: () => void; onPick: (id: BandId) => void }) {
  const { t, money } = useI18n()
  const theme = useStore((s) => s.theme)
  const host = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<ReturnType<typeof import('../three/engine').mountHero>>(null)
  const sum = BANDS.reduce((a, b) => a + Math.max(0, bands[b.id]), 0)
  const shares = BANDS.map((b) => (sum ? Math.max(0, bands[b.id]) / sum : 0))
  const latest = useRef({ shares, theme })
  latest.current = { shares, theme }

  useEffect(() => {
    let gone = false
    const begin = () => import('../three/engine').then(({ mountHero }) => {
      if (gone) return
      const spots = [...host.current!.querySelectorAll<HTMLElement>('.spot')]
      stage.current = mountHero(host.current!, canvas.current!, BANDS.map((b, i) => ({ el: spots[i]!, name: PIECES[b.id], color: b.color })), latest.current.theme)
      stage.current.shares(latest.current.shares)
    }).catch(() => { /* No WebGL: the board still names and prices every cost. */ })
    // The form comes first; the scenery waits until the browser has nothing better to do.
    const idle = 'requestIdleCallback' in window ? requestIdleCallback(begin, { timeout: 1200 }) : +setTimeout(begin, 200)
    return () => {
      gone = true
      if ('cancelIdleCallback' in window) cancelIdleCallback(idle)
      else clearTimeout(idle)
      stage.current?.dispose()
      stage.current = null
    }
  }, [])
  const key = shares.map((s) => s.toFixed(3)).join()
  useEffect(() => stage.current?.shares(latest.current.shares), [key])
  useEffect(() => stage.current?.theme(theme), [theme])

  return (
    <section className={returning ? 'hero back' : 'hero'} ref={host}>
      <canvas ref={canvas} aria-hidden="true" />
      <div className="pitch">
        <h1>{t('heroTitle')}</h1>
        <p>{t('heroText')}</p>
        <div className="actions">
          <button type="button" className="button ink" onClick={onOpen}>{t('openModel')}</button>
          <a className="button line" href="#data" onClick={(e) => { e.preventDefault(); document.getElementById('data')!.scrollIntoView({ behavior: 'smooth' }) }}>{t('start')}</a>
        </div>
      </div>
      <ul className="board" aria-label={t('whereItGoes')}>
        {BANDS.map((b, i) => (
          <li key={b.id}>
            <button type="button" onClick={() => onPick(b.id)}
              onPointerEnter={() => stage.current?.hover(i)} onPointerLeave={() => stage.current?.hover(-1)}
              onFocus={() => stage.current?.hover(i)} onBlur={() => stage.current?.hover(-1)}>
              <i className="spot" aria-hidden="true" /><span>{t(b.id)}<b>{money(bands[b.id])}</b></span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
