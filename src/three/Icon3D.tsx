import { useEffect, useRef } from 'react'
import type { ToyName } from './objects'

type Handle = { poke(): void; hold(on: boolean): void; dispose(): void }
/** Decorative on purpose: the text next to it always says the same thing. */
export function Icon3D({ name, model, color = '#ff5a1f', active, pulse, className = '' }: {
  name?: ToyName; model?: Float32Array; color?: string; active?: boolean; pulse?: unknown; className?: string
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const icon = useRef<Handle>(null)
  useEffect(() => {
    let gone = false
    import('./engine').then(({ mountIcon }) => {
      if (!gone) icon.current = mountIcon(canvas.current!, model ? { positions: model, color } : name!)
    }).catch(() => { /* No WebGL: the page reads the same without it. */ })
    return () => {
      gone = true
      icon.current?.dispose()
      icon.current = null
    }
  }, [name, model, color])
  useEffect(() => icon.current?.hold(!!active), [active])
  useEffect(() => icon.current?.poke(), [pulse])
  return <canvas ref={canvas} className={`toy ${className}`} aria-hidden="true" onPointerEnter={() => icon.current?.poke()} />
}
