import { useEffect, useRef, useState } from 'react'
import { patchProject } from '../lib/store'
import { BANDS, TIERS, type BandId, type Project, type SubPiece, type TierQuote, type Quote } from '../lib/types'
import { AnimatedMoney } from '../ui/AnimatedMoney'
import { Choice } from '../ui/fields'
import { useI18n } from '../ui/i18n-context'
import type { PrintScene } from './PrintScene'

const WIDE = matchMedia('(min-width: 1080px)')

interface Props {
  project: Project
  piece: SubPiece
  quote: Quote
  tier: TierQuote
  positions: Float32Array | null
  bed: [number, number, number]
}

export function Stage({ project, piece, quote, tier, positions, bed }: Props) {
  const { t, money, number } = useI18n()
  const canvas = useRef<HTMLCanvasElement>(null)
  const view = useRef<HTMLDivElement>(null)
  const legend = useRef<HTMLElement>(null)
  const foot = useRef<HTMLDivElement>(null)
  const [scene, setScene] = useState<PrintScene | null>(null)
  const [flat, setFlat] = useState(false)
  const [band, setBand] = useState(-1)
  const [real, setReal] = useState(false)

  // Three.js arrives after the page is usable; the flat stack stands in.
  useEffect(() => {
    let gone = false
    let made: PrintScene | null = null
    import('./PrintScene').then(({ PrintScene }) => {
      if (gone) return
      made = new PrintScene(canvas.current!, BANDS.map((b) => b.color))
      made.onHover = setBand
      setScene(made)
    }).catch(() => setFlat(true))
    return () => {
      gone = true
      made?.dispose()
      setScene(null)
    }
  }, [])

  useEffect(() => {
    if (!scene) return
    const fit = () => {
      const { clientWidth: w, clientHeight: h } = view.current!
      scene.resize(w, h, WIDE.matches
        ? { right: legend.current!.offsetWidth, bottom: foot.current!.offsetHeight, top: 40 }
        : { right: 0, bottom: 0, top: 24 })
    }
    const watch = new ResizeObserver(fit)
    for (const el of [view, legend, foot]) watch.observe(el.current!)
    return () => watch.disconnect()
  }, [scene])

  const amounts = BANDS.map((b) => tier.bands[b.id])
  const visible = amounts.map((a) => Math.max(0, a))
  const sum = visible.reduce((a, b) => a + b, 0)
  const shares = visible.map((a) => (sum ? a / sum : 1 / 8))
  const key = shares.map((s) => s.toFixed(5)).join()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => scene?.setBands(shares), [scene, key])
  useEffect(() => scene?.setHighlight(band), [scene, band])
  useEffect(() => scene?.setLook(real, piece.color), [scene, real, piece.color])
  useEffect(() => scene?.setBed(bed), [scene, bed.join()])
  useEffect(() => { if (positions) scene?.setModel(positions) }, [scene, positions])
  useEffect(() => { if (!positions) scene?.setVase(piece.printWeight) }, [scene, positions, piece.printWeight])

  const size = piece.model?.size
  const fits = !size || (size[2] <= bed[2] && Math.min(size[0], size[1]) <= Math.min(bed[0], bed[1]) && Math.max(size[0], size[1]) <= Math.max(bed[0], bed[1]))
  const tierName = (id: TierQuote['tier']) => t(id)

  return (
    <section className="stage" aria-label={t('price')}>
      <div className="view" ref={view}>
        {!scene && (
          <div className="flat" aria-hidden="true">
            {BANDS.map((b, i) => <i key={b.id} style={{ flexGrow: shares[i], background: b.color }} />)}
          </div>
        )}
        <canvas ref={canvas} role="img" aria-label={t('stageLabel')} hidden={flat} className={scene ? 'on' : ''} />
        <div className="tools">
          <button type="button" aria-pressed={real} disabled={!scene} onClick={() => setReal(!real)}>{real ? t('viewCost') : t('viewColor')}</button>
          <button type="button" disabled={!scene} onClick={() => scene?.replay()}>{t('reprint')}</button>
        </div>
        <p className={fits ? 'fit' : 'fit bad'}>
          {size && size[2] > 0
            ? <>{t('size', number(size[0]), number(size[1]), number(size[2]))}<br />{fits ? t('fits') : t('noFit', ...bed)}</>
            : scene && t('dragHint')}
        </p>
      </div>

      <aside className="legend" ref={legend}>
        <h2>{t('whereItGoes')}</h2>
        <ul onPointerLeave={() => setBand(-1)}>
          {BANDS.map((b, i) => (
            <li key={b.id}>
              <button
                type="button"
                className={band === i ? 'on' : band >= 0 ? 'off' : ''}
                aria-pressed={band === i}
                onPointerEnter={(e) => e.pointerType !== 'touch' && setBand(i)}
                onFocus={(e) => e.target.matches(':focus-visible') && setBand(i)}
                onBlur={() => setBand(-1)}
                onClick={() => setBand(band === i && !WIDE.matches ? -1 : i)}
              >
                <i style={{ background: b.color }} />
                <span>{t(b.id satisfies BandId)}</span>
                <b>{money(amounts[i]!)}</b>
                <em>{number(sum ? shares[i]! * 100 : 0, 0)} %</em>
              </button>
            </li>
          )).reverse()}
        </ul>
      </aside>

      <div className="foot" ref={foot}>
        <div className="price">
          <h2>{t('price')}</h2>
          <AnimatedMoney value={tier.price} />
          <p>
            {tier.profit < -0.004
              ? t('loss', money(-tier.profit))
              : tier.net > 0 && t('keepOf', money(tier.profit), money(tier.net))}
            <br />{t('breakEven', money(quote.breakEven))}
          </p>
        </div>
        <Choice
          className="tiers"
          legend={t('tier')}
          value={project.selectedTier}
          onChange={(selectedTier) => patchProject({ selectedTier })}
          options={TIERS.map((id, i) => ({ value: id, label: tierName(id), detail: money(quote.tiers[i]!.price) }))}
        />
      </div>
    </section>
  )
}
