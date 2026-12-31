import { useSyncExternalStore } from 'react'
import { FIXED, PAGE } from './page'
import {
  isObject, list, newId, oneOf, sanitizePiece, sanitizePrinter, sanitizeProject, sanitizeSale, sanitizeSaved, text,
} from './sanitize'
import type { Locale, PrinterProfile, Project, ProjectParams, Sale, SavedProject, SubPiece } from './types'

export interface State {
  project: Project
  activePiece: string
  projects: SavedProject[]
  sales: Sale[]
  printers: PrinterProfile[]
  maker: string
  locale: Locale
  theme: 'light' | 'dark'
}

const KEY = 'dcalc:v10'
const LOCALES = ['es', 'en', 'eu', 'zh'] as const

export function sanitizeState(v: unknown): State {
  const o = isObject(v) ? v : {}
  const project = sanitizeProject(o.project)
  const wanted = text(o.activePiece)
  return {
    project,
    activePiece: project.subPieces.some((p) => p.id === wanted) ? wanted : project.subPieces[0]!.id,
    projects: list(o.projects, 500, sanitizeSaved),
    sales: list(o.sales, 5000, sanitizeSale),
    printers: list(o.printers, 100, sanitizePrinter),
    maker: text(o.maker),
    locale: FIXED ? PAGE : oneOf(o.locale, LOCALES, PAGE),
    theme: oneOf(o.theme, ['light', 'dark'], 'light'),
  }
}

function read(): State {
  try {
    return sanitizeState(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return sanitizeState(null)
  }
}

/** The language chosen on an earlier visit, if any. */
export function chosenLocale(): Locale | null {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')?.locale
    return LOCALES.find((l) => l === saved) ?? null
  } catch {
    return null
  }
}

let state = read()
const listeners = new Set<() => void>()
let timer = 0
let onSaveError = () => {}
export const whenSaveFails = (fn: () => void) => { onSaveError = fn }

function flush() {
  if (!timer) return
  clearTimeout(timer)
  timer = 0
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    onSaveError()
  }
}
function publish(next: State) {
  state = next
  listeners.forEach((fn) => fn())
}
export const getState = () => state
export function setState(change: Partial<State>) {
  publish({ ...state, ...change })
  clearTimeout(timer)
  timer = window.setTimeout(flush, 250)
}

addEventListener('pagehide', flush)
document.addEventListener('visibilitychange', () => document.hidden && flush())
// Another tab saved: follow it instead of overwriting its work.
addEventListener('storage', (e) => e.key === KEY && publish(read()))

export const useStore = <T,>(pick: (s: State) => T): T =>
  useSyncExternalStore((fn) => (listeners.add(fn), () => listeners.delete(fn)), () => pick(state))

// ─── Actions ───
export const patchProject = (change: Partial<Project>) => setState({ project: { ...state.project, ...change } })
export const patchParams = (change: Partial<ProjectParams>) =>
  patchProject({ params: { ...state.project.params, ...change } })
export const patchPiece = (id: string, change: Partial<SubPiece>) =>
  patchProject({ subPieces: state.project.subPieces.map((p) => (p.id === id ? { ...p, ...change } : p)) })

export function addPiece(from?: SubPiece) {
  const piece = sanitizePiece(from ? { ...from, id: '' } : {})
  setState({ project: { ...state.project, subPieces: [...state.project.subPieces, piece] }, activePiece: piece.id })
  return piece.id
}
export function removePiece(id: string) {
  const { subPieces } = state.project
  const at = subPieces.findIndex((p) => p.id === id)
  const rest = subPieces.filter((p) => p.id !== id)
  if (at < 0 || !rest.length) return
  setState({ project: { ...state.project, subPieces: rest }, activePiece: rest[Math.min(at, rest.length - 1)]!.id })
}
/** A blank job that keeps the workshop settings, which rarely change. */
export function newProject() {
  const { params, currency } = state.project
  const project = sanitizeProject({
    currency,
    params: { ...params, extraExpenses: [], shippingCostPerProject: 0 },
  })
  setState({ project, activePiece: project.subPieces[0]!.id })
}
export function saveProject(price: number) {
  const entry = { project: state.project, savedAt: Date.now(), price }
  setState({ projects: [entry, ...state.projects.filter((p) => p.project.id !== state.project.id)] })
}
export function openProject(project: Project) {
  setState({ project, activePiece: project.subPieces[0]!.id })
}

// ─── Backup ───
export function exportBackup() {
  const { project, projects, sales, printers, maker } = state
  return JSON.stringify({ app: 'd-calc', version: 10, project, projects, sales, printers, maker }, null, 2)
}
/** Merges a backup, or opens a single project from version 9. */
export function importBackup(json: string, priceOf: (p: Project) => number) {
  const data: unknown = JSON.parse(json)
  if (!isObject(data)) throw new Error('bad_file')
  if (Array.isArray(data.subPieces)) return openProject(sanitizeProject(data))
  if (data.app !== 'd-calc') throw new Error('bad_file')
  const next = sanitizeState({ ...data, locale: state.locale, theme: state.theme })
  const merge = <T,>(mine: T[], theirs: T[], key: (x: T) => string) => {
    const seen = new Set(mine.map(key))
    return [...mine, ...theirs.filter((x) => !seen.has(key(x)))]
  }
  // The job that was open when the copy was made may never have been saved.
  const loose = isObject(data.project) && !next.projects.some((p) => p.project.id === next.project.id) && next.project.id !== state.project.id
  const theirs = loose ? [{ project: next.project, savedAt: Date.now(), price: priceOf(next.project) }, ...next.projects] : next.projects
  setState({
    projects: merge(state.projects, theirs, (p) => p.project.id),
    sales: merge(state.sales, next.sales, (s) => s.id),
    printers: merge(state.printers, next.printers, (p) => p.id),
    maker: state.maker || next.maker,
  })
}
export { newId }
