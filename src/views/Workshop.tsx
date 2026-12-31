import { getPrintersByBrand } from '../lib/printers'
import { getState, newId, patchParams, patchProject, setState } from '../lib/store'
import { ROUNDINGS, SALE_TYPES, type PrinterProfile, type Project, type ProjectParams, type Rounding } from '../lib/types'
import { CURRENCIES } from '../lib/currency'
import { Choice, ExpenseList, NumberField, SelectField, TextField } from '../ui/fields'
import { useI18n } from '../ui/i18n-context'
import { toast, undoable } from '../ui/toast'
import { useStore } from '../lib/store'

export const BRANDS = Object.entries(getPrintersByBrand())
const CATALOGUE: PrinterProfile[] = BRANDS.flatMap(([, models]) => models.map((m) => {
  const bed = m.buildVolume.match(/\d+(\.\d+)?/g)?.map(Number) ?? []
  return {
    id: m.id, name: m.fullName, price: m.price, watts: m.powerConsumptionWatts, failureRate: m.failureRate,
    bed: [bed[0] || 220, bed[1] || 220, bed[2] || 250],
  }
}))
const GENERIC: [number, number, number] = [220, 220, 250]
const find = (id: string, mine: PrinterProfile[]) => mine.find((p) => p.id === id) ?? CATALOGUE.find((p) => p.id === id)
export const bedOf = (id: string, mine: PrinterProfile[]) => {
  const bed = find(id, mine)?.bed
  return bed && bed.every((n) => n > 0) ? bed : GENERIC
}

export function WorkshopForm({ params }: { params: ProjectParams }) {
  const { t, currency } = useI18n()
  const mine = useStore((s) => s.printers)
  const own = mine.find((p) => p.id === params.printerProfileId)
  const known = find(params.printerProfileId, mine)
  const field = (key: { [K in keyof ProjectParams]: ProjectParams[K] extends number ? K : never }[keyof ProjectParams]) => ({
    value: params[key], onChange: (v: number) => patchParams({ [key]: v }),
  })
  return (
    <>
      <div className="grid">
        <SelectField className="wide" label={t('printer')} value={known ? params.printerProfileId : 'custom'} onChange={(id) => {
          const p = find(id, mine)
          patchParams(p
            ? { printerProfileId: id, printerCost: p.price, powerConsumptionWatts: p.watts, failureRate: p.failureRate }
            : { printerProfileId: 'custom' })
        }}>
          <option value="custom">{t('otherPrinter')}</option>
          {mine.length > 0 && <optgroup label={t('myPrinters')}>{mine.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}
          {BRANDS.map(([brand, models]) => (
            <optgroup key={brand} label={brand}>{models.map((m) => <option key={m.id} value={m.id}>{m.fullName}</option>)}</optgroup>
          ))}
        </SelectField>
        {own && (
          <TextField className="wide" label={t('printerName')} value={own.name} onChange={(name) =>
            setState({ printers: mine.map((p) => (p.id === own.id ? { ...p, name } : p)) })} />
        )}
        <NumberField label={t('printerPrice')} unit={currency} step={10} {...field('printerCost')} />
        <NumberField label={t('accessories')} unit={currency} step={10} {...field('additionalInitialCost')} />
        <NumberField label={t('payback')} unit={t('months')} integer min={1} max={600} {...field('amortizationMonths')} />
        <NumberField label={t('dailyUse')} unit="h" min={0.1} max={24} {...field('dailyUsageHours')} />
        <NumberField label={t('maintenance')} unit={`${currency}/${t('months')}`} {...field('monthlyMaintenanceCost')} />
        <NumberField label={t('power')} unit="W" step={10} {...field('powerConsumptionWatts')} />
        <NumberField label={t('electricity')} unit={`${currency}/kWh`} step={0.01} {...field('electricityCostPerKWh')} />
        <NumberField label={t('failure')} unit="%" max={100} {...field('failureRate')} />
        <NumberField label={t('buffer')} hint={t('bufferHint')} unit="×" min={1} max={10} step={0.1} {...field('bufferFactor')} />
        <NumberField label={t('supervision')} hint={t('supervisionHint')} unit={`${currency}/h`} {...field('supervisionCostPerHour')} />
      </div>
      <div className="actions">
        {own ? (
          <button type="button" className="quiet danger" onClick={() => undoable(t('printerRemoved'), ['printers', 'project'], () => {
            setState({ printers: mine.filter((p) => p.id !== own.id) })
            patchParams({ printerProfileId: 'custom' })
          })}>{t('removePrinter')}</button>
        ) : (
          <button type="button" className="quiet" onClick={() => {
            const p: PrinterProfile = {
              id: newId(), name: known?.name ?? t('printer'), price: params.printerCost, watts: params.powerConsumptionWatts,
              failureRate: params.failureRate, bed: bedOf(params.printerProfileId, mine),
            }
            setState({ printers: [...getState().printers, p] })
            patchParams({ printerProfileId: p.id })
            toast(t('printerSaved'))
          }}>{t('savePrinter')}</button>
        )}
      </div>
      <ExpenseList title={t('monthly')} hint={t('monthlyHint')} addLabel={t('addMonthly')} items={params.monthlyExpenses} onChange={(monthlyExpenses) => patchParams({ monthlyExpenses })} />
    </>
  )
}

const ROUND_KEYS = { none: 'roundNone', '0.99': 'round99', '0.50': 'round50', '1.00': 'round1' } as const

export function SellingForm({ project }: { project: Project }) {
  const { t, currency } = useI18n()
  const maker = useStore((s) => s.maker)
  const { params } = project
  return (
    <>
      <Choice legend={t('saleType')} value={project.saleType} onChange={(saleType) => patchProject({ saleType })}
        options={SALE_TYPES.map((value) => ({ value, label: t(value) }))} />
      <div className="grid">
        {project.saleType === 'custom' && (
          <NumberField label={t('multiplier')} unit="×" max={100} step={0.1} value={project.customMultiplier} onChange={(customMultiplier) => patchProject({ customMultiplier })} />
        )}
        <NumberField label={t('taxRate')} unit="%" max={100} value={params.taxRate} onChange={(taxRate) => patchParams({ taxRate })} />
        <NumberField label={t('packaging')} unit={currency} step={0.1} value={params.packagingCostPerProject} onChange={(packagingCostPerProject) => patchParams({ packagingCostPerProject })} />
        <NumberField label={t('shipping')} unit={currency} step={0.5} value={params.shippingCostPerProject} onChange={(shippingCostPerProject) => patchParams({ shippingCostPerProject })} />
        <NumberField label={t('minimum')} unit={currency} value={params.minimumOrderPrice} onChange={(minimumOrderPrice) => patchParams({ minimumOrderPrice })} />
        <NumberField label={t('fee')} hint={t('feeHint')} unit="%" max={60} step={0.5} value={params.commissionPercentage} onChange={(commissionPercentage) => patchParams({ commissionPercentage })} />
        <NumberField label={t('feeFixed')} unit={currency} step={0.1} value={params.commissionFixed} onChange={(commissionFixed) => patchParams({ commissionFixed })} />
        {CURRENCIES[currency].decimals > 0 && (
          <SelectField className="wide" label={t('rounding')} hint={t('roundHint')} value={params.priceRounding} onChange={(v) => patchParams({ priceRounding: v as Rounding })}>
            {ROUNDINGS.map((r) => <option key={r} value={r}>{t(ROUND_KEYS[r])}</option>)}
          </SelectField>
        )}
        <TextField className="wide" label={t('maker')} hint={t('makerHint')} value={maker} onChange={(v) => setState({ maker: v })} />
      </div>
      <ExpenseList title={t('jobExtras')} addLabel={t('addExtra')} items={params.extraExpenses} onChange={(extraExpenses) => patchParams({ extraExpenses })} />
    </>
  )
}
