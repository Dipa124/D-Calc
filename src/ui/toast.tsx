import { useSyncExternalStore } from 'react'
import { getState, setState, type State } from '../lib/store'
import { useI18n } from './i18n-context'

interface Toast { id: number; message: string; undo?: () => void; bad?: boolean }
let toasts: Toast[] = []
let next = 1
const listeners = new Set<() => void>()
const publish = (list: Toast[]) => {
  toasts = list
  listeners.forEach((fn) => fn())
}
const dismiss = (id: number) => publish(toasts.filter((t) => t.id !== id))

export function toast(message: string, options: { undo?: () => void; bad?: boolean } = {}) {
  const id = next++
  publish([...toasts.slice(-2), { id, message, ...options }])
  setTimeout(() => dismiss(id), options.undo || options.bad ? 9000 : 4000)
}
/** Acts at once and offers to put back only the parts of the state it touched. */
export function undoable(message: string, keys: (keyof State)[], act: () => void) {
  const before = getState()
  act()
  toast(message, { undo: () => setState(Object.fromEntries(keys.map((k) => [k, before[k]]))) })
}

export function Toasts() {
  const list = useSyncExternalStore((fn) => (listeners.add(fn), () => listeners.delete(fn)), () => toasts)
  const { t } = useI18n()
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((x) => (
        <div key={x.id} className={x.bad ? 'toast bad' : 'toast'}>
          <span>{x.message}</span>
          {x.undo && <button type="button" onClick={() => { x.undo!(); dismiss(x.id) }}>{t('undo')}</button>}
          <button type="button" className="icon" aria-label={t('close')} onClick={() => dismiss(x.id)}><Icon name="close" /></button>
        </div>
      ))}
    </div>
  )
}

const PATHS = {
  close: 'M5 5l10 10M15 5L5 15',
  plus: 'M10 4v12M4 10h12',
  copy: 'M7 7h9v9H7zM4 13V4h9',
  trash: 'M4 6h12M8 6V4h4v2M6 6l1 10h6l1-10',
  sun: 'M10 6.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM10 1.5v2M10 16.5v2M1.5 10h2M16.5 10h2M4 4l1.4 1.4M14.6 14.6L16 16M16 4l-1.4 1.4M5.4 14.6L4 16',
  moon: 'M16 12.5A7 7 0 017.5 4a6.5 6.5 0 108.500 8.500z',
  file: 'M11 2.500H5v15h10V6.500zM11 2.500v4h4',
} as const
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
)
