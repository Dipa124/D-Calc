import { useSyncExternalStore } from 'react'
import { getState, setState, type State } from '../lib/store'
import { Icon } from './Icon'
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
