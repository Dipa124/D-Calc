import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import type { Key } from '../i18n'
import { chosen, quote as price } from '../lib/core'
import { openModel } from '../lib/open-model'
import { clientQuote, encodeQuote } from '../lib/share'
import { getState, newId, newProject, patchPiece, patchProject, saveProject, setState, useStore } from '../lib/store'
import { BANDS, familyOf, FILAMENTS, type BandId, type ModelInfo, type SubPiece } from '../lib/types'
import { TextField } from '../ui/fields'
import { Icon, type IconName } from '../ui/Icon'
import { useI18n } from '../ui/i18n-context'
import { toast, undoable } from '../ui/toast'
import { fromGeometry, PieceEditor, toTime } from './PieceEditor'
import { Stage, type Shape } from './Stage'
import { bedOf, SellingForm, WorkshopForm } from './Workshop'

const ERRORS: Record<string, Key> = {
  unsupported: 'errUnsupported', too_big: 'errTooBig', no_slicer_data: 'errNoData', empty: 'errEmpty',
}
/** Meshes stay in memory only: they are too big for browser storage. */
const meshes = new Map<string, Shape>()
export const ownQuotes = new Set<string>()
const STEPS = [['piece', 'job1', 'cube'], ['workshop', 'job2', 'wrench'], ['sale', 'job3', 'tag']] as const satisfies [string, Key, IconName][]
const welcome = (() => { try { return localStorage.getItem('dcalc:v10') === null } catch { return true } })()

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
    const { mesh, sliced, settings = {} } = analysis
    const named = sliced?.filament ?? settings.filament
    const filament = named ? familyOf(named) : null
    const model: ModelInfo = {
      file: file.name.slice(0, 120), volume: mesh?.volume ?? 0, flat: mesh?.flat ?? 0, side: mesh?.side ?? 0, size: mesh?.size ?? [0, 0, 0],
      closed: mesh?.closed ?? true, infill: settings.infill ?? 15, walls: settings.walls ?? 2, layer: settings.layer ?? 0.2,
      skin: settings.skin ?? 0.8, flow: settings.flow ?? 9, profile: analysis.settings ? settings.flow ?? 9 : 0, sliced: !!sliced,
    }
    // Everything the slicer's profile already says is one thing less to type.
    const change: Partial<SubPiece> = { model, name: target.name || file.name.replace(/(\.gcode)?\.[^.]+$/i, '').slice(0, 120) }
    if (filament) Object.assign(change, { filamentType: filament, filamentCostPerKg: FILAMENTS[filament][0] })
    if (settings.cost && getState().project.currency === 'EUR') change.filamentCostPerKg = settings.cost
    if (settings.color) change.color = settings.color.toLowerCase()
    if (sliced) {
      if (sliced.grams) change.printWeight = Math.round(sliced.grams * 100) / 100
      if (sliced.seconds) Object.assign(change, toTime(sliced.seconds))
    } else Object.assign(change, fromGeometry(model, filament ?? target.filamentType))
    if (positions) meshes.set(id, { positions, holes: mesh!.holes })
    else meshes.delete(id)
    patchPiece(id, change)
    if (!getState().project.name) patchProject({ name: change.name! })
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
    if (tile instanceof HTMLDetailsElement) tile.open = true
    tile?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const field = tile?.querySelector<HTMLElement>('input, select') ?? tile?.querySelector<HTMLElement>('button')
    field?.focus({ preventScroll: true })
  }
  const lit = BANDS[band]?.id
  const bed = bedOf(project.params.printerProfileId, printers)
  return (
    <main>
      <input ref={input} type="file" hidden accept=".stl,.3mf,.gcode,.gco,.g" onChange={(e) => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (file) onFile(file)
      }} />
      <div className="bench" id="data" tabIndex={-1}>
        <div className="work">
          <div className={welcome ? 'pitch' : 'sr'}>
            <h1>{t('heroTitle')}</h1>
            <p>{t('heroText')}</p>
          </div>
          <div className="job">
            <TextField className="title" label={t('projectName')} value={project.name} placeholder={t('untitled')} onChange={(name) => patchProject({ name })} />
            <button type="button" className="quiet" onClick={() => undoable(t('newDone'), ['project', 'activePiece'], newProject)}>{t('newProject')}</button>
            <button type="button" className="button line" onClick={() => { saveProject(tier.price); toast(t('saved')) }}><Icon name="save" />{t('save')}</button>
          </div>
          <div className="steps" role="group" aria-label={t('details')} style={{ '--at': STEPS.findIndex(([id]) => id === step) } as CSSProperties}>
            {STEPS.map(([id, label, icon]) => (
              <button key={id} type="button" aria-pressed={step === id} onClick={() => setStep(id)}>
                <Icon name={icon} />{t(label)}
              </button>
            ))}
          </div>
          <div className="panel" key={step}>
          {step === 'piece' && (
            <PieceEditor key={piece.id} pieces={project.subPieces} piece={piece} busy={busy} lit={lit} bed={bed}
              onOpen={() => input.current!.click()} />
          )}
          {step === 'workshop' && <WorkshopForm params={project.params} lit={lit} />}
          {step === 'sale' && <SellingForm project={project} lit={lit} />}
          </div>
        </div>
        <Stage project={project} quote={quote} tier={tier} shape={piece.model ? meshes.get(piece.id) : undefined} band={band} onBand={setBand} onPick={pick}>
          <div className="actions">
            <button type="button" className="button sun" onClick={share}><Icon name="doc" />{t('quoteButton')}</button>
            <button type="button" className="quiet" onClick={() => undoable(t('saleDone'), ['sales'], () => setState({
              sales: [{
                id: newId(), projectName: project.name || t('untitled'), tier: tier.tier, currency: project.currency,
                price: tier.price, profit: tier.profit, soldAt: Date.now(),
              }, ...getState().sales],
            }))}><Icon name="receipt" />{t('recordSale')}</button>
            <a className="quiet" href="#/costs"><Icon name="calculator" />{t('costSheet')}</a>
          </div>
        </Stage>
      </div>
      <a className="pricebar" href="#price" onClick={(e) => { e.preventDefault(); document.getElementById('price')!.scrollIntoView({ behavior: 'smooth' }) }}>
        <span>{t('price')}</span><b>{money(tier.price)}</b>
        <span className="strip" aria-hidden="true">{BANDS.map((b) => <i key={b.id} style={{ background: b.color, flexGrow: Math.max(0, Math.round((tier.bands[b.id] / (tier.price || 1)) * 1000)) }} />)}</span>
      </a>
      {dragging && <div className="dropping"><p>{t('dropNow')}</p></div>}
    </main>
  )
}
