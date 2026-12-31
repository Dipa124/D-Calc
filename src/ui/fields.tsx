import { useId, useState, type CSSProperties, type ReactNode } from 'react'
import { newId } from '../lib/store'
import type { Expense } from '../lib/types'
import { useI18n } from './i18n-context'
import { Icon, type IconName } from './Icon'

/** Accepts "0,15", "0.15" and "1.234,50"; null while it is not a number yet. */
export function parseNumber(raw: string): number | null {
  let s = raw.replace(/[\s'’]/g, '')
  const comma = s.lastIndexOf(',')
  const dot = s.lastIndexOf('.')
  if (comma >= 0 && dot >= 0) s = comma > dot ? s.replaceAll('.', '') : s.replaceAll(',', '')
  s = s.replace(',', '.')
  return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null
}

interface NumberFieldProps {
  label: string
  value: number
  onChange: (v: number) => void
  unit?: string
  hint?: string
  min?: number
  max?: number
  step?: number
  integer?: boolean
  className?: string
}
export function NumberField({ label, value, onChange, unit, hint, min = 0, max = 1e7, step = 1, integer, className = '' }: NumberFieldProps) {
  const id = useId()
  const { locale } = useI18n()
  const [draft, setDraft] = useState<string | null>(null)
  const show = (n: number) => {
    const s = String(Math.round(n * 1e4) / 1e4)
    return locale === 'es' || locale === 'eu' ? s.replace('.', ',') : s
  }
  const commit = (n: number) => onChange(Math.min(max, Math.max(min, integer ? Math.floor(n) : n)))
  const nudge = (by: number) => {
    setDraft(null)
    commit(Math.round((value + by) * 1e4) / 1e4)
  }
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      <div className="well">
        <input
          id={id}
          inputMode={integer ? 'numeric' : 'decimal'}
          autoComplete="off"
          aria-describedby={unit || hint ? `${id}-d` : undefined}
          value={draft ?? show(value)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setDraft(e.target.value)
            const n = e.target.value.trim() === '' ? min : parseNumber(e.target.value)
            if (n !== null) commit(n)
          }}
          onBlur={() => setDraft(null)}
          onKeyDown={(e) => {
            const by = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0
            if (!by) return
            e.preventDefault()
            nudge(e.shiftKey ? by * 10 : by)
          }}
        />
        {unit && <span className="unit" aria-hidden="true">{unit}</span>}
      </div>
      {hint && <small>{hint}</small>}
      {(unit || hint) && <span id={`${id}-d`} hidden>{[unit, hint].filter(Boolean).join('. ')}</span>}
    </div>
  )
}

export function TextField({ label, value, onChange, placeholder, hint, className = '' }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; hint?: string; className?: string
}) {
  const id = useId()
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      <div className="well">
        <input id={id} value={value} maxLength={120} placeholder={placeholder} autoComplete="off" onChange={(e) => onChange(e.target.value)} />
      </div>
      {hint && <small>{hint}</small>}
    </div>
  )
}

export function SelectField({ label, value, onChange, children, hint, className = '' }: {
  label: string; value: string; onChange: (v: string) => void; children: ReactNode; hint?: string; className?: string
}) {
  const id = useId()
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      <div className="well select">
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>{children}</select>
      </div>
      {hint && <small>{hint}</small>}
    </div>
  )
}

export interface Option<T extends string> { value: T; label: string; detail?: string; icon?: IconName }
/** One choice out of a few, always visible. */
export function Choice<T extends string>({ legend, options, value, onChange, className = '' }: {
  legend: string; options: Option<T>[]; value: T; onChange: (v: T) => void; className?: string
}) {
  const name = useId()
  return (
    <fieldset className={`choice ${className}`}>
      <legend>{legend}</legend>
      <div className="options" style={{ '--at': options.findIndex((o) => o.value === value) } as CSSProperties}>
        {options.map((o) => (
          <label key={o.value} data-option={o.value}>
            <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span>{o.icon && <Icon name={o.icon} />}{o.label}{o.detail && <b>{o.detail}</b>}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function ExpenseList({ addLabel, items, onChange }: {
  addLabel: string; items: Expense[]; onChange: (items: Expense[]) => void
}) {
  const { t, currency } = useI18n()
  const patch = (id: string, change: Partial<Expense>) => onChange(items.map((x) => (x.id === id ? { ...x, ...change } : x)))
  return (
    <>
      {items.map((x) => (
        <div key={x.id} className="row expense">
          <TextField label={t('concept')} value={x.description} onChange={(description) => patch(x.id, { description })} />
          <NumberField label={t('amount')} unit={currency} step={0.5} value={x.price} onChange={(price) => patch(x.id, { price })} />
          <RemoveButton label={`${t('remove')}: ${x.description || t('concept')}`} onClick={() => onChange(items.filter((y) => y.id !== x.id))} />
        </div>
      ))}
      <button type="button" className="quiet" onClick={() => onChange([...items, { id: newId(), description: '', price: 0 }])}>
        <Icon name="plus" />{addLabel}
      </button>
    </>
  )
}

export const RemoveButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" className="icon remove" aria-label={label} title={label} onClick={onClick}><Icon name="trash" /></button>
)
