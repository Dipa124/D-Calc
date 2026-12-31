import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { MESSAGES } from '../src/i18n'
import { analyze, loadCore, quote } from '../src/lib/core'
import { sanitizePiece, sanitizeProject } from '../src/lib/sanitize'
import { familyOf } from '../src/lib/types'
import { clientQuote, decodeQuote, encodeQuote } from '../src/lib/share'

vi.mock('../src/ui/i18n-context', () => ({}))
vi.mock('../src/ui/toast', () => ({}))
vi.mock('../src/lib/store', () => ({}))
import { parseNumber } from '../src/ui/fields'

beforeAll(() => loadCore(readFileSync('src/wasm/dcalc_core.wasm')))

describe('core through WebAssembly', () => {
  it('prices a project, and the bands add up to the price', () => {
    const project = sanitizeProject({ currency: 'EUR', params: { priceRounding: '0.99', commissionPercentage: 6.5 } })
    for (const t of quote(project).tiers) {
      expect(Object.values(t.bands).reduce((a, b) => a + b)).toBeCloseTo(t.price, 6)
      expect(t.price.toFixed(2)).toMatch(/\.99$/)
    }
  })
  it('survives many calls without leaking or going stale', () => {
    const project = sanitizeProject({})
    const first = JSON.stringify(quote(project))
    for (let i = 0; i < 2000; i++) quote(project)
    expect(JSON.stringify(quote(project))).toBe(first)
  })
  it('reports damaged files instead of crashing', () => {
    for (const kind of [0, 1, 2] as const) {
      expect(analyze(kind, new Uint8Array([1, 2, 3])).analysis.error).toBeTruthy()
      expect(analyze(kind, new Uint8Array()).analysis.error).toBeTruthy()
    }
  })
})

describe('untrusted data', () => {
  it('turns anything into a valid project', () => {
    for (const bad of [null, 7, 'x', [], { subPieces: 'no', params: [] }, { subPieces: [null, { quantity: -3, color: 'red;}' }] }]) {
      const p = sanitizeProject(bad)
      expect(p.subPieces.length).toBeGreaterThan(0)
      expect(quote(p).tiers).toHaveLength(4)
    }
    expect(sanitizePiece({ quantity: -3, color: 'url(x)', printWeight: NaN })).toMatchObject({ quantity: 1, color: '#e76624', printWeight: 50 })
  })
  it('opens version 9 projects', () => {
    const p = sanitizeProject({ name: 'Old', subPieces: [{ id: 'sp_1', printWeight: 120, filamentType: 'PETG' }], params: { monthlyExpenses: [{ id: 'e', amount: 30 }] } })
    expect(p.subPieces[0]).toMatchObject({ printWeight: 120, filamentType: 'PETG' })
    expect(p.params.monthlyExpenses[0]!.price).toBe(30)
  })
})

describe('customer link', () => {
  const project = sanitizeProject({ name: 'Ñandú 龍', currency: 'EUR', subPieces: [{ quantity: 3 }, { name: 'B' }] })
  it('round-trips and never carries costs', async () => {
    const q = clientQuote(project, quote(project).tiers[1]!, 'Taller', 'es', (i) => `Pieza ${i + 1}`)
    const code = await encodeQuote(q)
    expect(code).toMatch(/^[\w-]+$/)
    expect(await decodeQuote(code)).toEqual(q)
    expect(Object.keys(q)).not.toEqual(expect.arrayContaining(['profit']))
    expect(q.lines.reduce((a, l) => a + l.net, 0) + q.shipping).toBeCloseTo(q.net, 6)
  })
  it('rejects damaged links', async () => {
    for (const bad of ['', '%%%', 'AAAA', 'x'.repeat(40_000)]) expect(await decodeQuote(bad)).toBeNull()
  })
})

it('knows the family of every filament slicers name', () => {
  expect(['PLA', 'PLA Silk', 'PLA+', 'PETG-CF', 'PETG HF', 'TPU 95A', 'PA6-GF', 'PA', 'PCTG', 'PC', 'ASA', 'raro'].map(familyOf))
    .toEqual(['PLA', 'PLA', 'PLA+', 'CarbonFiber', 'PETG', 'TPU', 'CarbonFiber', 'Nylon', 'PETG', 'PC', 'ASA', 'Custom'])
})

it('reads numbers as people write them', () => {
  expect(['0,15', '0.15', '1.234,50', '1,234.50', ' 12 ', '.5'].map(parseNumber)).toEqual([0.15, 0.15, 1234.5, 1234.5, 12, 0.5])
  expect(['', 'a', '1,', '-'].map(parseNumber)).toEqual([null, null, 1, null])
})

it('has every text, with the same placeholders, in every language', () => {
  const marks = (s: string) => [...s.matchAll(/\{\d\}/g)].map((m) => m[0]).sort().join()
  for (const [code, messages] of Object.entries(MESSAGES)) {
    for (const [key, value] of Object.entries(messages)) {
      expect(value.trim(), `${code}.${key}`).not.toBe('')
      expect(marks(value), `${code}.${key}`).toBe(marks(MESSAGES.es[key as keyof typeof MESSAGES.es]))
    }
  }
})
