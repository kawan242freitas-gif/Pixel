import { Component } from 'react'

// Evita que um erro de renderização deixe a janela inteira preta no Electron.
export default class AppErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Vision X: erro de renderização', error, info)
  }

  render() {
    if (this.state.error) return <div className="pc-fatal">
      <h1>Algo deu errado</h1>
      <p>O Vision X encontrou um problema ao exibir esta tela.</p>
      <pre>{String(this.state.error?.message || this.state.error || '').slice(0, 400)}</pre>
      <button type="button" onClick={() => window.location.reload()}>Recarregar</button>
    </div>
    return this.props.children
  }
}
