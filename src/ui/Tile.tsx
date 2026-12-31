import { useState, type ReactNode } from 'react'
import type { BandId } from '../lib/types'

/** A group of fields. The ones few jobs need stay folded until asked for or filled in. */
export function Tile({ tone, title, hint, lit, fold, filled = false, children }: {
  tone?: BandId; title: string; hint?: string; lit?: boolean; fold?: boolean; filled?: boolean; children: ReactNode
}) {
  const [open] = useState(filled)
  const className = lit ? 'tile lit' : 'tile'
  if (fold) {
    return (
      <details data-band={tone} className={className} open={open}>
        <summary><h3>{title}</h3>{hint && <p>{hint}</p>}</summary>
        <div>{children}</div>
      </details>
    )
  }
  return (
    <section data-band={tone} className={className}>
      <header><h3>{title}</h3>{hint && <p>{hint}</p>}</header>
      <div>{children}</div>
    </section>
  )
}
