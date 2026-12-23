import type { AnexoDaHabilidade } from './anexosDaHabilidade'
import { CHAPEUS_BROTO, CORES_BROTO, EXPRESSOES_BROTO } from './aparencia'
import { valida } from './cron'
import { traduz } from './i18n'
import { redige } from './logSeguro'
import { type AcessosDoPacote, acessosDoPacote } from './subagenteDoClaudeCode'
import { comTextos } from './textosLazy'
import { valorEmIngles } from './valoresRenomeados'

export const FORMATO_TIME = 'broto.time'

export interface AgenteDoPacote {
  chave: string
  nome: string
  funcao: string
  instrucoes: string
  cor?: string | null
  expressao?: string | null
  chapeu?: string | null
  principal?: boolean
  habilidades: string[]
  acessos?: AcessosDoPacote
  modelo?: string | null
}

export interface HabilidadeDoPacote {
  chave: string
  markdown: string
  anexos?: AnexoDaHabilidade[]
}

export interface CanalDoPacote {
  chave: string
  nome: string
  descricao: string
  agentes: { chave: string; sempre: boolean }[]
}

export interface RotinaDoPacote {
  chave: string
  nome: string
  agente: string
  instrucao: string
  canal: string | null
  quando: string
  em?: string | null
  fuso?: string | null
  ativa: boolean
}

export interface MemoriaDoPacote {
  chave: string
  agente: string | null
  titulo?: string | null
  texto: string
  sempre?: boolean
}

export interface ItemDeFora {
  tipo: string
  rotulo: string
  motivo: string
}

export interface FalhaDoGithub {
  caminho: string
  motivo: string
}

export interface ClaudeCodeDoGithub {
  pacote: PacoteDeTime
  falhas: FalhaDoGithub[]
  cortadas: number
  comAppDoGithub: boolean
  cota: boolean
  lidos: number
}

export interface PreviaSkillsDoGithub {
  fonte: string
  cortadas: number
  comAppDoGithub: boolean
  falhas: FalhaDoGithub[]
  skills: {
    caminho: string
    nome: string
    titulo: string
    descricao: string
    anexos: number
    existe: boolean
  }[]
}

export interface PacoteDeTime {
  formato: typeof FORMATO_TIME
  versao: 1
  origem: { app: string; ref: string; nome: string }
  agentes: AgenteDoPacote[]
  habilidades: HabilidadeDoPacote[]
  canais: CanalDoPacote[]
  rotinas: RotinaDoPacote[]
  memorias: MemoriaDoPacote[]
  deFora: ItemDeFora[]
}

export const LIMITES_PACOTE = {
  agentes: 200,
  habilidades: 300,
  canais: 300,
  rotinas: 1000,
  memorias: 5000,
  instrucoes: 40_000,
  instrucaoRotina: 10_000,
  memoria: 8000,
}

export type LeituraDoPacote =
  | { ok: true; pacote: PacoteDeTime; de: 'broto' | 'bundle' }
  | { ok: false; erro: string }

const obj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const txt = (v: unknown, max = 100_000) => (typeof v === 'string' ? v : '').slice(0, max)
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

export function lePacote(bruto: unknown): LeituraDoPacote {
  if (!obj(bruto)) return { ok: false, erro: traduz('teamExport.error.notTeam') }
  if (bruto.formato === FORMATO_TIME) {
    if (bruto.versao !== 1) return { ok: false, erro: traduz('teamExport.error.newerVersion') }
    return { ok: true, pacote: normalizaArquivoDoBroto(bruto), de: 'broto' }
  }
  if (typeof bruto.format === 'string' && /^[a-z0-9]+\.bundle$/.test(bruto.format)) {
    if (bruto.version !== 1) return { ok: false, erro: traduz('teamExport.error.unsupportedVersion') }
    if (!Array.isArray(bruto.agents)) return { ok: false, erro: traduz('teamExport.error.noAgents') }
    return { ok: true, pacote: deBundle(bruto), de: 'bundle' }
  }
  return { ok: false, erro: traduz('teamExport.error.notTeam') }
}

function normalizaArquivoDoBroto(b: Record<string, unknown>): PacoteDeTime {
  const o = obj(b.origem) ? b.origem : {}
  return {
    formato: FORMATO_TIME,
    versao: 1,
    origem: { app: txt(o.app, 40) || 'broto', ref: txt(o.ref, 500), nome: txt(o.nome, 200) },
    agentes: lista(b.agentes)
      .filter(obj)
      .map((a) => ({
        chave: txt(a.chave, 200),
        nome: txt(a.nome, 200),
        funcao: txt(a.funcao, 500),
        instrucoes: txt(a.instrucoes, 1_000_000),
        cor: txt(a.cor, 40) || null,
        expressao: txt(a.expressao, 40) || null,
        chapeu: txt(a.chapeu, 40) || null,
        principal: a.principal === true,
        habilidades: lista(a.habilidades).map((h) => txt(h, 200)),
        ...(obj(a.acessos) ? { acessos: acessosDoPacote(a.acessos) } : {}),
        ...(typeof a.modelo === 'string' && a.modelo.trim() ? { modelo: txt(a.modelo, 100) } : {}),
      })),
    habilidades: lista(b.habilidades)
      .filter(obj)
      .map((h) => ({
        chave: txt(h.chave, 200),
        markdown: txt(h.markdown, 1_000_000),
        ...(Array.isArray(h.anexos)
          ? {
              anexos: lista(h.anexos)
                .filter(obj)
                .map((x) => ({ caminho: txt(x.caminho, 300), conteudo: txt(x.conteudo, 200_000) })),
            }
          : {}),
      })),
    canais: lista(b.canais)
      .filter(obj)
      .map((c) => ({
        chave: txt(c.chave, 200),
        nome: txt(c.nome, 200),
        descricao: txt(c.descricao, 10_000),
        agentes: lista(c.agentes)
          .filter(obj)
          .map((x) => ({ chave: txt(x.chave, 200), sempre: x.sempre === true })),
      })),
    rotinas: lista(b.rotinas)
      .filter(obj)
      .map((r) => ({
        chave: txt(r.chave, 200),
        nome: txt(r.nome, 500),
        agente: txt(r.agente, 200),
        instrucao: txt(r.instrucao, 100_000),
        canal: typeof r.canal === 'string' ? r.canal : null,
        quando: valorEmIngles('routines.schedule', txt(r.quando, 200)) as string,
        em: typeof r.em === 'string' ? r.em : null,
        fuso: typeof r.fuso === 'string' ? r.fuso : null,
        ativa: r.ativa === true,
      })),
    memorias: lista(b.memorias)
      .filter(obj)
      .map((m) => ({
        chave: txt(m.chave, 200),
        agente: typeof m.agente === 'string' ? m.agente : null,
        titulo: txt(m.titulo, 300) || null,
        texto: txt(m.texto, 100_000),
        ...(m.sempre === true && m.agente == null ? { sempre: true } : {}),
      })),
    deFora: lista(b.deFora)
      .filter(obj)
      .map((d) => ({ tipo: txt(d.tipo, 40), rotulo: txt(d.rotulo, 500), motivo: txt(d.motivo, 200) })),
  }
}

const CORES_DO_BUNDLE: Record<string, (typeof CORES_BROTO)[number]> = {
  sky: 'bleu',
  blue: 'bleu',
  indigo: 'encre',
  violet: 'violet',
  purple: 'violet',
  rose: 'rose',
  pink: 'rose',
  teal: 'turquoise',
  cyan: 'turquoise',
  green: 'vert',
  emerald: 'vert',
  lime: 'vert',
  amber: 'ambre',
  yellow: 'ouro',
  orange: 'orange',
  red: 'rouge',
  brown: 'brun',
  stone: 'brun',
  gray: 'gris',
  slate: 'gris',
}
const EXPRESSOES_DO_BUNDLE: Record<string, (typeof EXPRESSOES_BROTO)[number]> = {
  round: 'neutre',
  wide: 'surpris',
  happy: 'heureux',
  dots: 'curieux',
  sleepy: 'somnolent',
  wink: 'hilare',
  focused: 'attentif',
  calm: 'blase',
}

const DIAS: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 }

const O_QUE_FAZER: Record<string, string> = {
  connection: 'teamExport.todo.connectApps',
  app: 'teamExport.todo.connectApps',
  secret: 'teamExport.todo.vault',
  model: 'teamExport.todo.model',
  computer: 'teamExport.todo.machines',
  file: 'teamExport.todo.file',
  path: 'teamExport.todo.file',
  webhook: 'teamExport.todo.webhook',
}

const POR_QUE_FICOU: Record<string, string> = {
  event_trigger: 'teamExport.left.eventTrigger',
  mail_trigger: 'teamExport.left.mailTrigger',
  other_target: 'teamExport.left.otherTarget',
}

export const textoDoMotivoDeFora = (motivo: string) =>
  motivo.startsWith('teamExport.') ? traduz(motivo) : motivo

export function regraParaCron(r: Record<string, unknown>): string | null {
  const freq = r.freq
  const intervalo = typeof r.interval === 'number' && r.interval > 1 ? r.interval : 1
  const horas = [...(Array.isArray(r.times) ? r.times : []), ...(typeof r.time === 'string' ? [r.time] : [])]
    .filter((h): h is string => typeof h === 'string' && /^\d{1,2}:\d{2}$/.test(h))
    .map((h) => h.split(':').map(Number) as [number, number])
  const minutos = [...new Set(horas.map(([, m]) => m))]
  if (minutos.length > 1) return null
  const min = String(minutos[0] ?? 0)
  const hrs = horas.length ? [...new Set(horas.map(([h]) => h))].sort((a, b) => a - b).join(',') : '9'
  const dias = (Array.isArray(r.byWeekday) ? r.byWeekday : [])
    .map((d) => (typeof d === 'string' ? DIAS[d.slice(-2).toUpperCase()] : undefined))
    .filter((d): d is number => d !== undefined)
  const semana = dias.length ? [...new Set(dias)].sort((a, b) => a - b).join(',') : '*'
  const diasMes = (Array.isArray(r.byMonthDay) ? r.byMonthDay : []).filter(
    (d): d is number => typeof d === 'number' && d >= 1 && d <= 31,
  )
  const meses = (Array.isArray(r.byMonth) ? r.byMonth : []).filter(
    (m): m is number => typeof m === 'number' && m >= 1 && m <= 12,
  )
  if (r.bySetPos != null && !(Array.isArray(r.bySetPos) && r.bySetPos.length === 0)) return null
  let cron: string | null = null
  if (freq === 'hourly') cron = `${min} ${intervalo > 1 ? `*/${intervalo}` : '*'} * * ${semana}`
  else if (freq === 'daily') cron = intervalo > 1 ? null : `${min} ${hrs} * * ${semana}`
  else if (freq === 'weekly')
    cron = intervalo > 1 ? null : `${min} ${hrs} * * ${semana === '*' ? '1' : semana}`
  else if (freq === 'monthly')
    cron = intervalo > 1 || !diasMes.length ? null : `${min} ${hrs} ${diasMes.join(',')} * *`
  else if (freq === 'yearly')
    cron = diasMes.length && meses.length ? `${min} ${hrs} ${diasMes.join(',')} ${meses.join(',')} *` : null
  return cron && valida(cron) === null ? cron : null
}

export function trocaMencoes(texto: string, nomes: Map<string, string>): string {
  if (!nomes.size) return texto
  return texto.replace(
    /(^|[^\w.@/])@([a-z0-9][a-z0-9_.-]*[a-z0-9]|[a-z0-9])(?![\w/-])/gi,
    (todo, antes, h) => {
      const nome = nomes.get(String(h).toLowerCase())
      return nome ? `${antes}@${nome}` : todo
    },
  )
}

export function deBundle(b: Record<string, unknown>): PacoteDeTime {
  const fonte = obj(b.source) ? b.source : {}
  const agentes = lista(b.agents).filter(obj)
  const nomes = new Map<string, string>()
  for (const a of agentes) {
    const h = txt(a.handle, 200).toLowerCase()
    const n = txt(a.name, 200).trim()
    if (h && n && h !== n.toLowerCase()) nomes.set(h, n)
  }
  const m = (s: string) => trocaMencoes(s, nomes)
  const deFora: ItemDeFora[] = []
  const rotinas: RotinaDoPacote[] = []
  for (const r of lista(b.routines).filter(obj)) {
    const t = obj(r.trigger) ? r.trigger : {}
    const nome = txt(r.name, 500)
    let quando: string | null = null
    let em: string | null = null
    let fuso: string | null = null
    if (typeof t.cron === 'string') {
      quando = valida(t.cron.trim()) === null ? t.cron.trim() : null
      fuso = typeof t.timezone === 'string' ? t.timezone : null
    } else if (obj(t.rule)) {
      if (t.rule.freq === 'once') {
        const dia = txt(t.rule.start, 10)
        const hora = txt(t.rule.time, 5) || '09:00'
        if (dia) {
          quando = 'once'
          em = `${dia}T${hora}`
        }
      } else quando = regraParaCron(t.rule)
      fuso = typeof t.rule.timezone === 'string' ? t.rule.timezone : null
    } else if (typeof t.at === 'string') {
      quando = 'once'
      em = t.at
    } else if (t.webhook === true) quando = 'webhook'
    if (!quando) {
      deFora.push({ tipo: 'rotina', rotulo: nome, motivo: 'teamExport.left.schedule' })
      continue
    }
    rotinas.push({
      chave: txt(r.key, 200),
      nome,
      agente: txt(r.agent, 200),
      instrucao: m(txt(r.prompt, 100_000)),
      canal: typeof r.channel === 'string' ? r.channel : null,
      quando,
      em,
      fuso,
      ativa: r.paused !== true,
    })
  }
  for (const t of lista(b.todo).filter(obj)) {
    const tipo = txt(t.kind, 40) || 'configurar'
    deFora.push({ tipo, rotulo: txt(t.label, 500), motivo: O_QUE_FAZER[tipo] ?? 'teamExport.todo.configure' })
  }
  for (const l of lista(b.leftOut).filter(obj)) {
    const motivo = POR_QUE_FICOU[txt(l.reason, 40)] ?? 'teamExport.left.notInFile'
    deFora.push({ tipo: txt(l.kind, 40), rotulo: txt(l.label, 500), motivo })
  }
  return {
    formato: FORMATO_TIME,
    versao: 1,
    origem: { app: txt(fonte.app, 40) || 'bundle', ref: txt(fonte.ref, 500), nome: txt(fonte.name, 200) },
    agentes: agentes.map((a) => {
      const ap = obj(a.appearance) ? a.appearance : {}
      return {
        chave: txt(a.key, 200),
        nome: txt(a.name, 200).trim() || txt(a.handle, 200),
        funcao: txt(a.role, 500),
        instrucoes: m(txt(a.instructions, 1_000_000)),
        cor: CORES_DO_BUNDLE[txt(ap.color, 40)] ?? null,
        expressao: EXPRESSOES_DO_BUNDLE[txt(ap.eyes, 40)] ?? null,
        chapeu: null,
        principal: a.builtin === 'right_hand',
        habilidades: lista(a.skills).map((s) => txt(s, 200)),
      }
    }),
    habilidades: lista(b.skills)
      .filter(obj)
      .map((s) => ({ chave: txt(s.key, 200), markdown: txt(s.markdown, 1_000_000) })),
    canais: lista(b.channels)
      .filter(obj)
      .map((c) => ({
        chave: txt(c.key, 200),
        nome: txt(c.name, 200),
        descricao: m(txt(c.topic, 10_000)),
        agentes: lista(c.agents)
          .filter(obj)
          .map((x) => ({ chave: txt(x.key, 200), sempre: x.autoReply === true })),
      })),
    rotinas,
    memorias: lista(b.notes)
      .filter(obj)
      .map((n) => {
        const titulo = txt(n.title, 300).trim()
        return {
          chave: txt(n.key, 200),
          agente: typeof n.agent === 'string' ? n.agent : null,
          titulo: titulo || null,
          texto: m(txt(n.content, 100_000).trim()),
        }
      }),
    deFora,
  }
}

export type TipoDoItem = 'habilidade' | 'agente' | 'canal' | 'rotina' | 'memoria'
export const ORDEM_DOS_TIPOS: TipoDoItem[] = ['habilidade', 'agente', 'canal', 'rotina', 'memoria']

export type MotivoDoItem =
  | 'existe'
  | 'agente_fora'
  | 'canal_fora'
  | 'habilidade_invalida'
  | 'agenda_invalida'
  | 'repetido'
  | 'falhou'

export interface ItemDoPlano {
  tipo: TipoDoItem
  chave: string
  rotulo: string
  acao: 'criar' | 'atualizar' | 'igual' | 'pular'
  motivo?: MotivoDoItem
  renomeado?: string
  cortado?: string[]
  segredoOculto?: boolean
  adotado?: boolean
  desligada?: boolean
  alvoId?: string
}

export const ROTULO_MOTIVO: Record<MotivoDoItem, string> = comTextos({}, {
  existe: 'teamExport.reason.exists',
  agente_fora: 'teamExport.reason.agentMissing',
  canal_fora: 'teamExport.reason.channelMissing',
  habilidade_invalida: 'teamExport.reason.invalidSkill',
  agenda_invalida: 'teamExport.reason.invalidSchedule',
  repetido: 'teamExport.reason.duplicate',
  falhou: 'teamExport.reason.failed',
} satisfies Record<MotivoDoItem, string>)

export function semSegredo(texto: string): { texto: string; oculto: boolean } {
  const limpo = redige(texto)
  return { texto: limpo, oculto: limpo !== texto }
}

export function impressao(v: unknown): string {
  const s = JSON.stringify(v)
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(36)
}

export function cabe(texto: string, max: number): { texto: string; cortou: boolean } {
  return texto.length > max ? { texto: texto.slice(0, max), cortou: true } : { texto, cortou: false }
}

export const TRECHO_DA_PREVIA = 280

export function pacoteEmTrecho(p: PacoteDeTime, max = TRECHO_DA_PREVIA): PacoteDeTime {
  const corta = (t: string) => {
    const c = cabe(t, max)
    return c.cortou ? `${c.texto.trimEnd()}…` : c.texto
  }
  return {
    ...p,
    agentes: p.agentes.map((a) => ({ ...a, instrucoes: corta(a.instrucoes) })),
    habilidades: p.habilidades.map((h) => ({ ...h, markdown: corta(h.markdown) })),
    memorias: p.memorias.map((m) => ({ ...m, texto: corta(m.texto) })),
  }
}

export function contaPacote(p: PacoteDeTime) {
  return {
    agentes: p.agentes.length,
    habilidades: p.habilidades.length,
    canais: p.canais.length,
    rotinas: p.rotinas.length,
    memorias: p.memorias.length,
    deFora: p.deFora.length,
  }
}

export function aparenciaValida(a: Pick<AgenteDoPacote, 'cor' | 'expressao' | 'chapeu'>) {
  return {
    cor:
      a.cor && (CORES_BROTO as readonly string[]).includes(a.cor)
        ? (a.cor as (typeof CORES_BROTO)[number])
        : null,
    expressao:
      a.expressao && (EXPRESSOES_BROTO as readonly string[]).includes(a.expressao)
        ? (a.expressao as (typeof EXPRESSOES_BROTO)[number])
        : null,
    chapeu:
      a.chapeu && (CHAPEUS_BROTO as readonly string[]).includes(a.chapeu)
        ? (a.chapeu as (typeof CHAPEUS_BROTO)[number])
        : null,
  }
}
