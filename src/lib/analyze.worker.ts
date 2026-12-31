import { analyze, loadCore, type FileKind } from './core'

onmessage = async (e: MessageEvent<{ kind: FileKind; blob: Blob }>) => {
  try {
    await loadCore()
    const { analysis, positions } = analyze(e.data.kind, new Uint8Array(await e.data.blob.arrayBuffer()))
    postMessage({ analysis, positions }, { transfer: positions ? [positions.buffer] : [] })
  } catch {
    // Running out of memory aborts the module; the worker is discarded anyway.
    postMessage({ analysis: { error: 'bad_file' }, positions: null })
  }
}
