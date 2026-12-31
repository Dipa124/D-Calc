import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../ui/i18n-context'

/** Someone with saved work wants the calculator, not the welcome. */
const returning = (() => { try { return localStorage.getItem('dcalc:v10') !== null } catch { return false } })()

export function Hero({ onOpen }: { onOpen: () => void }) {
  const { t } = useI18n()
  const host = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let gone = false
    let stop = () => {}
    import('../three/engine').then(({ mountHero }) => {
      if (gone) return
      stop = mountHero(host.current!, canvas.current!)
      setReady(true)
    }).catch(() => { /* No WebGL: the headline stands on its own. */ })
    return () => {
      gone = true
      stop()
    }
  }, [])
  return (
    <section className={returning ? 'hero back' : 'hero'} ref={host}>
      <canvas ref={canvas} aria-hidden="true" />
      <div className="pitch">
        <h1>{t('heroTitle')}</h1>
        <p>{t('heroText')}</p>
        <div className="actions">
          <a className="button ink" href="#data" onClick={(e) => { e.preventDefault(); document.getElementById('data')!.scrollIntoView({ behavior: 'smooth' }) }}>{t('start')}</a>
          <button type="button" className="button line" onClick={onOpen}>{t('openModel')}</button>
        </div>
      </div>
      {ready && <p className="play" aria-hidden="true">{t('heroPlay')}</p>}
    </section>
  )
}
