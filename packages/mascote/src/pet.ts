import { ACESSORIO_BY_ID } from './motor/acessorios'
import { STATE_BY_ID, type StateId } from './motor/acoes'
import { EXPRESSION_BY_ID } from './motor/expressoes'
import { Motor, type Olhar, type Quadro } from './motor/motor'
import { REACAO_BY_ID } from './motor/reacoes'
import { alvoDoPonteiro, olharParado } from './olhar'
import { amostraDoMotor } from './quadro.quente'

const DURACAO_DA_ACAO_S: Partial<Record<StateId, number>> = {
  piscadinha: 1.4,
  notificacao: 1.8,
  alerta: 1.8,
  respondeu: 2.2,
  swirl: 1.6,
}

export function sementeDe(v: string | number | null | undefined): number {
  if (v === null || v === undefined || v === '') return 0
  const n = Number(v)
  if (Number.isFinite(n)) return n
  const s = String(v)
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0) % 100000 || 1
}

const JANELA_DO_CARINHO_S = 1.6
const LADOS_ANDADOS_PARA_CARINHO = 4
const JANELA_DOS_TOQUES_SEGUIDOS_S = 2.5

export interface OpcoesPet {
  estado?: string
  expressao?: string
  acessorio?: string
  semente?: string | number
  olhar?: string
}

export function reacaoDoToque(vezes: number): string {
  return vezes >= 9
    ? 'colere'
    : vezes >= 6
      ? 'hilare'
      : vezes === 4
        ? 'piscadinha'
        : vezes >= 3
          ? 'excite'
          : 'heureux'
}

export class Pet {
  private motor: Motor
  private pedido: StateId = 'idle'
  private base = 'neutre'
  private emCima = false
  private olhar: Olhar | null = null
  private olharDoDedo: Olhar | null = null
  private carinho = { dist: 0, desde: 0, x: Number.NaN }
  private trocaTemporaria: { estado?: StateId; expressao?: string; ate: number } | null = null
  private toques: number[] = []
  private forcaDoPuloPendente = 0

  constructor(o: OpcoesPet = {}) {
    this.motor = new Motor('idle', null)
    this.configura(o, 0)
  }

  configura(o: OpcoesPet, t: number) {
    if (o.estado !== undefined)
      this.pedido = STATE_BY_ID.has(o.estado as StateId) ? (o.estado as StateId) : 'idle'
    if (o.expressao !== undefined) this.base = EXPRESSION_BY_ID.has(o.expressao) ? o.expressao : 'neutre'
    if (o.acessorio !== undefined) {
      const id = ACESSORIO_BY_ID.has(o.acessorio) ? o.acessorio : 'nenhum'
      if (id !== this.motor.acessorio) this.motor.setAcessorio(id)
    }
    if (o.semente !== undefined) this.motor.setSemente(sementeDe(o.semente))
    if (o.olhar !== undefined) this.olhar = olharParado(o.olhar)
    this.aplica(t)
  }

  emCimaDe(sim: boolean, t: number) {
    this.emCima = sim
    if (!sim) this.olharDoDedo = null
    this.carinho = { dist: 0, desde: t, x: Number.NaN }
    this.aplica(t)
  }

  aponta(nx: number, ny: number) {
    this.olharDoDedo = alvoDoPonteiro(nx, ny)
  }

  arrasta(x: number, lado: number, t: number): boolean {
    if (!this.emCima) return false
    if (t - this.carinho.desde > JANELA_DO_CARINHO_S) this.carinho = { dist: 0, desde: t, x }
    this.carinho.dist += Number.isNaN(this.carinho.x) ? 0 : Math.abs(x - this.carinho.x)
    this.carinho.x = x
    if (this.carinho.dist <= Math.max(lado, 1) * LADOS_ANDADOS_PARA_CARINHO || this.motor.reacaoEm(t))
      return false
    this.carinho = { dist: 0, desde: t, x }
    this.reage('heureux', t, 2)
    return true
  }

  reage(id: string, t: number, segundos?: number): boolean {
    if (REACAO_BY_ID.has(id)) return this.motor.reage(id, t)
    const ehAcao = STATE_BY_ID.has(id as StateId)
    if (!ehAcao && !EXPRESSION_BY_ID.has(id)) return false
    const dur = segundos ?? (ehAcao ? (DURACAO_DA_ACAO_S[id as StateId] ?? 1.8) : 1.6)
    this.trocaTemporaria = { ...(ehAcao ? { estado: id as StateId } : { expressao: id }), ate: t + dur }
    this.forcaDoPuloPendente = ehAcao ? 1 : 0.7
    this.aplica(t)
    return true
  }

  toca(t: number): { vezes: number; reacao: string } {
    this.toques = [...this.toques.filter((x) => t - x < JANELA_DOS_TOQUES_SEGUIDOS_S), t]
    const vezes = this.toques.length
    const reacao = reacaoDoToque(vezes)
    this.reage(reacao, t)
    return { vezes, reacao }
  }

  pulo(): number {
    const p = this.forcaDoPuloPendente
    this.forcaDoPuloPendente = 0
    return p
  }

  private aplica(t: number) {
    if (this.trocaTemporaria && this.trocaTemporaria.ate <= t) this.trocaTemporaria = null
    const estado = this.trocaTemporaria?.estado ?? this.pedido
    if (this.motor.state !== estado) this.motor.setState(estado, t)
    const expressao =
      this.trocaTemporaria?.expressao ?? (this.emCima && this.base === 'neutre' ? 'attentif' : this.base)
    this.motor.setExpression(EXPRESSION_BY_ID.get(expressao) ?? null, t)
  }

  amostra(t: number): Quadro {
    if (this.trocaTemporaria && this.trocaTemporaria.ate <= t) this.aplica(t)
    return amostraDoMotor(this.motor, this.olharDoDedo ?? this.olhar, t)
  }
}
