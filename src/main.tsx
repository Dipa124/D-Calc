import '@fontsource-variable/archivo/wdth.css'
import './styles.css'
import { Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { detectLocale, translator } from './i18n'
import { loadCore } from './lib/core'

const Failed = () => <main className="page"><h1>D-Calc</h1><p className="empty">{translator(detectLocale())('loadError')}</p></main>

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  render() { return this.state.failed ? <Failed /> : this.props.children }
}

const root = createRoot(document.getElementById('root')!)
loadCore().then(() => root.render(<Boundary><App /></Boundary>), () => root.render(<Failed />))
