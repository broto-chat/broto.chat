export const BATIDA_MS = 5_000
export const SLEEP_SLACK_MS = 20_000

export interface WatcherOptions {
  acordou: (dormiuMs: number) => void
  agora?: () => number
  batidaMs?: number
  folgaMs?: number
  agenda?: (f: () => void, ms: number) => { para: () => void }
}

const scheduleWithoutHoldingProcess = (f: () => void, ms: number) => {
  const t = setInterval(f, ms)
  ;(t as { unref?: () => void }).unref?.()
  return { para: () => clearInterval(t) }
}

export function sleepWatcher(o: WatcherOptions) {
  const now = o.agora ?? Date.now
  const batida = o.batidaMs ?? BATIDA_MS
  const slack = o.folgaMs ?? SLEEP_SLACK_MS
  let lastOne = now()
  const check = () => {
    const t = now()
    const passed = t - lastOne
    lastOne = t
    if (passed > batida + slack) o.acordou(passed - batida)
  }
  const clock = (o.agenda ?? scheduleWithoutHoldingProcess)(check, batida)
  return { para: clock.para, confere: check }
}

export const WAIT_PONG_MS = 5_000

export function checkConnection(o: {
  manda: (n: number) => boolean
  esperaPong: (n: number, ms: number) => Promise<boolean>
  n: number
  ms?: number
}): Promise<boolean> {
  if (!o.manda(o.n)) return Promise.resolve(false)
  return o.esperaPong(o.n, o.ms ?? WAIT_PONG_MS)
}

export interface OrderInProgress {
  id: string
  tipo: string
  conexao: number
  desde: number
}

export class Andamento {
  private ordens = new Map<string, OrderInProgress>()
  private conexao = 0

  constructor(private agora: () => number = Date.now) {}

  newConnection() {
    this.conexao += 1
    return this.conexao
  }

  get atual() {
    return this.conexao
  }

  start(connection: number, id: string, type: string) {
    const o = { id, tipo: type, conexao: connection, desde: this.agora() }
    this.ordens.set(orderKey(connection, id), o)
    return o
  }

  finish(connection: number, id: string) {
    const k = orderKey(connection, id)
    const o = this.ordens.get(k)
    this.ordens.delete(k)
    return Boolean(o && connection === this.conexao)
  }

  interrupted(connection: number) {
    const outside: OrderInProgress[] = []
    for (const [k, o] of this.ordens) {
      if (o.conexao !== connection) continue
      outside.push(o)
      this.ordens.delete(k)
    }
    return outside
  }

  get total() {
    return this.ordens.size
  }
}

const orderKey = (connection: number, id: string) => `${connection}:${id}`
