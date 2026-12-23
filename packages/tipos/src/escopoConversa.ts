import type { Agente } from './agente'
import type { Acesso } from './ferramentas'
import { acessoEfetivo, GRUPOS_FERRAMENTAS } from './ferramentas'
import type { Id } from './id'
import { registroTraduzido } from './registroTraduzido'

const ORDEM: Record<Acesso, number> = { nenhum: 0, ler: 1, escrever: 2 }

export const DESFAZER_ESCOPO_MS = 10_000

export const ehAcesso = (x: unknown): x is Acesso => typeof x === 'string' && Object.hasOwn(ORDEM, x)

export const menorAcesso = (a: Acesso, b: Acesso): Acesso => (ORDEM[a] <= ORDEM[b] ? a : b)

export type ReducoesConversa = Record<string, Acesso>

export type MotivoNaoPode = 'desligado-no-agente' | 'tirado-na-conversa' | 'escopo-ilegivel'

export interface ItemEscopo {
  grupo: string
  nome: string
  acesso: Acesso
  doAgente: Acesso
  motivo: MotivoNaoPode | null
}

export interface EscopoConversa {
  pode: ItemEscopo[]
  naoPode: ItemEscopo[]
  restrito: boolean
}

export const TEXTO_MOTIVO: Record<MotivoNaoPode, string> = registroTraduzido({
  'desligado-no-agente': 'scope.reason.offOnAgent',
  'tirado-na-conversa': 'scope.reason.removedInChat',
  'escopo-ilegivel': 'scope.reason.unreadable',
})

export function podeReduzir(atual: Acesso, novo: Acesso): boolean {
  return ORDEM[novo] < ORDEM[atual]
}

export function podeAmpliar(atual: Acesso, novo: Acesso, doAgente: Acesso): boolean {
  return ORDEM[novo] > ORDEM[atual] && ORDEM[novo] <= ORDEM[doAgente]
}

export function reducoesValidas(bruto: unknown): ReducoesConversa {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return {}
  const grupos = new Set(GRUPOS_FERRAMENTAS.map((g) => g.id))
  const out: ReducoesConversa = {}
  for (const [grupo, acesso] of Object.entries(bruto as Record<string, unknown>)) {
    if (!Object.hasOwn(bruto, grupo) || !grupos.has(grupo)) continue
    out[grupo] = ehAcesso(acesso) ? acesso : 'nenhum'
  }
  return out
}

export function escopoConversa(
  agente: Pick<Agente, 'id' | 'acessos'>,
  principalId: Id | null,
  reducoes: ReducoesConversa | null,
): EscopoConversa {
  const pode: ItemEscopo[] = []
  const naoPode: ItemEscopo[] = []
  for (const g of GRUPOS_FERRAMENTAS) {
    const doAgente = acessoEfetivo(agente, g.id, principalId)
    if (reducoes === null) {
      naoPode.push({ grupo: g.id, nome: g.nome, acesso: 'nenhum', doAgente, motivo: 'escopo-ilegivel' })
      continue
    }
    const pedido: unknown = Object.hasOwn(reducoes, g.id) ? reducoes[g.id] : undefined
    const acesso =
      pedido === undefined ? doAgente : menorAcesso(doAgente, ehAcesso(pedido) ? pedido : 'nenhum')
    if (acesso !== 'nenhum') {
      pode.push({ grupo: g.id, nome: g.nome, acesso, doAgente, motivo: null })
      continue
    }
    const motivo: MotivoNaoPode = doAgente === 'nenhum' ? 'desligado-no-agente' : 'tirado-na-conversa'
    naoPode.push({ grupo: g.id, nome: g.nome, acesso, doAgente, motivo })
  }
  return { pode, naoPode, restrito: reducoes === null }
}
