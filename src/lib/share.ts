/**
 * Customer quotes travel inside the link itself (after the #, which browsers
 * never send to a server) and carry only what the customer should see: no
 * costs, no margin, no workshop data.
 */
import type { CurrencyCode } from './currency'
import { currencyOf, isObject, list, num, oneOf, text } from './sanitize'
import type { Locale, Project, TierQuote } from './types'

export interface ClientQuote {
  maker: string
  name: string
  locale: Locale
  currency: CurrencyCode
  date: number
  lines: { name: string; quantity: number; net: number }[]
  shipping: number
  net: number
  taxRate: number
  tax: number
  total: number
}

const MAX_LINK = 30_000
const MAX_JSON = 200_000

export function clientQuote(project: Project, tier: TierQuote, maker: string, locale: Locale, pieceName: (i: number) => string): ClientQuote {
  return {
    maker, locale, name: project.name, currency: project.currency, date: Date.now(),
    lines: project.subPieces.map((p, i) => ({ name: p.name || pieceName(i), quantity: p.quantity, net: tier.lineNets[i] ?? 0 })),
    shipping: tier.shipping, net: tier.net, taxRate: project.params.taxRate, tax: tier.tax, total: tier.price,
  }
}

async function pump(bytes: Uint8Array<ArrayBuffer>, through: CompressionStream | DecompressionStream, max: number) {
  const parts: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  const reader = new Blob([bytes]).stream().pipeThrough(through).getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return new Uint8Array(await new Blob(parts).arrayBuffer())
    size += value.length
    if (size > max) {
      await reader.cancel()
      throw new Error('too_big')
    }
    parts.push(value as Uint8Array<ArrayBuffer>)
  }
}

export async function encodeQuote(q: ClientQuote): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify([
    1, q.maker, q.name, q.locale, q.currency, q.date, q.lines.map((l) => [l.name, l.quantity, l.net]),
    q.shipping, q.net, q.taxRate, q.tax, q.total,
  ]))
  const packed = await pump(json, new CompressionStream('deflate-raw'), Infinity)
  let binary = ''
  for (const b of packed) binary += String.fromCharCode(b)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

export async function decodeQuote(code: string): Promise<ClientQuote | null> {
  try {
    if (code.length > MAX_LINK) return null
    const packed = Uint8Array.from(atob(code.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
    const json: unknown = JSON.parse(new TextDecoder().decode(await pump(packed, new DecompressionStream('deflate-raw'), MAX_JSON)))
    if (!Array.isArray(json) || json[0] !== 1 || isObject(json)) return null
    return {
      maker: text(json[1]), name: text(json[2]), locale: oneOf(json[3], ['es', 'en', 'eu', 'zh'], 'es'),
      currency: currencyOf(json[4]), date: num(json[5], 0, 0, 8.64e15),
      lines: list(json[6], 200, (l) => {
        const a = Array.isArray(l) ? l : []
        return { name: text(a[0]), quantity: num(a[1], 1), net: num(a[2]) }
      }),
      shipping: num(json[7]), net: num(json[8]), taxRate: num(json[9]), tax: num(json[10]), total: num(json[11]),
    }
  } catch {
    return null
  }
}
