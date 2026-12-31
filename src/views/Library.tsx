import { useRef, useState } from 'react'
import { exportBackup, getState, importBackup, openProject, setState, useStore } from '../lib/store'
import { chosen, quote } from '../lib/core'
import type { CurrencyCode } from '../lib/currency'
import { SelectField } from '../ui/fields'
import { Icon3D } from '../three/Icon3D'
import { useI18n } from '../ui/i18n-context'
import { toast, undoable } from '../ui/toast'

export function Projects() {
  const { t, money, date } = useI18n()
  const projects = useStore((s) => s.projects)
  const input = useRef<HTMLInputElement>(null)
  const restore = async (file: File) => {
    try {
      const json = await file.text()
      undoable(t('imported'), ['project', 'activePiece', 'projects', 'sales', 'printers', 'maker'], () =>
        importBackup(json, (p) => chosen(p, quote(p)).price))
    } catch {
      toast(t('importError'), { bad: true })
    }
  }
  const download = () => {
    const url = URL.createObjectURL(new Blob([exportBackup()], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `d-calc-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <main className="page">
      <h1>{t('navProjects')}</h1>
      {!projects.length && <div className="empty"><Icon3D name="parcel" active /><p>{t('noProjects')}</p></div>}
      <ul className="jobs">
        {projects.map(({ project, savedAt, price }) => (
          <li key={project.id}>
            <span className="swatches" aria-hidden="true">{project.subPieces.slice(0, 6).map((p) => <i key={p.id} style={{ background: p.color }} />)}</span>
            <div>
              <h2>{project.name || t('untitled')}</h2>
              <p>{t('updated', date(savedAt))}</p>
            </div>
            <b>{money(price, project.currency)}</b>
            <div className="actions">
              <button type="button" className="button line" onClick={() => { undoable(t('opened'), ['project', 'activePiece'], () => openProject(project)); location.hash = '/' }}>{t('open')}</button>
              <button type="button" className="button line" onClick={() => undoable(t('projectRemoved'), ['projects'], () =>
                setState({ projects: getState().projects.filter((p) => p.project.id !== project.id) }))}>{t('delete')}</button>
            </div>
          </li>
        ))}
      </ul>
      <section className="backup">
        <h2>{t('backup')}</h2>
        <p>{t('backupHint')}</p>
        <div className="actions">
          <button type="button" className="button line" onClick={download}>{t('exportData')}</button>
          <button type="button" className="button line" onClick={() => input.current!.click()}>{t('importData')}</button>
          <input ref={input} type="file" hidden accept=".json,application/json" onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) restore(f)
          }} />
        </div>
      </section>
    </main>
  )
}

export function Sales() {
  const { t, money, date, locale } = useI18n()
  const all = useStore((s) => s.sales)
  const used = [...new Set(all.map((s) => s.currency))]
  const [picked, setPicked] = useState<CurrencyCode | null>(null)
  // Different currencies are never added together.
  const currency = picked && used.includes(picked) ? picked : used[0]
  const sales = all.filter((s) => s.currency === currency)
  const total = (key: 'price' | 'profit') => sales.reduce((a, s) => a + s[key], 0)
  const now = new Date()
  const months = Array.from({ length: 12 }, (_, i) => {
    const from = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1)
    const to = new Date(now.getFullYear(), now.getMonth() - 10 + i, 1)
    return {
      from,
      sum: sales.filter((s) => s.soldAt >= from.getTime() && s.soldAt < to.getTime()).reduce((a, s) => a + s.price, 0),
    }
  })
  const top = Math.max(...months.map((m) => m.sum), 1)
  return (
    <main className="page">
      <h1>{t('navSales')}</h1>
      {!all.length ? <div className="empty"><Icon3D name="coins" active /><p>{t('noSales')}</p></div> : (
        <>
          {used.length > 1 && (
            <SelectField label={t('currency')} value={currency!} onChange={(v) => setPicked(v as CurrencyCode)}>
              {used.map((c) => <option key={c}>{c}</option>)}
            </SelectField>
          )}
          <dl className="stats">
            <div><dt>{t('income')}</dt><dd>{money(total('price'), currency)}</dd></div>
            <div><dt>{t('earned')}</dt><dd>{money(total('profit'), currency)}</dd></div>
            <div><dt>{t('salesCount')}</dt><dd>{sales.length}</dd></div>
          </dl>
          <section>
            <h2>{t('lastMonths')}</h2>
            <ol className="months">
              {months.map(({ from, sum }) => (
                <li key={+from} tabIndex={0} aria-label={`${from.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}: ${money(sum, currency)}`}>
                  <output aria-hidden="true">{money(sum, currency)}</output>
                  {sum > 0 && <i style={{ height: `${(sum / top) * 100}%` }} />}
                  <span aria-hidden="true" className="month">{from.toLocaleDateString(locale, { month: 'narrow' })}</span>
                </li>
              ))}
            </ol>
          </section>
          <div className="scroll">
            <table>
              <thead><tr><th>{t('date')}</th><th>{t('job')}</th><th className="n">{t('price')}</th><th className="n">{t('earned')}</th><th><span className="sr">{t('actions')}</span></th></tr></thead>
              <tbody>
                {sales.map((s) => (
                  <tr key={s.id}>
                    <td>{date(s.soldAt)}</td><td>{s.projectName}</td>
                    <td className="n">{money(s.price, s.currency)}</td><td className="n">{money(s.profit, s.currency)}</td>
                    <td className="n"><button type="button" className="link" aria-label={`${t('delete')}: ${s.projectName}`} onClick={() =>
                      undoable(t('saleRemoved'), ['sales'], () => setState({ sales: getState().sales.filter((x) => x.id !== s.id) }))}>{t('delete')}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  )
}
