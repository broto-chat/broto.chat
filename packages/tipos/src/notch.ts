import { CHAPEUS_BROTO } from './aparencia'
import type { Idioma } from './workspace'

export const IDIOMAS_DO_NOTCH: readonly Idioma[] = ['en', 'pt-BR', 'es']

export const VERSAO_NOTCH = 1

export const LINHA_MAX_NOTCH = 64 * 1024

export const LIMITES_NOTCH = {
  id: 128,
  versao: 64,
  nome: 80,
  texto: 280,
  passo: 140,
  time: 32,
  pedidos: 50,
  execucoes: 20,
  opcoes: 6,
  opcao: 80,
  falar: 1000,
  fala: 600,
  n: 1_000_000,
  falasReuniao: 3,
  decorrido: 86_400,
  nivel: 10,
} as const

export type EstadoBrotoNotch = 'trabalhando' | 'esperando' | 'dormindo'
export type RiscoNotch = 'baixo' | 'medio' | 'alto'
export type ReacaoNotch = 'pedido' | 'entrega' | 'falha'

export const CORES_AGENTE_NOTCH = [
  'ouro',
  'orange',
  'rose',
  'violet',
  'bleu',
  'turquoise',
  'vert',
  'ambre',
  'rouge',
  'brun',
  'gris',
  'creme',
  'encre',
] as const

export interface AgenteNotch {
  id: string
  nome: string
  estado: EstadoBrotoNotch
  cor?: string
  chapeu?: string
}

export type TipoPedidoNotch = 'aprovacao' | 'pergunta' | 'abrir'

export interface PedidoNotch {
  id: string
  versao: string
  agente: string
  texto: string
  risco: RiscoNotch
  tipo?: TipoPedidoNotch
  opcoes?: string[]
  cor?: string
  chapeu?: string
}

export interface BracoNotch {
  nome: string
  cor?: string
  chapeu?: string
  trabalhando: number
}

export type EstadoFalaNotch = 'enviando' | 'respondeu' | 'recusada' | 'erro'

export interface ExecucaoNotch {
  id: string
  agente: string
  passo: string
}

export type ResultadoDecisaoNotch = 'feita' | 'mudou' | 'erro'

export type EstadoReuniaoNotch = 'gravando' | 'terminando' | 'escrevendo'

export interface FalaReuniaoNotch {
  eu: boolean
  texto: string
}

export interface ReuniaoNotch {
  estado: EstadoReuniaoNotch
  titulo: string
  decorrido: number
  nivel: number
  chamada: boolean
  falas: FalaReuniaoNotch[]
}

export type MotivoConviteNotch = 'agenda' | 'chamada' | 'fim'

export interface ConviteNotch {
  id: string
  motivo: MotivoConviteNotch
  titulo: string
  detalhe?: string
  link: boolean
  app?: string
}

export interface AppNoMicrofone {
  id: string
  nome: string
}

export type EntradaNotch =
  | { v: 1; tipo: 'estado'; time: AgenteNotch[]; pedeVoce: number }
  | { v: 1; tipo: 'pedidos'; lista: PedidoNotch[] }
  | { v: 1; tipo: 'execucoes'; lista: ExecucaoNotch[] }
  | { v: 1; tipo: 'reacao'; agente: string; reacao: ReacaoNotch; texto: string }
  | { v: 1; tipo: 'decisao'; id: string; resultado: ResultadoDecisaoNotch }
  | ({ v: 1; tipo: 'braco' } & BracoNotch)
  | { v: 1; tipo: 'fala'; n: number; estado: EstadoFalaNotch; texto?: string }
  | { v: 1; tipo: 'telas'; ids: number[] | null }
  | {
      v: 1
      tipo: 'prefs'
      olhosSeguem: boolean
      reacoes: 'todas' | 'poucas' | 'nenhuma'
      escala?: number
      idioma?: Idioma
    }
  | { v: 1; tipo: 'esquecer' }
  | { v: 1; tipo: 'reuniao'; reuniao: ReuniaoNotch | null }
  | { v: 1; tipo: 'convite'; convite: ConviteNotch | null }
  | { v: 1; tipo: 'encerrar' }

export type SaidaNotch =
  | { v: 1; tipo: 'pronto'; versoes: number[] }
  | { v: 1; tipo: 'permitir'; id: string; versao: string }
  | { v: 1; tipo: 'recusar'; id: string; versao: string }
  | { v: 1; tipo: 'abrir'; id: string | null }
  | { v: 1; tipo: 'responder'; id: string; opcao: number }
  | { v: 1; tipo: 'falar'; n: number; texto: string }
  | { v: 1; tipo: 'gravar'; id: string | null; entrar: boolean }
  | { v: 1; tipo: 'terminar' }
  | { v: 1; tipo: 'abrirReuniao' }
  | { v: 1; tipo: 'esconder' }
  | { v: 1; tipo: 'dispensar'; id: string }
  | { v: 1; tipo: 'microfone'; emUso: boolean; apps?: AppNoMicrofone[] }
  | { v: 1; tipo: 'ignorar'; id: string }
  | { v: 1; tipo: 'erro'; motivo: MotivoErroNotch; recebida?: number }

export type MotivoErroNotch = 'versao_desconhecida' | 'invalida' | 'longa'

export type LeituraNotch<T> =
  { ok: true; mensagem: T } | { ok: false; motivo: MotivoErroNotch; recebida?: number }

const ID = /^[A-Za-z0-9_.:-]{1,128}$/
const VERSAO = /^[A-Za-z0-9_-]{1,64}$/
const ESTADOS: readonly string[] = ['trabalhando', 'esperando', 'dormindo']
const RISCOS: readonly string[] = ['baixo', 'medio', 'alto']
const REACOES: readonly string[] = ['pedido', 'entrega', 'falha']
const RESULTADOS: readonly string[] = ['feita', 'mudou', 'erro']
const TIPOS_PEDIDO: readonly string[] = ['aprovacao', 'pergunta', 'abrir']
const ESTADOS_FALA: readonly string[] = ['enviando', 'respondeu', 'recusada', 'erro']
const ESTADOS_REUNIAO: readonly string[] = ['gravando', 'terminando', 'escrevendo']
const MOTIVOS_CONVITE: readonly string[] = ['agenda', 'chamada', 'fim']

type Obj = Record<string, unknown>

const ehObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x)
const ehId = (x: unknown): x is string => typeof x === 'string' && ID.test(x)
const ehVersao = (x: unknown): x is string => typeof x === 'string' && VERSAO.test(x)
function semControle(x: string): boolean {
  for (let i = 0; i < x.length; i++) {
    const c = x.charCodeAt(i)
    if (c < 0x20 || c === 0x7f) return false
  }
  return true
}

const ehTexto = (x: unknown, max: number): x is string =>
  typeof x === 'string' && x.length > 0 && x.length <= max && semControle(x)
const ehInteiro = (x: unknown, max: number): x is number =>
  typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max

function soCampos(o: Obj, campos: string[]): boolean {
  return Object.keys(o).every((k) => campos.includes(k))
}

function ehAgente(x: unknown): x is AgenteNotch {
  return (
    ehObj(x) &&
    soCampos(x, ['id', 'nome', 'estado', 'cor', 'chapeu']) &&
    ehCor(x.cor) &&
    ehChapeu(x.chapeu) &&
    ehId(x.id) &&
    ehTexto(x.nome, LIMITES_NOTCH.nome) &&
    typeof x.estado === 'string' &&
    ESTADOS.includes(x.estado)
  )
}

const ehCor = (x: unknown) =>
  x === undefined || (typeof x === 'string' && (CORES_AGENTE_NOTCH as readonly string[]).includes(x))

const ehChapeu = (x: unknown) =>
  x === undefined || (typeof x === 'string' && (CHAPEUS_BROTO as readonly string[]).includes(x))

function ehPedido(x: unknown): x is PedidoNotch {
  if (
    !ehObj(x) ||
    !soCampos(x, ['id', 'versao', 'agente', 'texto', 'risco', 'tipo', 'opcoes', 'cor', 'chapeu']) ||
    !ehId(x.id) ||
    !ehVersao(x.versao) ||
    !ehTexto(x.agente, LIMITES_NOTCH.nome) ||
    !ehTexto(x.texto, LIMITES_NOTCH.texto) ||
    typeof x.risco !== 'string' ||
    !RISCOS.includes(x.risco) ||
    !ehCor(x.cor) ||
    !ehChapeu(x.chapeu)
  )
    return false
  const tipo = x.tipo ?? 'aprovacao'
  if (typeof tipo !== 'string' || !TIPOS_PEDIDO.includes(tipo)) return false
  if (tipo !== 'pergunta') return x.opcoes === undefined
  return (
    Array.isArray(x.opcoes) &&
    x.opcoes.length > 0 &&
    x.opcoes.length <= LIMITES_NOTCH.opcoes &&
    x.opcoes.every((o) => ehTexto(o, LIMITES_NOTCH.opcao))
  )
}

function ehExecucao(x: unknown): x is ExecucaoNotch {
  return (
    ehObj(x) &&
    soCampos(x, ['id', 'agente', 'passo']) &&
    ehId(x.id) &&
    ehTexto(x.agente, LIMITES_NOTCH.nome) &&
    ehTexto(x.passo, LIMITES_NOTCH.passo)
  )
}

const ehLista = <T>(x: unknown, max: number, item: (y: unknown) => y is T): x is T[] =>
  Array.isArray(x) && x.length <= max && x.every(item)

function ehFalaReuniao(x: unknown): x is FalaReuniaoNotch {
  return (
    ehObj(x) &&
    soCampos(x, ['eu', 'texto']) &&
    typeof x.eu === 'boolean' &&
    ehTexto(x.texto, LIMITES_NOTCH.texto)
  )
}

function ehReuniao(x: unknown): x is ReuniaoNotch {
  return (
    ehObj(x) &&
    soCampos(x, ['estado', 'titulo', 'decorrido', 'nivel', 'chamada', 'falas']) &&
    typeof x.estado === 'string' &&
    ESTADOS_REUNIAO.includes(x.estado) &&
    ehTexto(x.titulo, LIMITES_NOTCH.nome) &&
    ehInteiro(x.decorrido, LIMITES_NOTCH.decorrido) &&
    ehInteiro(x.nivel, LIMITES_NOTCH.nivel) &&
    typeof x.chamada === 'boolean' &&
    ehLista(x.falas, LIMITES_NOTCH.falasReuniao, ehFalaReuniao)
  )
}

function ehConvite(x: unknown): x is ConviteNotch {
  return (
    ehObj(x) &&
    soCampos(x, ['id', 'motivo', 'titulo', 'detalhe', 'link', 'app']) &&
    ehId(x.id) &&
    typeof x.motivo === 'string' &&
    MOTIVOS_CONVITE.includes(x.motivo) &&
    ehTexto(x.titulo, LIMITES_NOTCH.nome) &&
    (x.detalhe === undefined || ehTexto(x.detalhe, LIMITES_NOTCH.nome)) &&
    (x.app === undefined || ehTexto(x.app, LIMITES_NOTCH.nome)) &&
    typeof x.link === 'boolean'
  )
}

const ehAppNoMicrofone = (x: unknown): x is AppNoMicrofone =>
  ehObj(x) && soCampos(x, ['id', 'nome']) && ehId(x.id) && ehTexto(x.nome, LIMITES_NOTCH.nome)

function envelope(linha: string): LeituraNotch<Obj> {
  if (linha.length > LINHA_MAX_NOTCH) return { ok: false, motivo: 'longa' }
  let dado: unknown
  try {
    dado = JSON.parse(linha)
  } catch {
    return { ok: false, motivo: 'invalida' }
  }
  if (!ehObj(dado)) return { ok: false, motivo: 'invalida' }
  if (typeof dado.v !== 'number' || !Number.isInteger(dado.v)) return { ok: false, motivo: 'invalida' }
  if (dado.v !== VERSAO_NOTCH) return { ok: false, motivo: 'versao_desconhecida', recebida: dado.v }
  if (typeof dado.tipo !== 'string') return { ok: false, motivo: 'invalida' }
  return { ok: true, mensagem: dado }
}

export function leEntradaNotch(linha: string): LeituraNotch<EntradaNotch> {
  const e = envelope(linha)
  if (!e.ok) return e
  const m = e.mensagem
  const valida = (() => {
    switch (m.tipo) {
      case 'estado':
        return (
          soCampos(m, ['v', 'tipo', 'time', 'pedeVoce']) &&
          ehLista(m.time, LIMITES_NOTCH.time, ehAgente) &&
          ehInteiro(m.pedeVoce, 9999)
        )
      case 'pedidos':
        return soCampos(m, ['v', 'tipo', 'lista']) && ehLista(m.lista, LIMITES_NOTCH.pedidos, ehPedido)
      case 'execucoes':
        return soCampos(m, ['v', 'tipo', 'lista']) && ehLista(m.lista, LIMITES_NOTCH.execucoes, ehExecucao)
      case 'reacao':
        return (
          soCampos(m, ['v', 'tipo', 'agente', 'reacao', 'texto']) &&
          ehTexto(m.agente, LIMITES_NOTCH.nome) &&
          typeof m.reacao === 'string' &&
          REACOES.includes(m.reacao) &&
          ehTexto(m.texto, LIMITES_NOTCH.texto)
        )
      case 'decisao':
        return (
          soCampos(m, ['v', 'tipo', 'id', 'resultado']) &&
          ehId(m.id) &&
          typeof m.resultado === 'string' &&
          RESULTADOS.includes(m.resultado)
        )
      case 'braco':
        return (
          soCampos(m, ['v', 'tipo', 'nome', 'cor', 'chapeu', 'trabalhando']) &&
          ehChapeu(m.chapeu) &&
          ehTexto(m.nome, LIMITES_NOTCH.nome) &&
          ehCor(m.cor) &&
          ehInteiro(m.trabalhando, 9999)
        )
      case 'fala':
        return (
          soCampos(m, ['v', 'tipo', 'n', 'estado', 'texto']) &&
          ehInteiro(m.n, LIMITES_NOTCH.n) &&
          (m.n as number) > 0 &&
          typeof m.estado === 'string' &&
          ESTADOS_FALA.includes(m.estado) &&
          (m.estado === 'respondeu' ? ehTexto(m.texto, LIMITES_NOTCH.fala) : m.texto === undefined)
        )
      case 'telas':
        return (
          soCampos(m, ['v', 'tipo', 'ids']) &&
          'ids' in m &&
          (m.ids === null ||
            (Array.isArray(m.ids) && m.ids.length <= 16 && m.ids.every((x) => ehInteiro(x, 4_294_967_295))))
        )
      case 'prefs':
        return (
          soCampos(m, ['v', 'tipo', 'olhosSeguem', 'reacoes', 'escala', 'idioma']) &&
          typeof m.olhosSeguem === 'boolean' &&
          typeof m.reacoes === 'string' &&
          ['todas', 'poucas', 'nenhuma'].includes(m.reacoes) &&
          (m.escala === undefined || (typeof m.escala === 'number' && m.escala >= 0.8 && m.escala <= 1.3)) &&
          (m.idioma === undefined ||
            (typeof m.idioma === 'string' && (IDIOMAS_DO_NOTCH as readonly string[]).includes(m.idioma)))
        )
      case 'reuniao':
        return soCampos(m, ['v', 'tipo', 'reuniao']) && (m.reuniao === null || ehReuniao(m.reuniao))
      case 'convite':
        return soCampos(m, ['v', 'tipo', 'convite']) && (m.convite === null || ehConvite(m.convite))
      case 'esquecer':
      case 'encerrar':
        return soCampos(m, ['v', 'tipo'])
      default:
        return false
    }
  })()
  return valida ? { ok: true, mensagem: m as unknown as EntradaNotch } : { ok: false, motivo: 'invalida' }
}

export function leSaidaNotch(linha: string): LeituraNotch<SaidaNotch> {
  const e = envelope(linha)
  if (!e.ok) return e
  const m = e.mensagem
  const valida = (() => {
    switch (m.tipo) {
      case 'pronto':
        return (
          soCampos(m, ['v', 'tipo', 'versoes']) &&
          Array.isArray(m.versoes) &&
          m.versoes.length > 0 &&
          m.versoes.length <= 8 &&
          m.versoes.every((x) => ehInteiro(x, 1000))
        )
      case 'permitir':
      case 'recusar':
        return soCampos(m, ['v', 'tipo', 'id', 'versao']) && ehId(m.id) && ehVersao(m.versao)
      case 'abrir':
        return soCampos(m, ['v', 'tipo', 'id']) && (m.id === null || ehId(m.id))
      case 'responder':
        return (
          soCampos(m, ['v', 'tipo', 'id', 'opcao']) &&
          ehId(m.id) &&
          ehInteiro(m.opcao, LIMITES_NOTCH.opcoes - 1)
        )
      case 'falar':
        return (
          soCampos(m, ['v', 'tipo', 'n', 'texto']) &&
          ehInteiro(m.n, LIMITES_NOTCH.n) &&
          (m.n as number) > 0 &&
          ehTexto(m.texto, LIMITES_NOTCH.falar)
        )
      case 'gravar':
        return (
          soCampos(m, ['v', 'tipo', 'id', 'entrar']) &&
          'id' in m &&
          (m.id === null || ehId(m.id)) &&
          typeof m.entrar === 'boolean'
        )
      case 'terminar':
      case 'abrirReuniao':
      case 'esconder':
        return soCampos(m, ['v', 'tipo'])
      case 'dispensar':
        return soCampos(m, ['v', 'tipo', 'id']) && ehId(m.id)
      case 'microfone':
        return (
          soCampos(m, ['v', 'tipo', 'emUso', 'apps']) &&
          typeof m.emUso === 'boolean' &&
          (m.apps === undefined ||
            (Array.isArray(m.apps) && m.apps.length <= 8 && m.apps.every(ehAppNoMicrofone)))
        )
      case 'ignorar':
        return soCampos(m, ['v', 'tipo', 'id']) && ehId(m.id)
      case 'erro':
        return (
          soCampos(m, ['v', 'tipo', 'motivo', 'recebida']) &&
          (m.motivo === 'versao_desconhecida' || m.motivo === 'invalida' || m.motivo === 'longa') &&
          (m.recebida === undefined || (typeof m.recebida === 'number' && Number.isInteger(m.recebida)))
        )
      default:
        return false
    }
  })()
  return valida ? { ok: true, mensagem: m as unknown as SaidaNotch } : { ok: false, motivo: 'invalida' }
}

export function escreveNotch(m: EntradaNotch | SaidaNotch): string {
  const { v, tipo, ...resto } = m
  return `${JSON.stringify({ v, tipo, ...resto })}\n`
}

const SO_NO_APP_NOTCH = /^(cofre_|rodar_comando$)/

export function aprovaSoNoApp(ap: { risco: string; irreversivel?: boolean; ferramenta: string }): boolean {
  return ap.risco === 'alto' || Boolean(ap.irreversivel) || SO_NO_APP_NOTCH.test(ap.ferramenta)
}
