import type { Analysis, FileKind } from './core'

const MAX_BYTES = 200 * 1024 * 1024
const EDGE = 512 * 1024

/** Reads a model in a worker, so a big file never freezes the page. */
export async function openModel(file: File): Promise<{ analysis: Analysis; positions: Float32Array | null }> {
  const fail = (error: string) => ({ analysis: { error }, positions: null })
  const name = file.name.toLowerCase()
  const kind: FileKind | null = name.endsWith('.stl') ? 0 : name.endsWith('.3mf') ? 1 : /\.(gcode|gco|g)$/.test(name) ? 2 : null
  if (kind === null) return fail('unsupported')
  if (kind !== 2 && file.size > MAX_BYTES) return fail('too_big')
  // Slicers write their summary at the start or the end of the G-code.
  const blob = kind === 2 && file.size > EDGE * 2
    ? new Blob([file.slice(0, EDGE), '\n', file.slice(-EDGE)])
    : file
  const worker = new Worker(new URL('./analyze.worker.ts', import.meta.url), { type: 'module' })
  try {
    return await new Promise((resolve) => {
      worker.onmessage = (e) => resolve(e.data)
      worker.onerror = () => resolve(fail('bad_file'))
      worker.postMessage({ kind, blob })
    })
  } finally {
    worker.terminate()
  }
}
