export const BATIDA_MS = 5_000
export const FOLGA_SONO_MS = 20_000

export interface OpcoesVigia {
  acordou: (dormiuMs: number) => void
  agora?: () => number
  batidaMs?: number
  folgaMs?: number
  agenda?: (f: () => void, ms: number) => { para: () => void }
}

const agendaSemSegurarOProcesso = (f: () => void, ms: number) => {
  const t = setInterval(f, ms)
  ;(t as { unref?: () => void }).unref?.()
  return { para: () => clearInterval(t) }
}

export function vigiaSono(o: OpcoesVigia) {
  const agora = o.agora ?? Date.now
  const batida = o.batidaMs ?? BATIDA_MS
  const folga = o.folgaMs ?? FOLGA_SONO_MS
  let ultima = agora()
  const confere = () => {
    const t = agora()
    const passou = t - ultima
    ultima = t
    if (passou > batida + folga) o.acordou(passou - batida)
  }
  const relogio = (o.agenda ?? agendaSemSegurarOProcesso)(confere, batida)
  return { para: relogio.para, confere }
}

export const ESPERA_PONG_MS = 5_000

export function confereConexao(o: {
  manda: (n: number) => boolean
  esperaPong: (n: number, ms: number) => Promise<boolean>
  n: number
  ms?: number
}): Promise<boolean> {
  if (!o.manda(o.n)) return Promise.resolve(false)
  return o.esperaPong(o.n, o.ms ?? ESPERA_PONG_MS)
}

export interface OrdemEmAndamento {
  id: string
  tipo: string
  conexao: number
  desde: number
}

export class Andamento {
  private ordens = new Map<string, OrdemEmAndamento>()
  private conexao = 0

  constructor(private agora: () => number = Date.now) {}

  novaConexao() {
    this.conexao += 1
    return this.conexao
  }

  get atual() {
    return this.conexao
  }

  comeca(conexao: number, id: string, tipo: string) {
    const o = { id, tipo, conexao, desde: this.agora() }
    this.ordens.set(chaveDaOrdem(conexao, id), o)
    return o
  }

  termina(conexao: number, id: string) {
    const k = chaveDaOrdem(conexao, id)
    const o = this.ordens.get(k)
    this.ordens.delete(k)
    return Boolean(o && conexao === this.conexao)
  }

  interrompidas(conexao: number) {
    const fora: OrdemEmAndamento[] = []
    for (const [k, o] of this.ordens) {
      if (o.conexao !== conexao) continue
      fora.push(o)
      this.ordens.delete(k)
    }
    return fora
  }

  get total() {
    return this.ordens.size
  }
}

const chaveDaOrdem = (conexao: number, id: string) => `${conexao}:${id}`
