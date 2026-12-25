export function loadState(data: unknown, failed: boolean): 'failed' | 'loading' | 'ready' {
  if (failed) return 'failed'
  return data === null ? 'loading' : 'ready'
}
