import { useEffect, useMemo, useRef, useState } from 'react'
import type { Key } from '../i18n'
import { quote as price } from '../lib/core'
import { openModel } from '../lib/open-model'
import { clientQuote, encodeQuote } from '../lib/share'
import { getState, newId, newProject, patchPiece, patchProject, saveProject, setState, useStore } from '../lib/store'
import { FILAMENTS, FILAMENT_IDS, TIERS, type ModelInfo, type SubPiece } from '../lib/types'
import { Stage } from '../scene/Stage'
import { TextField } from '../ui/fields'
import { useI18n } from '../ui/i18n-context'
import { toast, undoable } from '../ui/toast'
import { fromGeometry, PieceEditor, toTime } from './PieceEditor'
import { bedOf, SellingForm, WorkshopForm } from './Workshop'

const ERRORS: Record<string, Key> = {
  unsupported: 'errUnsupported', too_big: 'errTooBig', no_slicer_data: 'errNoData', empty: 'errEmpty',
}
/** Meshes stay in memory only: they are too big for browser storage. */
const meshes = new Map<string, Float32Array>()
export const ownQuotes = new Set<string>()

export function Calculator() {
  const { t, money, locale } = useI18n()
  const project = useStore((s) => s.project)
  const active = useStore((s) => s.activePiece)
  const printers = useStore((s) => s.printers)
  const quote = useMemo(() => price(project), [project])
  const tier = quote.tiers[TIERS.indexOf(project.selectedTier)]!
  const piece = project.subPieces.find((p) => p.id === active) ?? project.subPieces[0]!
  const [busy, setBusy] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)

  const onFile = async (file: File) => {
    const id = getState().activePiece
    setBusy(file.name)
    const { analysis, positions } = await openModel(file)
    setBusy(null)
    const target = getState().project.subPieces.find((p) => p.id === id)
    if (!target) return
    if (analysis.error) return toast(t(ERRORS[analysis.error] ?? 'errBad'), { bad: true })
    const { mesh, sliced } = analysis
    const filament = FILAMENT_IDS.find((f) => f.toLowerCase() === sliced?.filament?.toLowerCase())
    const model: ModelInfo = {
      file: file.name.slice(0, 120), volume: mesh?.volume ?? 0, area: mesh?.area ?? 0, size: mesh?.size ?? [0, 0, 0],
      closed: mesh?.closed ?? true, infill: 15, flow: 9, sliced: !!sliced,
    }
    const change: Partial<SubPiece> = { model, name: target.name || file.name.replace(/(\.gcode)?\.[^.]+$/i, '').slice(0, 120) }
    if (filament) Object.assign(change, { filamentType: filament, filamentCostPerKg: FILAMENTS[filament][0] })
    if (sliced) {
      if (sliced.grams) change.printWeight = Math.round(sliced.grams * 100) / 100
      if (sliced.seconds) Object.assign(change, toTime(sliced.seconds))
    } else Object.assign(change, fromGeometry(model, target.filamentType))
    if (positions) meshes.set(id, positions)
    else meshes.delete(id)
    patchPiece(id, change)
  }

  const latest = useRef(onFile)
  latest.current = onFile
  useEffect(() => {
    let depth = 0
    const isFile = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => { if (isFile(e)) { depth++; setDragging(true) } }
    const leave = (e: DragEvent) => { if (isFile(e) && --depth <= 0) { depth = 0; setDragging(false) } }
    const over = (e: DragEvent) => { if (isFile(e)) e.preventDefault() }
    const drop = (e: DragEvent) => {
      if (!isFile(e)) return
      e.preventDefault()
      depth = 0
      setDragging(false)
      const file = e.dataTransfer!.files[0]
      if (file) latest.current(file)
    }
    const all = { dragenter: enter, dragleave: leave, dragover: over, drop } as const
    for (const [k, fn] of Object.entries(all)) addEventListener(k, fn as EventListener)
    return () => { for (const [k, fn] of Object.entries(all)) removeEventListener(k, fn as EventListener) }
  }, [])

  const share = async () => {
    const code = await encodeQuote(clientQuote(project, tier, getState().maker, locale, (i) => t('piece', i + 1)))
    ownQuotes.add(code)
    location.hash = `q=${code}`
  }

  return (
    <main className="calculator">
      <h1 className="sr">D-Calc. {t('tagline')}</h1>
      <Stage
        project={project} piece={piece} quote={quote} tier={tier}
        positions={(piece.model && meshes.get(piece.id)) || null}
        bed={bedOf(project.params.printerProfileId, printers)}
      />
      <div className="panel" id="data" tabIndex={-1}>
        <div className="job">
          <TextField label={t('projectName')} value={project.name} placeholder={t('untitled')} onChange={(name) => patchProject({ name })} />
          <div className="actions">
            <button type="button" className="primary" onClick={() => { saveProject(tier.price); toast(t('saved')) }}>{t('save')}</button>
            <button type="button" className="secondary" onClick={() => undoable(t('newDone'), ['project', 'activePiece'], newProject)}>{t('newProject')}</button>
          </div>
        </div>
        <section>
          <h2>{t('pieces')}</h2>
          <PieceEditor key={piece.id} pieces={project.subPieces} piece={piece} busy={busy} onFile={onFile} />
        </section>
        <details>
          <summary><h2>{t('workshop')}</h2></summary>
          <WorkshopForm params={project.params} />
        </details>
        <details open>
          <summary><h2>{t('selling')}</h2></summary>
          <SellingForm project={project} />
        </details>
        <div className="actions end">
          <button type="button" className="primary" onClick={share}>{t('quoteButton')}</button>
          <a className="secondary" href="#/costs">{t('costSheet')}</a>
          <button type="button" className="secondary" onClick={() => undoable(t('saleDone'), ['sales'], () => setState({
            sales: [{
              id: newId(), projectName: project.name || t('untitled'), tier: tier.tier, currency: project.currency,
              price: tier.price, profit: tier.profit, soldAt: Date.now(),
            }, ...getState().sales],
          }))}>{t('recordSale')}</button>
        </div>
      </div>
      <a className="pricebar" href="#data" onClick={(e) => { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }) }}>
        <span>{t(tier.tier)}</span><b>{money(tier.price)}</b>
      </a>
      {dragging && <div className="dropping"><p>{t('dropNow')}</p></div>}
    </main>
  )
}
