import { useEffect, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { LOCALE_NAMES, type Key } from './i18n'
import { CURRENCIES, type CurrencyCode } from './lib/currency'
import { FIXED, goTo } from './lib/page'
import { patchProject, setState, useStore, whenSaveFails } from './lib/store'
import type { Locale } from './lib/types'
import { useI18n } from './ui/i18n-context'
import { Icon, type IconName } from './ui/Icon'
import { toast, Toasts } from './ui/toast'
import { Calculator } from './views/Calculator'
import { CostSheet, QuotePage } from './views/Documents'
import { Projects, Sales } from './views/Library'

const NAV: [string, Key, IconName][] = [['#/', 'navCalculator', 'calculator'], ['#/projects', 'navProjects', 'folder'], ['#/sales', 'navSales', 'chart']]

/** The new theme opens like an iris from its button. */
function switchTheme(theme: 'light' | 'dark', from: Element) {
  const apply = () => {
    document.documentElement.dataset.theme = theme
    flushSync(() => setState({ theme }))
  }
  if (!('startViewTransition' in document) || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply()
  const box = from.getBoundingClientRect()
  const { style } = document.documentElement
  style.setProperty('--x', `${box.x + box.width / 2}px`)
  style.setProperty('--y', `${box.y + box.height / 2}px`)
  document.startViewTransition(apply)
}

function View({ hash }: { hash: string }) {
  if (hash.startsWith('#q=')) return <QuotePage code={hash.slice(3)} />
  if (hash === '#/projects') return <Projects />
  if (hash === '#/sales') return <Sales />
  if (hash === '#/costs') return <CostSheet />
  return <Calculator />
}

export function App() {
  const { t, locale, currency } = useI18n()
  const theme = useStore((s) => s.theme)
  const hash = useSyncExternalStore((fn) => (addEventListener('hashchange', fn), () => removeEventListener('hashchange', fn)), () => location.hash)

  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  useEffect(() => { document.documentElement.lang = locale }, [locale])
  // The guide under the calculator is plain HTML, outside React.
  useEffect(() => { document.documentElement.dataset.view = NAV.slice(1).some(([h]) => h === hash) || /^#(q=|\/costs)/.test(hash) ? 'other' : 'home' }, [hash])
  useEffect(() => whenSaveFails(() => toast(t('saveError'), { bad: true })), [t])
  useEffect(() => { scrollTo(0, 0) }, [hash])

  return (
    <>
      <header className="top no-print">
        <a className="skip" href="#data" onClick={(e) => {
          e.preventDefault()
          const el = document.getElementById('data') ?? document.querySelector('main')
          el?.focus()
          el?.scrollIntoView()
        }}>{t('skip')}</a>
        <a className="brand" href="#/" translate="no"><i aria-hidden="true" />D-Calc</a>
        <nav aria-label="D-Calc">
          {NAV.map(([href, key, icon]) => {
            const here = href === '#/' ? !NAV.slice(1).some(([h]) => h === hash) && !hash.startsWith('#q=') : hash === href
            return <a key={href} href={href} aria-current={here ? 'page' : undefined}><Icon name={icon} />{t(key)}</a>
          })}
        </nav>
        <div className="prefs">
          <select aria-label={t('currency')} value={currency} onChange={(e) => patchProject({ currency: e.target.value as CurrencyCode })}>
            {Object.keys(CURRENCIES).map((c) => <option key={c}>{c}</option>)}
          </select>
          <select aria-label={t('language')} value={locale} onChange={(e) => {
            const next = e.target.value as Locale
            setState({ locale: next })
            if (FIXED) goTo(next)
          }}>
            {Object.entries(LOCALE_NAMES).map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
          </select>
          <button type="button" className="icon" aria-label={t(theme === 'dark' ? 'themeLight' : 'themeDark')} title={t(theme === 'dark' ? 'themeLight' : 'themeDark')}
            onClick={(e) => switchTheme(theme === 'dark' ? 'light' : 'dark', e.currentTarget)}><Icon name={theme === 'dark' ? 'sun' : 'moon'} /></button>
        </div>
      </header>
      <View hash={hash} />
      <Toasts />
    </>
  )
}
