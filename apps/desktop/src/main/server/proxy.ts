export function trustProxy(type: string): boolean {
  return type === 'tailscale' || type === 'funnel'
}

export function localSignInEnabled(type: string): boolean {
  return type === 'local'
}
