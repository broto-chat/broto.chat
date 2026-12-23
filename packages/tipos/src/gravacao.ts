import { redige } from './logSeguro'

export const TIPOS_DE_PASSO = ['abrir', 'clicar', 'digitar', 'escolher', 'esperar'] as const
export type TipoDePasso = (typeof TIPOS_DE_PASSO)[number]

export interface PassoGravado {
  ordem: number
  tipo: TipoDePasso
  alvo: string
  valor?: string
  sensivel: boolean
}

export interface PassoBruto {
  tipo: TipoDePasso
  alvo: string
  valor?: string
  campo?: string
  autocompletar?: string
}

export interface Gravacao {
  id: string
  workspaceId: string
  pessoaId: string
  titulo: string
  passos: PassoGravado[]
  criadoEm: number
  expiraEm: number
}

export const OCULTO = '[oculto]'
export const EXPIRA_GRAVACAO_MS = 24 * 60 * 60 * 1000

const ALVO_SENSIVEL =
  /senha|password|passwd|cvv|cvc|cart[aã]o|card.?number|token|segredo|secret|api.?key|otp|2fa|c[oó]digo de verifica/i
const AUTOCOMPLETAR_SENSIVEL = /password|cc-|one-time-code|current-password|new-password/i
const NUMERO_DE_CARTAO = /\b(?:\d[ -]?){13,19}\b/
const CHAVE_SEM_NOME_CONHECIDO = /\b[A-Za-z0-9_-]{32,}\b/
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/
const PASSOS_QUE_ENVIAM =
  /pagar|pagamento|enviar|apagar|excluir|comprar|login|entrar|sign.?in|delete|send|pay/i

const valorSuspeito = (v: string) =>
  redige(v) !== v || NUMERO_DE_CARTAO.test(v) || CHAVE_SEM_NOME_CONHECIDO.test(v) || JWT.test(v)

export function filtraPassos(brutos: PassoBruto[]): PassoGravado[] {
  return brutos.map((p, i) => {
    const alvoOriginal = p.alvo
    let sensivel =
      p.campo?.toLowerCase() === 'password' ||
      AUTOCOMPLETAR_SENSIVEL.test(p.autocompletar ?? '') ||
      ALVO_SENSIVEL.test(alvoOriginal)
    let valor = p.valor
    if (valor !== undefined && (sensivel || valorSuspeito(valor))) {
      sensivel = true
      valor = OCULTO
    }
    let alvo = redige(alvoOriginal)
    if (alvo !== alvoOriginal) sensivel = true
    if (NUMERO_DE_CARTAO.test(alvo) || JWT.test(alvo) || CHAVE_SEM_NOME_CONHECIDO.test(alvo)) {
      alvo = OCULTO
      sensivel = true
    }
    if (p.tipo !== 'digitar' && p.tipo !== 'escolher') valor = undefined
    if (PASSOS_QUE_ENVIAM.test(alvoOriginal) && p.tipo === 'clicar') sensivel = true
    return { ordem: i + 1, tipo: p.tipo, alvo, ...(valor === undefined ? {} : { valor }), sensivel }
  })
}

export function instrucaoDosPassos(passos: PassoGravado[]): string {
  return passos
    .map((p) => {
      const base = `${p.ordem}. ${p.tipo} ${p.alvo}`
      const v = p.valor && !p.sensivel ? `: ${p.valor}` : ''
      const aviso = p.sensivel ? ' (sensitive step: asks for an approval card)' : ''
      return `${base}${v}${aviso}`
    })
    .join('\n')
}
