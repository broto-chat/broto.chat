export interface CommandResult {
  codigo: number
  saida: string
  estouro: 'tempo' | 'saida' | null
  ms: number
  bytes: number
}

export interface CommandLimits {
  segundos: number
  maxSaidaKb: number
}

const merge = (parts: Uint8Array[]) => new TextDecoder().decode(Buffer.concat(parts))

export async function runWithLimits(
  cmd: string[],
  options: { cwd: string; env: Record<string, string | undefined>; sinal?: AbortSignal },
  limits: CommandLimits,
): Promise<CommandResult> {
  const start = Date.now()
  const posix = process.platform !== 'win32'
  const proc = Bun.spawn(cmd, {
    cwd: options.cwd,
    env: options.env,
    stdout: 'pipe',
    stderr: 'pipe',
    ...(posix ? { detached: true } : {}),
  })
  const cancellations: (() => Promise<unknown>)[] = []
  let overflow: 'tempo' | 'saida' | null = null
  const kill = () => {
    try {
      if (posix) process.kill(-proc.pid, 'SIGKILL')
      else proc.kill('SIGKILL')
    } catch {
      try {
        proc.kill('SIGKILL')
      } catch {}
    }
    setTimeout(() => {
      for (const c of cancellations) c().catch(() => {})
    }, 300)
  }
  const end = (reason: 'tempo' | 'saida') => {
    if (overflow) return
    overflow = reason
    kill()
  }
  const onCancel = () => kill()
  if (options.sinal?.aborted) kill()
  else options.sinal?.addEventListener('abort', onCancel, { once: true })
  const clock = setTimeout(() => end('tempo'), limits.segundos * 1000)
  const budget = { resta: limits.maxSaidaKb * 1024 }
  const read = async (flow: ReadableStream<Uint8Array>) => {
    const parts: Uint8Array[] = []
    const reader = flow.getReader()
    cancellations.push(() => reader.cancel())
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (budget.resta <= 0) continue
        const part = value.length > budget.resta ? value.slice(0, budget.resta) : value
        budget.resta -= part.length
        parts.push(part)
        if (value.length > part.length || budget.resta <= 0) end('saida')
      }
    } catch {}
    return parts
  }
  try {
    const [o, er] = await Promise.all([read(proc.stdout), read(proc.stderr)])
    const code = await proc.exited
    const output = merge(o)
    const error = merge(er)
    return {
      codigo: code,
      saida: `${output}${error ? `\n[stderr]\n${error}` : ''}`,
      estouro: overflow,
      ms: Date.now() - start,
      bytes: limits.maxSaidaKb * 1024 - Math.max(0, budget.resta),
    }
  } finally {
    clearTimeout(clock)
    options.sinal?.removeEventListener('abort', onCancel)
  }
}
