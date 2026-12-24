import type { WorkspaceLanguage } from '@broto/tipos'
import { en } from './catalogs/en/root'
import { type RootKey, rootTranslator } from './catalogs/root'

export type BarScreen = 'conversa' | 'maquinas' | 'agentes' | 'geral'

export type BarCommand = {
  nome: string
  descricao: string
  telas: BarScreen[] | 'todas'
  permissao: string
  pedeOk: boolean
}

export const BAR_COMMANDS: BarCommand[] = [
  {
    nome: 'ir',
    descricao: 'Opens a screen or conversation',
    telas: 'todas',
    permissao: 'ver',
    pedeOk: false,
  },
  {
    nome: 'nova conversa',
    descricao: 'Starts a new conversation',
    telas: 'todas',
    permissao: 'conversar',
    pedeOk: false,
  },
  {
    nome: 'pausar',
    descricao: 'Pauses the run in progress',
    telas: 'todas',
    permissao: 'conversar',
    pedeOk: false,
  },
  {
    nome: 'continuar',
    descricao: 'Resumes the paused run',
    telas: 'todas',
    permissao: 'conversar',
    pedeOk: false,
  },
  {
    nome: 'assumir',
    descricao: 'Takes control of the machine',
    telas: ['maquinas'],
    permissao: 'maquinas',
    pedeOk: true,
  },
]

export function availableCommands(screen: BarScreen, permissions: string[]): BarCommand[] {
  return BAR_COMMANDS.filter(
    (c) => (c.telas === 'todas' || c.telas.includes(screen)) && permissions.includes(c.permissao),
  )
}

export type Reading =
  | { tipo: 'comando'; comando: BarCommand; argumento: string }
  | { tipo: 'pedido'; texto: string }
  | { tipo: 'desconhecido'; texto: string }

export function readText(text: string, available: BarCommand[]): Reading {
  const t = text.trim()
  if (!t.startsWith('/')) return { tipo: 'pedido', texto: t }
  const body = t.slice(1).trim()
  const lowercase = body.toLowerCase()
  const finding = [...BAR_COMMANDS]
    .sort((a, b) => b.nome.length - a.nome.length)
    .find((c) => lowercase === c.nome || lowercase.startsWith(`${c.nome} `))
  if (!finding || !available.some((d) => d.nome === finding.nome)) {
    return { tipo: 'desconhecido', texto: t }
  }
  return { tipo: 'comando', comando: finding, argumento: body.slice(finding.nome.length).trim() }
}

export type BarRequest = {
  chave: string
  pessoa: string
  texto: string
  tela: BarScreen
  permissoes: string[]
  origem: 'barra'
  idioma?: WorkspaceLanguage
}

export type BarResult =
  | { estado: 'feito'; detalhe?: string }
  | { estado: 'pede_ok'; cartaoId: string }
  | { estado: 'pedido'; detalhe?: string }
  | { estado: 'recusado'; motivo: string }

export type BarHooks = {
  executa: (c: BarCommand, argument: string, p: BarRequest) => Promise<BarResult>
  criaCartao: (c: BarCommand, argument: string, p: BarRequest) => Promise<string>
  enviaASeiva: (text: string, p: BarRequest) => Promise<BarResult>
  registra: (p: BarRequest, r: BarResult, inIn: Date) => void
  erro?: (e: unknown, p: BarRequest) => void
  filtra?: (text: string) => string
}

const DEFAULT_SECRET =
  /\b(sk-[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|Bearer\s+[A-Za-z0-9._-]{16,})/g

export function defaultSecretFilter(text: string): string {
  return text.replace(DEFAULT_SECRET, '[segredo]')
}

const DONE_CEILING = 1000
const VALIDITY_MS = 10 * 60 * 1000

type Done = { assinatura: string; trabalho: Promise<BarResult>; em: number }

export class Bar {
  private feitos = new Map<string, Done>()
  constructor(
    private ganchos: BarHooks,
    private agora: () => Date = () => new Date(),
  ) {}

  execute(p: BarRequest): Promise<BarResult> {
    const key = JSON.stringify([p.pessoa, p.chave])
    const signature = JSON.stringify([p.texto, p.tela, [...p.permissoes].sort()])
    const now = this.agora().getTime()
    this.clear(now)
    const already = this.feitos.get(key)
    if (already) {
      if (already.assinatura !== signature) {
        return Promise.resolve({
          estado: 'recusado',
          motivo: rootTranslator(p.idioma).t('barra.chaveUsada'),
        })
      }
      return already.trabalho
    }
    const work = this.exec(p).then((r) => {
      if (failures.has(r)) this.feitos.delete(key)
      return r
    })
    this.feitos.set(key, { assinatura: signature, trabalho: work, em: now })
    return work
  }

  private clear(now: number) {
    for (const [k, v] of this.feitos) {
      if (now - v.em > VALIDITY_MS) this.feitos.delete(k)
    }
    while (this.feitos.size >= DONE_CEILING) {
      const first = this.feitos.keys().next().value
      if (first === undefined) break
      this.feitos.delete(first)
    }
  }

  private async exec(p: BarRequest): Promise<BarResult> {
    const filter = this.ganchos.filtra ?? defaultSecretFilter
    const clean: BarRequest = { ...p, texto: filter(p.texto) }
    const reading = readText(p.texto, availableCommands(p.tela, p.permissoes))
    let r: BarResult
    try {
      if (reading.tipo === 'desconhecido')
        r = { estado: 'recusado', motivo: rootTranslator(p.idioma).t('barra.indisponivel') }
      else if (reading.tipo === 'pedido') r = await this.ganchos.enviaASeiva(filter(reading.texto), clean)
      else if (reading.comando.pedeOk) {
        r = {
          estado: 'pede_ok',
          cartaoId: await this.ganchos.criaCartao(reading.comando, filter(reading.argumento), clean),
        }
      } else r = await this.ganchos.executa(reading.comando, filter(reading.argumento), clean)
    } catch (e) {
      this.notifyError(e, clean)
      r = { estado: 'recusado', motivo: rootTranslator(p.idioma).t('barra.falhou') }
      failures.add(r)
    }
    try {
      this.ganchos.registra(clean, r, this.agora())
    } catch (e) {
      this.notifyError(e, clean)
    }
    return r
  }

  private notifyError(e: unknown, p: BarRequest) {
    try {
      this.ganchos.erro?.(e, p)
    } catch {}
  }
}

const failures = new WeakSet<BarResult>()

export function commandDescription(c: BarCommand, language?: WorkspaceLanguage): string {
  const key = `barra.desc.${c.nome}`
  if (!(key in en)) return c.descricao
  return rootTranslator(language).t(key as RootKey)
}

export async function runWithoutOk(
  g: BarHooks,
  c: BarCommand,
  argument: string,
  p: BarRequest,
): Promise<BarResult> {
  if (c.pedeOk) return { estado: 'recusado', motivo: rootTranslator(p.idioma).t('barra.precisaOk') }
  return g.executa(c, argument, p)
}
