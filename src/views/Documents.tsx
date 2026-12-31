import { useEffect, useMemo, useState } from 'react'
import { translator } from '../i18n'
import { quote as price } from '../lib/core'
import { formatMoney } from '../lib/currency'
import { decodeQuote, type ClientQuote } from '../lib/share'
import { useStore } from '../lib/store'
import { BANDS, TIERS, type PieceCost } from '../lib/types'
import { Icon3D } from '../three/Icon3D'
import { useI18n } from '../ui/i18n-context'
import { toast } from '../ui/toast'
import { ownQuotes } from './Calculator'

/** What the customer opens. Everything here comes from the link. */
export function QuotePage({ code }: { code: string }) {
  const ui = useI18n()
  const [q, setQuote] = useState<ClientQuote | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    decodeQuote(code).then((x) => live && setQuote(x))
    return () => { live = false }
  }, [code])
  const own = ownQuotes.has(code)
  const locale = q?.locale ?? ui.locale
  useEffect(() => {
    document.documentElement.lang = locale
    return () => { document.documentElement.lang = ui.locale }
  }, [locale, ui.locale])
  if (q === undefined) return <main className="page" />
  if (q === null) return <main className="page"><h1>{ui.t('quoteTitle')}</h1><div className="empty"><Icon3D name="spaghetti" active /><p>{ui.t('badLink')}</p></div></main>
  const t = translator(locale)
  const money = (n: number) => formatMoney(n, q.currency, locale)
  const copy = () => navigator.clipboard.writeText(location.href).then(() => toast(t('linkCopied')), () => toast(t('copyFailed'), { bad: true }))
  return (
    <main className="page">
      <div className="actions no-print">
        {own && <a className="button line" href="#/">{t('back')}</a>}
        {own && <button type="button" className="button ink" onClick={copy}>{t('copyLink')}</button>}
        <button type="button" className="button line" onClick={() => print()}>{t('print')}</button>
        {own && <p>{t('quoteHint')}</p>}
      </div>
      <article className="sheet">
        <header>
          <div>
            <h1>{t('quoteTitle')}</h1>
            <p>{q.name || t('untitled')}</p>
          </div>
          {q.maker && <strong>{q.maker}</strong>}
        </header>
        <div className="scroll">
          <table>
            <thead><tr><th>{t('concept')}</th><th className="n">{t('quantity')}</th><th className="n">{t('unit')}</th><th className="n">{t('amount')}</th></tr></thead>
            <tbody>
              {q.lines.map((l, i) => (
                <tr key={i}><td>{l.name}</td><td className="n">{l.quantity}</td><td className="n">{money(l.net / Math.max(1, l.quantity))}</td><td className="n">{money(l.net)}</td></tr>
              ))}
              {q.shipping > 0 && <tr><td>{t('shipping')}</td><td /><td /><td className="n">{money(q.shipping)}</td></tr>}
            </tbody>
            <tfoot>
              <tr><td colSpan={3}>{t('subtotal')}</td><td className="n">{money(q.net)}</td></tr>
              <tr><td colSpan={3}>{t('taxRate')} ({q.taxRate.toLocaleString(locale)} %)</td><td className="n">{money(q.tax)}</td></tr>
              <tr className="grand"><td colSpan={3}>{t('total')}</td><td className="n">{money(q.total)}</td></tr>
            </tfoot>
          </table>
        </div>
        <footer>{t('validFor', new Date(q.date).toLocaleDateString(locale, { dateStyle: 'long' }))}</footer>
      </article>
    </main>
  )
}

export function CostSheet() {
  const { t, money, number } = useI18n()
  const project = useStore((s) => s.project)
  const quote = useMemo(() => price(project), [project])
  const tier = quote.tiers[TIERS.indexOf(project.selectedTier)]!
  const rows: [string, (c: PieceCost) => number][] = [
    [t('material'), (c) => c.material], [t('depreciation'), (c) => c.depreciation], [t('light'), (c) => c.electricity],
    [t('supervision'), (c) => c.supervision], [t('postProcess'), (c) => c.postProcess], [t('risk'), (c) => c.risk],
    [t('monthly'), (c) => c.overhead], [t('extras'), (c) => c.extras],
  ]
  return (
    <main className="page">
      <div className="actions no-print">
        <a className="button line" href="#/">{t('back')}</a>
        <button type="button" className="button ink" onClick={() => print()}>{t('print')}</button>
        <p>{t('internalOnly')}</p>
      </div>
      <article className="sheet">
        <header><div><h1>{t('costSheet')}</h1><p>{project.name || t('untitled')}, {t(tier.tier)}</p></div></header>
        {quote.pieces.map((c, i) => {
          const p = project.subPieces[i]!
          return (
            <section key={c.id}>
              <h2>{p.name || t('piece', i + 1)} ×{c.quantity}</h2>
              <p>{number(p.printWeight)} g, {number(p.printTimeHours)} h {p.printTimeMinutes} min</p>
              <table>
                <thead><tr><th>{t('concept')}</th><th className="n">{t('perUnit')}</th></tr></thead>
                <tbody>{rows.filter(([, f]) => f(c) > 0).map(([label, f]) => <tr key={label}><td>{label}</td><td className="n">{money(f(c))}</td></tr>)}</tbody>
                <tfoot>
                  <tr><td>{t('unitCost')}</td><td className="n">{money(c.unitCost)}</td></tr>
                  {c.design > 0 && <tr><td>{t('design')}</td><td className="n">{money(c.design)}</td></tr>}
                  <tr className="grand"><td>{t('batchCost')}</td><td className="n">{money(c.totalCost)}</td></tr>
                </tfoot>
              </table>
            </section>
          )
        })}
        <section>
          <h2>{t('whereItGoes')}</h2>
          <table>
            <tbody>{BANDS.map((b) => <tr key={b.id}><td><i style={{ background: b.color }} />{t(b.id)}</td><td className="n">{money(tier.bands[b.id])}</td></tr>)}</tbody>
            <tfoot><tr className="grand"><td>{t('price')}</td><td className="n">{money(tier.price)}</td></tr></tfoot>
          </table>
        </section>
      </article>
    </main>
  )
}
