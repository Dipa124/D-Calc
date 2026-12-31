import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Key } from '../i18n'
import { chosen, quote as price } from '../lib/core'
import { openModel } from '../lib/open-model'
import { clientQuote, encodeQuote } from '../lib/share'
import { getState, newId, newProject, patchPiece, patchProject, saveProject, setState, useStore } from '../lib/store'
import { BANDS, FILAMENTS, FILAMENT_IDS, type BandId, type ModelInfo, type SubPiece } from '../lib/types'
import { Icon3D } from '../three/Icon3D'
import type { ToyName } from '../three/objects'
import { TextField } from '../ui/fields'
import { BandsContext } from '../ui/Tile'
import { useI18n } from '../ui/i18n-context'
import { toast, undoable } from '../ui/toast'
import { Hero } from './Hero'
import { fromGeometry, PieceEditor, toTime } from './PieceEditor'
import { Ticket } from './Ticket'
import { bedOf, SellingForm, WorkshopForm } from './Workshop'

const ERRORS: Record<string, Key> = {
  unsupported: 'errUnsupported', too_big: 'errTooBig', no_slicer_data: 'errNoData', empty: 'errEmpty',
}
/** Meshes stay in memory only: they are too big for browser storage. */
const meshes = new Map<string, Float32Array>()
export const ownQuotes = new Set<string>()
const STEPS = [['piece', 'job1', 'spool'], ['workshop', 'job2', 'printer'], ['sale', 'job3', 'tag']] as const satisfies [string, Key, ToyName][]

const WHERE: Record<BandId, (typeof STEPS)[number][0]> = {
  material: 'piece', machine: 'piece', labour: 'piece', risk: 'workshop', overhead: 'workshop', delivery: 'sale', profit: 'sale', tax: 'sale',
}

export function Calculator() {
  const { t, money, locale } = useI18n()
  const project = useStore((s) => s.project)
  const active = useStore((s) => s.activePiece)
  const printers = useStore((s) => s.printers)
  const quote = useMemo(() => price(project), [project])
  const tier = chosen(project, quote)
  const piece = project.subPieces.find((p) => p.id === active) ?? project.subPieces[0]!
  const [busy, setBusy] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [step, setStep] = useState<(typeof STEPS)[number][0]>('piece')
  const [band, setBand] = useState(-1)
  const input = useRef<HTMLInputElement>(null)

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

  /** Straight from a cost to the fields that decide it. */
  const pick = (id: BandId) => {
    flushSync(() => setStep(WHERE[id]))
    const tile = document.querySelector<HTMLElement>(`.work [data-band='${id}']`)
    tile?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const field = tile?.querySelector<HTMLElement>('input, select') ?? tile?.querySelector<HTMLElement>('button')
    field?.focus({ preventScroll: true })
  }
  const lit = BANDS[band]?.id
  const bed = bedOf(project.params.printerProfileId, printers)
  return (
    <BandsContext value={tier.bands}>
    <main>
      <input ref={input} type="file" hidden accept=".stl,.3mf,.gcode,.gco,.g" onChange={(e) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (file) onFile(file)
      }} />
      <Hero bands={tier.bands} onOpen={() => input.current!.click()} onPick={pick} />
      <div className="bench" id="data" tabIndex={-1}>
        <div className="work">
          <div className="job">
            <TextField label={t('projectName')} value={project.name} placeholder={t('untitled')} onChange={(name) => patchProject({ name })} />
            <button type="button" className="button ink" onClick={() => { saveProject(tier.price); toast(t('saved')) }}>{t('save')}</button>
            <button type="button" className="button line" onClick={() => undoable(t('newDone'), ['project', 'activePiece'], newProject)}>{t('newProject')}</button>
          </div>
          <div className="steps" role="group" aria-label={t('details')}>
            {STEPS.map(([id, label, icon]) => (
              <button key={id} type="button" aria-pressed={step === id} onClick={() => setStep(id)}>
                <Icon3D name={icon} color="#4f7a68" active={step === id} /><span>{t(label)}</span>
              </button>
            ))}
          </div>
          {step === 'piece' && (
            <PieceEditor key={piece.id} pieces={project.subPieces} piece={piece} busy={busy} lit={lit} bed={bed}
              positions={piece.model ? meshes.get(piece.id) : undefined} onOpen={() => input.current!.click()} />
          )}
          {step === 'workshop' && <WorkshopForm params={project.params} lit={lit} />}
          {step === 'sale' && <SellingForm project={project} lit={lit} />}
        </div>
        <Ticket project={project} quote={quote} tier={tier} band={band} onBand={setBand} onPick={pick}>
          <div className="actions">
            <button type="button" className="button sun" onClick={share}>{t('quoteButton')}</button>
            <button type="button" className="button line" onClick={() => undoable(t('saleDone'), ['sales'], () => setState({
              sales: [{
                id: newId(), projectName: project.name || t('untitled'), tier: tier.tier, currency: project.currency,
                price: tier.price, profit: tier.profit, soldAt: Date.now(),
              }, ...getState().sales],
            }))}>{t('recordSale')}</button>
            <a className="button line" href="#/costs">{t('costSheet')}</a>
          </div>
        </Ticket>
      </div>
      <a className="pricebar" href="#price" onClick={(e) => { e.preventDefault(); document.getElementById('price')!.scrollIntoView({ behavior: 'smooth' }) }}>
        <span>{t(tier.tier)}</span><b>{money(tier.price)}</b>
      </a>
      {dragging && <div className="dropping"><Icon3D name="nozzle" active /><p>{t('dropNow')}</p></div>}
    </main>
    </BandsContext>
  )
}
