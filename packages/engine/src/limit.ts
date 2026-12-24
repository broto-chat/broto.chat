export class ExhaustedTime extends Error {
  constructor(label: string, ms: number) {
    super(`${label} passou de ${Math.round(ms / 1000)} s e foi cortado (timed out)`)
    this.name = 'ExhaustedTime'
  }
}

export async function withLimit<T>(
  label: string,
  ms: number,
  parent: AbortSignal | undefined,
  fn: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const ctrl = new AbortController()
  const onStop = () => ctrl.abort()
  if (parent?.aborted) ctrl.abort()
  else parent?.addEventListener('abort', onStop, { once: true })
  let overflowed = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      overflowed = true
      ctrl.abort()
      reject(new ExhaustedTime(label, ms))
    }, ms)
  })
  try {
    return await Promise.race([fn(ctrl.signal), limit])
  } catch (error) {
    if (overflowed && !(error instanceof ExhaustedTime)) throw new ExhaustedTime(label, ms)
    throw error
  } finally {
    clearTimeout(timer)
    parent?.removeEventListener('abort', onStop)
  }
}
