import { useState, type ReactNode } from 'react'
import type { BandId } from '../lib/types'
import { Icon, type IconName } from './Icon'

/** A group of fields. The ones few jobs need stay folded until asked for or filled in. */
export function Tile({ icon, tone, title, hint, lit, fold, filled = false, children }: {
  icon: IconName; tone?: BandId; title: string; hint?: string; lit?: boolean; fold?: boolean; filled?: boolean; children: ReactNode
}) {
  const [open] = useState(filled)
  const className = lit ? 'tile lit' : 'tile'
  const name = <h3><i className="chip"><Icon name={icon} /></i>{title}</h3>
  if (fold) {
    return (
      <details data-band={tone} className={className} open={open}>
        <summary>{name}{hint && <p>{hint}</p>}</summary>
        <div>{children}</div>
      </details>
    )
  }
  return (
    <section data-band={tone} className={className}>
      <header>{name}{hint && <p>{hint}</p>}</header>
      <div>{children}</div>
    </section>
  )
}
