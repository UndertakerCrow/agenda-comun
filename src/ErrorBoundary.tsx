import { Component, type ReactNode } from 'react'

type State = { message: string | null }

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { message: null }

  static getDerivedStateFromError(error: unknown): State {
    return { message: error instanceof Error && error.message ? error.message : 'La agenda encontró un error inesperado.' }
  }

  render() {
    if (!this.state.message) return this.props.children
    return (
      <main className="crash">
        <p className="eyebrow"><span className="eyebrow-square" /> INTERRUPCIÓN</p>
        <h1>La página se detuvo sin borrar lo guardado.</h1>
        <p>{this.state.message}</p>
        <button className="button-dark" type="button" onClick={() => window.location.reload()}>Volver a cargar</button>
      </main>
    )
  }
}
