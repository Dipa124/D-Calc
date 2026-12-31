import '@fontsource-variable/mona-sans/wdth.css'
import './styles.css'
import { Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { translator } from './i18n'
import { loadCore } from './lib/core'
import { FIXED, goTo, PAGE, ROOT } from './lib/page'
import { chosenLocale, setState } from './lib/store'
import type { Locale } from './lib/types'

const Failed = () => <main className="page"><h1>D-Calc</h1><div className="empty"><p>{translator(PAGE)('loadError')}</p></div></main>

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  render() { return this.state.failed ? <Failed /> : this.props.children }
}

// The bare address belongs to Spanish; whoever chose another language before goes straight to it.
const chosen = chosenLocale()
if (FIXED && PAGE === 'es' && chosen && chosen !== PAGE) goTo(chosen, 'replace')
// The language links under the guide are plain HTML; following one is a choice too.
addEventListener('click', (e) => {
  const link = e.target instanceof Element && e.target.closest<HTMLAnchorElement>('a[hreflang]')
  if (link) setState({ locale: link.hreflang as Locale })
})

const root = createRoot(document.getElementById('root')!)
loadCore().then(() => root.render(<Boundary><App /></Boundary>), () => root.render(<Failed />))

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => setTimeout(async () => {
    try {
      await navigator.serviceWorker.register(`${ROOT}sw.js`)
      // The first visit loaded before the worker existed: hand it what the page already used.
      const used = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin) && !u.endsWith('/sw.js'))
      await (await caches.open('dcalc')).addAll([...new Set([location.pathname, ...used])])
    } catch { /* Private windows may refuse storage: the page still works online. */ }
  }, 4000))
}
