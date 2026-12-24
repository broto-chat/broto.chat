export function confiaNoProxy(tipo: string): boolean {
  return tipo === 'tailscale' || tipo === 'funnel'
}

export function entradaLocalLigada(tipo: string): boolean {
  return tipo === 'local'
}
