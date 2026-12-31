import { useRef } from 'react'
import { estimate } from '../lib/core'
import { addPiece, getState, newId, patchPiece, removePiece, setState } from '../lib/store'
import { FILAMENTS, FILAMENT_IDS, type FilamentType, type ModelInfo, type PostProcess, type SubPiece } from '../lib/types'
import { Choice, ExpenseList, Group, NumberField, RemoveButton, SelectField, TextField } from '../ui/fields'
import { useI18n } from '../ui/i18n-context'
import { Icon, undoable } from '../ui/toast'

const SPEEDS = { '5': 'speedSlow', '9': 'speedNormal', '16': 'speedFast' } as const

/** Weight and time for a model that has not been sliced. */
export function fromGeometry(m: ModelInfo, filament: FilamentType): Partial<SubPiece> {
  const { grams, seconds } = estimate(m.volume, m.area, m.infill, FILAMENTS[filament][1], m.flow)
  return { printWeight: Math.round(grams * 10) / 10, ...toTime(seconds) }
}
export function toTime(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60))
  return { printTimeHours: Math.floor(minutes / 60), printTimeMinutes: minutes % 60 }
}

export function PieceEditor({ pieces, piece, busy, onFile }: {
  pieces: SubPiece[]; piece: SubPiece; busy: string | null; onFile: (f: File) => void
}) {
  const { t, currency, locale } = useI18n()
  const input = useRef<HTMLInputElement>(null)
  const set = (change: Partial<SubPiece>) => patchPiece(piece.id, change)
  const estimated = piece.model && !piece.model.sliced && piece.model.volume > 0
  const setModel = (change: Partial<ModelInfo>) => {
    const model = { ...piece.model!, ...change }
    set({ model, ...fromGeometry(model, piece.filamentType) })
  }
  const setStep = (id: string, change: Partial<PostProcess>) =>
    set({ postProcesses: piece.postProcesses.map((s) => (s.id === id ? { ...s, ...change } : s)) })
  const name = (p: SubPiece, i: number) => p.name || t('piece', i + 1)
  const material = (id: FilamentType) =>
    id === 'Custom' || id === 'CarbonFiber' || id === 'WoodFill' || id === 'MetalFill' || id === 'Nylon' ? t(id) : id

  return (
    <>
      <div className="pieces" role="group" aria-label={t('pieces')}>
        {pieces.map((p, i) => (
          <button key={p.id} type="button" aria-pressed={p.id === piece.id} onClick={() => setState({ activePiece: p.id })}>
            <i style={{ background: p.color }} />{name(p, i)}{p.quantity > 1 && <em>×{p.quantity}</em>}
          </button>
        ))}
        <button type="button" className="new" onClick={() => addPiece()}><Icon name="plus" />{t('addPiece')}</button>
      </div>

      <div className="open">
        <input ref={input} type="file" hidden accept=".stl,.3mf,.gcode,.gco,.g" onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) onFile(file)
        }} />
        <button type="button" className="secondary" disabled={!!busy} onClick={() => input.current!.click()}>
          <Icon name="file" />{busy ? t('reading', busy) : t('openModel')}
        </button>
        <p>{t('dropHint')}</p>
      </div>

      {piece.model && (
        <div className="model">
          <header>
            <strong>{piece.model.file}</strong>
            <button type="button" className="link" onClick={() => set({ model: null })}>{t('forget')}</button>
          </header>
          <p>{t(piece.model.sliced ? 'fromSlicer' : 'fromEstimate')}</p>
          {!piece.model.closed && <p className="warn">{t('holes')}</p>}
          {estimated && (
            <div className="grid">
              <NumberField label={t('infill')} unit="%" max={100} step={5} value={piece.model.infill} onChange={(infill) => setModel({ infill })} />
              <Choice
                legend={t('speed')}
                value={String(piece.model.flow) as keyof typeof SPEEDS}
                onChange={(flow) => setModel({ flow: Number(flow) })}
                options={(['5', '9', '16'] as const).map((value) => ({ value, label: t(SPEEDS[value]) }))}
              />
            </div>
          )}
        </div>
      )}

      <div className="grid">
        <TextField className="wide" label={t('name')} value={piece.name} placeholder={t('piece', pieces.indexOf(piece) + 1)} onChange={(v) => set({ name: v })} />
        <NumberField label={t('quantity')} integer min={1} max={1e5} value={piece.quantity} onChange={(quantity) => set({ quantity })} />
        <SelectField label={t('filament')} value={piece.filamentType} onChange={(v) => {
          const filamentType = v as FilamentType
          set({
            filamentType,
            filamentCostPerKg: FILAMENTS[filamentType][0],
            ...(estimated ? fromGeometry(piece.model!, filamentType) : {}),
          })
        }}>
          {FILAMENT_IDS.map((id) => <option key={id} value={id}>{material(id)}</option>)}
        </SelectField>
        <NumberField label={t('spoolPrice')} unit={`${currency}/kg`} value={piece.filamentCostPerKg} onChange={(filamentCostPerKg) => set({ filamentCostPerKg })} />
        <div className="field">
          <label htmlFor="piece-color">{t('color')}</label>
          <input id="piece-color" type="color" value={piece.color} onChange={(e) => set({ color: e.target.value })} />
        </div>
        <NumberField label={t('weight')} unit="g" value={piece.printWeight} onChange={(printWeight) => set({ printWeight })} />
        <NumberField label={t('hours')} unit="h" value={piece.printTimeHours} onChange={(printTimeHours) => set({ printTimeHours })} />
        <NumberField label={t('minutes')} unit="min" integer max={59} step={5} value={piece.printTimeMinutes} onChange={(printTimeMinutes) => set({ printTimeMinutes })} />
        <NumberField label={t('waste')} hint={t('wasteHint')} unit="%" max={500} value={piece.wastePercentage} onChange={(wastePercentage) => set({ wastePercentage })} />
      </div>

      <Group title={t('postProcess')}>
        {piece.postProcesses.map((s) => (
          <div key={s.id} className="row step">
            <TextField label={t('step')} value={s.name} onChange={(v) => setStep(s.id, { name: v })} />
            <NumberField label={t('designTime')} unit="min" step={5} value={s.timeMinutes} onChange={(timeMinutes) => setStep(s.id, { timeMinutes })} />
            <NumberField label={t('rate')} unit={`${currency}/h`} value={s.ratePerHour} onChange={(ratePerHour) => setStep(s.id, { ratePerHour })} />
            <RemoveButton label={`${t('remove')}: ${s.name || t('step')}`} onClick={() => set({ postProcesses: piece.postProcesses.filter((x) => x.id !== s.id) })} />
          </div>
        ))}
        <button type="button" className="quiet" onClick={() => set({
          postProcesses: [...piece.postProcesses, { id: newId(), name: piece.postProcesses.length ? '' : t('support'), timeMinutes: 10, ratePerHour: 15 }],
        })}><Icon name="plus" />{t('addStep')}</button>
      </Group>

      <Group title={t('design')} hint={t('designHint')}>
        <div className="grid">
          <NumberField label={t('designTime')} unit="min" step={15} value={piece.designTimeMinutes} onChange={(designTimeMinutes) => set({ designTimeMinutes })} />
          <NumberField label={t('rate')} unit={`${currency}/h`} value={piece.designHourlyRate} onChange={(designHourlyRate) => set({ designHourlyRate })} />
        </div>
      </Group>

      <ExpenseList title={t('extras')} hint={t('extrasHint')} addLabel={t('addExtra')} items={piece.extraExpenses} onChange={(extraExpenses) => set({ extraExpenses })} />

      <div className="actions" lang={locale}>
        <button type="button" className="quiet" onClick={() => addPiece(getState().project.subPieces.find((p) => p.id === piece.id))}><Icon name="copy" />{t('duplicate')}</button>
        {pieces.length > 1 && (
          <button type="button" className="quiet danger" onClick={() => undoable(t('pieceRemoved'), ['project', 'activePiece'], () => removePiece(piece.id))}>
            <Icon name="trash" />{t('removePiece')}
          </button>
        )}
      </div>
    </>
  )
}
