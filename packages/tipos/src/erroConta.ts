import { partesDoQuando } from './horario'
import { traduz } from './i18n'

export const CODIGOS_ERRO_CONTA = [
  'sem_conta',
  'conta_desconectada',
  'login_expirado',
  'credito_esgotado',
  'limite_esgotado',
  'falha_do_provedor',
] as const

export type CodigoErroDaConta = (typeof CODIGOS_ERRO_CONTA)[number]

export const ehCodigoErroConta = (x: unknown): x is CodigoErroDaConta =>
  (CODIGOS_ERRO_CONTA as readonly unknown[]).includes(x)

export interface ErroContaIa {
  codigo: CodigoErroDaConta
  conta: string
  voltaEm?: number
}

export type AcaoErroConta = 'conectar' | 'reconectar' | 'ver_contas' | 'tentar_de_novo'

export interface TextoErroConta {
  titulo: string
  apoio: string
  acao: AcaoErroConta | null
  rotulo: string | null
}

export interface OpcoesErroConta {
  agente?: string | undefined
  fuso?: string | undefined
  agora?: number | undefined
  podeContas?: boolean | undefined
}

const ACAO: Record<CodigoErroDaConta, AcaoErroConta> = {
  sem_conta: 'conectar',
  conta_desconectada: 'reconectar',
  login_expirado: 'reconectar',
  credito_esgotado: 'ver_contas',
  limite_esgotado: 'ver_contas',
  falha_do_provedor: 'tentar_de_novo',
}

const ROTULO: Record<AcaoErroConta, string> = {
  conectar: 'aiError.action.connect',
  reconectar: 'aiError.action.reconnect',
  ver_contas: 'aiError.action.seeAccounts',
  tentar_de_novo: 'aiError.action.tryAgain',
}

function textoDaVolta(voltaEm: number | undefined, fuso: string, agora: number): string {
  if (!voltaEm || voltaEm <= agora) return traduz('aiError.limit.later')
  const q = partesDoQuando(voltaEm, fuso, agora)
  if (q.dia === 'hoje') return traduz('aiError.limit.today', { time: q.hora })
  if (q.dia === 'amanha') return traduz('aiError.limit.tomorrow', { time: q.hora })
  return traduz('aiError.limit.date', { date: q.data, time: q.hora })
}

function fraseDoErro(
  e: Partial<ErroContaIa> & Pick<ErroContaIa, 'codigo'>,
  o: OpcoesErroConta,
): [titulo: string, apoio: string] {
  const account = e.conta?.trim() || traduz('aiError.unnamedAccount')
  const agent = o.agente
  switch (e.codigo) {
    case 'sem_conta':
      return [traduz('aiError.noAccount.title'), traduz('aiError.noAccount.hint')]
    case 'conta_desconectada':
      return [
        traduz('aiError.signedOut.title', { account }),
        agent ? traduz('aiError.signedOut.hintAgent', { agent }) : traduz('aiError.signedOut.hint'),
      ]
    case 'login_expirado':
      return [
        traduz('aiError.expired.title', { account }),
        agent ? traduz('aiError.expired.hintAgent', { agent }) : traduz('aiError.expired.hint'),
      ]
    case 'credito_esgotado':
      return [traduz('aiError.credit.title', { account }), traduz('aiError.credit.hint')]
    case 'limite_esgotado':
      return [
        traduz('aiError.limit.title', { account }),
        textoDaVolta(e.voltaEm, o.fuso ?? '', o.agora ?? Date.now()),
      ]
    case 'falha_do_provedor':
      return [
        e.conta?.trim()
          ? traduz('aiError.provider.title', { account })
          : traduz('aiError.provider.titleUnnamed'),
        traduz('aiError.provider.hint'),
      ]
  }
}

export function textoErroConta(
  e: Partial<ErroContaIa> & Pick<ErroContaIa, 'codigo'>,
  o: OpcoesErroConta = {},
): TextoErroConta {
  const [titulo, apoio] = fraseDoErro(e, o)
  const acao = ACAO[e.codigo]
  if (acao !== 'tentar_de_novo' && o.podeContas === false)
    return { titulo, apoio: traduz('aiError.askManager'), acao: null, rotulo: null }
  return { titulo, apoio, acao, rotulo: traduz(ROTULO[acao]) }
}

export function listaDeNomes(nomes: string[]): string {
  const n = [...new Set(nomes)]
  if (n.length <= 1) return n[0] ?? ''
  if (n.length <= 3)
    return traduz('aiError.names.and', { names: n.slice(0, -1).join(', '), last: n.at(-1) ?? '' })
  return traduz('aiError.names.more', { names: n.slice(0, 3).join(', '), n: n.length - 3 })
}
