import type { Agente, Id } from '@broto/tipos'
import { type CodigoErroConta, ErroDeConta } from './erroDeConta'
import type { Pedido, Provedor, Resposta } from './historico'

export type EscolhaDeConta =
  | {
      tipo: 'conta'
      id: Id
      apelido: string
      chave: string
      enderecoBase?: string | undefined
      pasta?: string | undefined
    }
  | { tipo: 'nenhuma' }
  | { tipo: 'esgotadas'; voltaEm?: number | undefined }
  | { tipo: 'fixa'; apelido: string; voltaEm?: number | undefined }

export interface OpcoesContas {
  contaPara: (agente: Agente, pular: ReadonlySet<Id>) => EscolhaDeConta
  marcaConta?:
    | ((contaId: Id, codigo: CodigoErroConta, voltaEm?: number, erro?: ErroDeConta) => void)
    | undefined
  contaOk?: ((contaId: Id) => void) | undefined
}

const ERROS_QUE_TROCAM_DE_CONTA: ReadonlySet<CodigoErroConta> = new Set([
  'limite_esgotado',
  'credito_esgotado',
  'conta_desconectada',
  'login_expirado',
])

const NOME: Record<string, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  'claude-code': 'Claude',
  codex: 'Codex',
}

export function provedorComContas(
  agente: Agente,
  o: OpcoesContas,
  fabrica: (conta: {
    chave: string
    enderecoBase?: string | undefined
    pasta?: string | undefined
  }) => Provedor,
  semConta: () => Provedor,
  aoUsar?: (contaId: Id) => void,
): Provedor {
  const nome = NOME[agente.provedor] ?? agente.provedor
  return {
    async responde(p: Pedido): Promise<Resposta> {
      const pular = new Set<Id>()
      let ultimo: ErroDeConta | null = null
      for (;;) {
        const e = o.contaPara(agente, pular)
        if (e.tipo === 'nenhuma') {
          if (ultimo) throw ultimo
          return semConta().responde(p)
        }
        if (e.tipo === 'fixa')
          throw (
            ultimo ??
            new ErroDeConta(
              'limite_esgotado',
              `${nome}, conta ${e.apelido}`,
              'conta fixa indisponível',
              e.voltaEm,
            )
          )
        if (e.tipo === 'esgotadas')
          throw ultimo ?? new ErroDeConta('limite_esgotado', nome, 'todas as contas indisponíveis', e.voltaEm)
        try {
          const r = await fabrica(e).responde(p)
          o.contaOk?.(e.id)
          aoUsar?.(e.id)
          return r
        } catch (erro) {
          if (!(erro instanceof ErroDeConta) || !ERROS_QUE_TROCAM_DE_CONTA.has(erro.codigo)) throw erro
          o.marcaConta?.(e.id, erro.codigo, erro.voltaEm, erro)
          pular.add(e.id)
          ultimo = erro
        }
      }
    },
  }
}
