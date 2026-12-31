/** Bridge to the Rust core running as WebAssembly. */
import { CURRENCIES } from './currency'
import type { ModelInfo, Project, Quote } from './types'
import wasmUrl from '../wasm/dcalc_core.wasm?url'

interface Exports {
  memory: WebAssembly.Memory
  alloc(len: number): number
  quote(ptr: number, len: number): number
  analyze(kind: number, ptr: number, len: number): number
  out_ptr(): number
  positions_ptr(): number
  positions_len(): number
  estimate(ptr: number, len: number): number
}
export interface Analysis {
  mesh?: { volume: number; flat: number; side: number; size: [number, number, number]; triangles: number; holes: number; closed: boolean }
  settings?: Partial<Record<'filament' | 'color', string | null> & Record<'cost' | 'infill' | 'walls' | 'layer' | 'skin' | 'flow', number | null>>
  sliced?: { grams: number; seconds: number; filament: string | null }
  error?: string
}
export type FileKind = 0 | 1 | 2

let core: Exports

export async function loadCore(source: string | BufferSource = wasmUrl) {
  if (core) return
  const bytes = typeof source === 'string' ? await (await fetch(source)).arrayBuffer() : source
  const { instance } = await WebAssembly.instantiate(bytes)
  core = instance.exports as unknown as Exports
}

function send(bytes: Uint8Array) {
  // alloc may grow the memory, so the view is created afterwards.
  const ptr = core.alloc(bytes.length)
  new Uint8Array(core.memory.buffer, ptr, bytes.length).set(bytes)
  return ptr
}
function receive<T>(len: number): T {
  return JSON.parse(new TextDecoder().decode(new Uint8Array(core.memory.buffer, core.out_ptr(), len))) as T
}

export function quote(project: Project): Quote {
  const input = new TextEncoder().encode(
    JSON.stringify({ ...project, decimals: CURRENCIES[project.currency].decimals }),
  )
  const result = receive<Quote & { error?: string }>(core.quote(send(input), input.length))
  if (result.error) throw new Error(result.error)
  return result
}

export const chosen = (project: Project, q: Quote) => q.tiers.find((t) => t.tier === project.selectedTier) ?? q.tiers[1]!

export function analyze(kind: FileKind, bytes: Uint8Array): { analysis: Analysis; positions: Float32Array | null } {
  const analysis = receive<Analysis>(core.analyze(kind, send(bytes), bytes.length))
  const n = core.positions_len()
  const positions = n ? new Float32Array(core.memory.buffer, core.positions_ptr(), n).slice() : null
  return { analysis, positions }
}

/** Weight and time of a model that has not been sliced, for a filament of this density. */
export function estimate(m: ModelInfo, density: number): { grams: number; seconds: number } {
  const input = new TextEncoder().encode(JSON.stringify({ ...m, height: m.size[2], density }))
  return receive(core.estimate(send(input), input.length))
}
