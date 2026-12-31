import { estimate } from '../lib/core'
import { addPiece, newId, patchPiece, removePiece, setState } from '../lib/store'
import { FILAMENTS, FILAMENT_IDS, type BandId, type FilamentType, type ModelInfo, type PostProcess, type SubPiece } from '../lib/types'
import { ExpenseList, NumberField, RemoveButton, SelectField, TextField } from '../ui/fields'
import { useI18n } from '../ui/i18n-context'
import { Tile } from '../ui/Tile'
import { Icon } from '../ui/Icon'
import { undoable } from '../ui/toast'

const SPEEDS = [[5, 'speedSlow'], [9, 'speedNormal'], [16, 'speedFast']] as const

/** Weight and time for a model that has not been sliced. */
export function fromGeometry(m: ModelInfo, filament: FilamentType): Partial<SubPiece> {
  const { grams, seconds } = estimate(m, FILAMENTS[filament][1])
  return { printWeight: Math.round(grams * 10) / 10, ...toTime(seconds) }
}
export function toTime(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60))
  return { printTimeHours: Math.floor(minutes / 60), printTimeMinutes: minutes % 60 }
}

export function PieceEditor({ pieces, piece, busy, onOpen, bed, lit }: {
  pieces: SubPiece[]; piece: SubPiece; busy: string | null; onOpen: () => void
  bed: [number, number, number]; lit: BandId | undefined
}) {
  const { t, currency, number } = useI18n()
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

  const size = piece.model?.size
  const fits = !size || (size[2] <= bed[2] && Math.min(size[0], size[1]) <= Math.min(bed[0], bed[1]) && Math.max(size[0], size[1]) <= Math.max(bed[0], bed[1]))

  return (
    <>
      {pieces.length > 1 && <div className="pieces" role="group" aria-label={t('pieces')}>
        {pieces.map((p, i) => (
          <button key={p.id} type="button" aria-pressed={p.id === piece.id} onClick={() => setState({ activePiece: p.id })}>
            <i style={{ background: p.color }} />{name(p, i)}{p.quantity > 1 && <em>×{p.quantity}</em>}
          </button>
        ))}
      </div>}

      {piece.model ? (
        <section className="model">
          <div className="about">
            <Icon name="file" />
            <h3>{piece.model.file}</h3>
            {size && size[2] > 0 && <p><b>{t('size', number(size[0]), number(size[1]), number(size[2]))}</b>. {fits ? t('fits') : <b className="warn">{t('noFit', ...bed)}</b>}</p>}
            <p>{t(piece.model.sliced ? 'fromSlicer' : piece.model.profile ? 'fromProfile' : 'fromEstimate')}</p>
            {!piece.model.closed && <p className="warn">{t('holes')}</p>}
          </div>
          <div className="actions">
            <button type="button" className="button line" disabled={!!busy} onClick={onOpen}>{busy ? t('reading', busy) : t('openOther')}</button>
            <button type="button" className="quiet" onClick={() => set({ model: null })}>{t('forget')}</button>
          </div>
          {estimated && (
            <div className="grid three">
              <NumberField label={t('infill')} unit="%" max={100} step={5} value={piece.model.infill} onChange={(infill) => setModel({ infill })} />
              <NumberField label={t('walls')} integer max={100} value={piece.model.walls} onChange={(walls) => setModel({ walls })} />
              <SelectField label={t('speed')} value={String(piece.model.flow)} onChange={(flow) => setModel({ flow: Number(flow) })}>
                {piece.model.profile > 0 && <option value={piece.model.profile}>{t('speedFile')}</option>}
                {SPEEDS.filter(([flow]) => flow !== piece.model!.profile).map(([flow, label]) => <option key={flow} value={flow}>{t(label)}</option>)}
              </SelectField>
            </div>
          )}
        </section>
      ) : (
        <button type="button" className="dropzone" disabled={!!busy} onClick={onOpen}>
          <Icon name="file" /><b>{busy ? t('reading', busy) : t('openModel')}</b><span>{t('dropHint')}</span>
        </button>
      )}

      <div className="tiles">
        <Tile icon="spool" tone="material" title={t('material')} lit={lit === 'material'}>
          <div className="grid">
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
            <NumberField label={t('weight')} unit="g" value={piece.printWeight} onChange={(printWeight) => set({ printWeight })} />
            <NumberField label={t('waste')} unit="%" max={500} value={piece.wastePercentage} onChange={(wastePercentage) => set({ wastePercentage })} />
          </div>
        </Tile>
        <Tile icon="clock" tone="machine" title={t('time')} lit={lit === 'machine'}>
          <div className="grid">
            <NumberField label={t('hours')} unit="h" value={piece.printTimeHours} onChange={(printTimeHours) => set({ printTimeHours })} />
            <NumberField label={t('minutes')} unit="min" integer max={59} step={5} value={piece.printTimeMinutes} onChange={(printTimeMinutes) => set({ printTimeMinutes })} />
          </div>
        </Tile>
        <Tile icon="cube" title={t('job1')}>
          <div className="grid">
            <TextField className="wide" label={t('name')} value={piece.name} placeholder={t('piece', pieces.indexOf(piece) + 1)} onChange={(v) => set({ name: v })} />
            <NumberField label={t('quantity')} integer min={1} max={1e5} value={piece.quantity} onChange={(quantity) => set({ quantity })} />
            <div className="field">
              <label htmlFor="piece-color">{t('color')}</label>
              <input id="piece-color" type="color" value={piece.color} onChange={(e) => set({ color: e.target.value })} />
            </div>
          </div>
        </Tile>
        <Tile icon="brush" tone="labour" title={t('postProcess')} hint={t('postHint')} fold filled={piece.postProcesses.length > 0} lit={lit === 'labour'}>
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
        </Tile>
        <Tile icon="pencil" tone="labour" title={t('design')} hint={t('designHint')} fold filled={piece.designTimeMinutes > 0} lit={lit === 'labour'}>
          <div className="grid">
            <NumberField label={t('designTime')} unit="min" step={15} value={piece.designTimeMinutes} onChange={(designTimeMinutes) => set({ designTimeMinutes })} />
            <NumberField label={t('rate')} unit={`${currency}/h`} value={piece.designHourlyRate} onChange={(designHourlyRate) => set({ designHourlyRate })} />
          </div>
        </Tile>
        <Tile icon="puzzle" tone="overhead" title={t('extras')} hint={t('extrasHint')} fold filled={piece.extraExpenses.length > 0} lit={lit === 'overhead'}>
          <ExpenseList addLabel={t('addExtra')} items={piece.extraExpenses} onChange={(extraExpenses) => set({ extraExpenses })} />
        </Tile>
      </div>

      <div className="actions more">
        <button type="button" className="button line" onClick={() => addPiece()}><Icon name="plus" />{t('addPiece')}</button>
        <button type="button" className="quiet" onClick={() => addPiece(piece)}>{t('duplicate')}</button>
        {pieces.length > 1 && (
          <button type="button" className="quiet" onClick={() => undoable(t('pieceRemoved'), ['project', 'activePiece'], () => removePiece(piece.id))}>{t('removePiece')}</button>
        )}
      </div>
    </>
  )
}
