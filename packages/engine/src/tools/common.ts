import { mkdir, open, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { delimiter, dirname, extname, join, relative, resolve, sep } from 'node:path'
import type { Db } from '@broto/db'
import {
  type ActionCategory,
  type Agent,
  cutValueMask,
  type ExecResponse,
  fileSummary,
  type Id,
  type Notice,
  type Order,
  PAGE_LABEL_CHARS,
  PAGE_TEXT_CHARS,
  PAGE_VALUE_CHARS,
  type PageResponse,
  type Part,
  type Risk,
  type Run,
  type ScreenResponse,
  safeEnvironment,
  type TaskProof,
  valueMask,
  type WorkspaceLanguage,
} from '@broto/types'
import type { ProcessManager } from '@broto/types/processes'
import { brake, isHeavy, withCheckedDisk, withPipefail } from '../brake'
import type { TCore } from '../catalogs/core'
import { COMMAND_LIMITS, runWithLimits } from '../command'
import type { EngineMachines, NewEvent } from '../engine/base'
import type { ToolDefinition } from '../history'
import type { ManagementHooks } from '../management/check'
import type { NetworkOptions } from '../safeDestination'
import { sawScreen } from '../screenSeen'
import { awsEnvironment } from '../temporaryAws'

export interface Context {
  db: Db
  agente: Agent
  execucao: Run
  pasta: string
  avisa: (notice: Notice) => void
  idioma?: WorkspaceLanguage
  partes: Part[]
  enfileira: (e: Run) => void
  maquina?: { id: Id; central: EngineMachines }
  cofre?: (itemId: Id) => Promise<string | null>
  credencialGit?: () => Promise<string | null>
  chave?: (name: string) => string | undefined
  paraTrabalho?: (runId: Id) => void
  urlPublica?: string
  processos?: ProcessManager
  chamadaId?: string
  sinal?: AbortSignal
  delega?: (p: DelegationRequest) => Output
  recebe?: (d: NewEvent) => void
  direta?: (personId: Id, agent: Agent) => Id
  ganchos?: ManagementHooks
  comandos?: { segundos: number; maxSaidaKb: number }
  rede?: Omit<NetworkOptions, 'confere'>
  buscaSimilar?: (memories: { id: string; texto: string }[], query: string) => Promise<string[] | null>
}

export interface DelegationRequest {
  agente: string
  pedido: string
  contexto: string
  formato?: string
  limites?: string
  esperar: boolean
  prazoMin: number
  onde?: string
}

export type Output =
  string | { texto: string; imagem?: string; imagemTipo?: string; aguarda?: Id; referencias?: string[] }

export interface Tool extends ToolDefinition {
  grupo: string
  nivel: 'read' | 'write'
  risco: (args: Record<string, unknown>) => Risk
  titulo: (args: Record<string, unknown>, t: TCore) => string
  executa: (ctx: Context, args: Record<string, unknown>) => Promise<Output>
  pedePessoa?: boolean
  actsOnScreen?: boolean
  categoria?: ActionCategory
  deFora?: (args: Record<string, unknown>) => string
  impressao?: string
}

export const text = (v: unknown, defaultValue = '') => (typeof v === 'string' ? v : defaultValue)

export const LIMIT = 20_000

export function inside(folder: string, path: string) {
  const target = resolve(folder, path || '.')
  const rel = relative(folder, target)
  if (rel.startsWith('..') || resolve(folder, rel) !== target)
    throw new Error('path outside the agent folder')
  return target
}

const RESERVED_FOLDER = '.claude'

export function writable(folder: string, path: string) {
  const target = inside(folder, path)
  const parts = relative(folder, target).split(sep)
  if (parts.some((part) => part.toLowerCase() === RESERVED_FOLDER))
    throw new Error(`the ${RESERVED_FOLDER} folder is reserved`)
  return target
}

export const onceKey = (kind: string, target: string, title: string, body = '') =>
  JSON.stringify([kind, target, title.replace(/\s+/g, ' ').trim().toLowerCase(), body.trim()])

export const obj = (props: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  properties: props,
  required: required,
})

export const str = (description: string) => ({ type: 'string', description: description })

export const IMAGE_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}

export function localEnvironment(
  folder: string,
  origin: Record<string, string | undefined>,
  extra: Record<string, string>,
): Record<string, string> {
  const safe = safeEnvironment(origin)
  const tools = join(folder, '.ferramentas')
  return {
    ...safe,
    PATH: [
      join(tools, 'bin'),
      join(tools, 'node_modules', '.bin'),
      join(folder, 'compartilhada', '.ferramentas', 'bin'),
      safe.PATH,
    ]
      .filter(Boolean)
      .join(delimiter),
    NPM_CONFIG_PREFIX: tools,
    ...extra,
  }
}

const RESERVE_EMAIL = 'agente@users.noreply.github.com'

export async function commandEnvironment(ctx: Context, a: Record<string, unknown>) {
  const env: Record<string, string> = {}
  for (const n of Array.isArray(a.segredos) ? a.segredos.map(String) : []) {
    const it = vaultItem(ctx, n)
    const value = await vaultValue(ctx, it.id)
    const aws =
      it.tipo === 'chave' ? await awsEnvironment(value, { sessao: `broto-${ctx.agente.nome}` }) : null
    if (aws) Object.assign(env, aws)
    else env[it.tipo === 'chave' ? it.nome : n.toUpperCase().replace(/[^A-Z0-9_]/g, '_')] = value
  }
  const usedSecrets = Object.keys(env)
  const concealed = Object.values(env)
  if (/\b(git|gh)\b/.test(text(a.comando))) {
    const token = await ctx.credencialGit?.().catch(() => null)
    if (token) {
      Object.assign(env, gitHubEnvironment(token, env))
      usedSecrets.push('Team GitHub')
      concealed.push(token)
    }
  }
  if (/\bgit\b/.test(text(a.comando)) && !env.EMAIL) env.EMAIL = RESERVE_EMAIL
  const hide = valueMask(concealed)
  return { env, segredosUsados: usedSecrets, esconde: hide }
}

export async function runInAgent(
  ctx: Context,
  command: string,
  op: { segredos?: string[]; segundos?: number } = {},
): Promise<CommandResult> {
  if (!isHeavy(command)) return runWithoutBrake(ctx, command, op, prepareCommand(ctx, command, false))
  const key = ctx.maquina?.id ?? 'local'
  const id = `cmd:${crypto.randomUUID()}`
  const slot = await brake.wait(key, id, ctx.agente.nome, command, {
    sinal: ctx.sinal,
    maxMs: 5 * 60_000,
  })
  if (!slot) {
    const base = ctx.comandos ?? COMMAND_LIMITS
    return {
      codigo: 75,
      saida: `[broto] the machine is busy with heavy commands (${brake.whoUse(key).join('; ') || 'other agents'}) and no slot opened within 5 minutes. Nothing ran. Try again later, or carry on with whatever does not need installing, building or testing.`,
      estouro: null,
      lim: { ...base, segundos: op.segundos ?? base.segundos },
    }
  }
  try {
    return await runWithoutBrake(ctx, command, op, prepareCommand(ctx, command, true))
  } finally {
    brake.release(id)
  }
}

export function prepareCommand(ctx: Context, command: string, heavy: boolean) {
  const only = ctx.maquina ? (ctx.db.machine(ctx.maquina.id)?.sistema?.so ?? '') : process.platform
  if (/^win/i.test(only)) return command
  const checked = heavy ? withCheckedDisk(command) : command
  return ctx.maquina ? checked : withPipefail(checked)
}

interface CommandResult {
  codigo: number
  saida: string
  estouro: 'tempo' | 'saida' | null
  lim: { segundos: number; maxSaidaKb: number }
}

async function runWithoutBrake(
  ctx: Context,
  command: string,
  op: { segredos?: string[]; segundos?: number },
  executed: string,
): Promise<CommandResult> {
  const { env, segredosUsados, esconde } = await commandEnvironment(ctx, {
    comando: command,
    segredos: op.segredos ?? [],
  })
  const base = ctx.comandos ?? COMMAND_LIMITS
  const limit = { ...base, segundos: op.segundos ?? base.segundos }
  const trace = (
    r: { codigo: number; estouro: 'tempo' | 'saida' | null; ms: number; bytes: number; retrato?: string },
    where: string,
  ) =>
    ctx.db.register({
      workspaceId: ctx.agente.workspaceId,
      tipo: 'comando.executado',
      atorTipo: 'agent',
      atorId: ctx.agente.id,
      resumo: `${ctx.agente.nome} ran \`${esconde(command).slice(0, 80)}\`: ${
        r.estouro ? `stopped (${r.estouro === 'tempo' ? 'time' : 'output'})` : `exit ${r.codigo}`
      }`,
      dados: {
        execucaoId: ctx.execucao.id,
        comando: esconde(command).slice(0, 2000),
        segredos: segredosUsados,
        onde: where,
        codigo: r.codigo,
        estouro: r.estouro,
        ms: r.ms,
        bytes: r.bytes,
        ...(r.retrato ? { retrato: r.retrato } : {}),
      },
    })
  if (ctx.maquina) {
    const m = ctx.maquina
    await onAir(m, { sinal: ctx.sinal })
    const t0 = Date.now()
    const r = await m.central.request<ExecResponse>(
      m.id,
      {
        tipo: 'exec',
        agente: ctx.agente.id,
        comando: executed,
        env,
        segundos: limit.segundos,
        maxSaidaKb: limit.maxSaidaKb,
      },
      (limit.segundos + 15) * 1000,
    )
    trace(
      {
        codigo: r.codigo,
        estouro: r.estouro ?? null,
        ms: Date.now() - t0,
        bytes: r.saida.length,
        ...(typeof r.retrato === 'string' && /^\d{10,16}-[0-9a-f]{6}$/.test(r.retrato)
          ? { retrato: r.retrato }
          : {}),
      },
      'machine',
    )
    return { codigo: r.codigo, saida: esconde(r.saida), estouro: r.estouro ?? null, lim: limit }
  }
  await mkdir(ctx.pasta, { recursive: true })
  const r = await runWithLimits(
    ['sh', '-c', executed],
    {
      cwd: ctx.pasta,
      env: localEnvironment(ctx.pasta, process.env, env),
      ...(ctx.sinal ? { sinal: ctx.sinal } : {}),
    },
    limit,
  )
  trace(r, 'local')
  return { codigo: r.codigo, saida: esconde(r.saida), estouro: r.estouro, lim: limit }
}

async function fileStart(target: string, format: string, size: number) {
  const f = await open(target, 'r').catch(() => null)
  if (!f) return ''
  try {
    const b = Buffer.alloc(Math.min(4096, size))
    const { bytesRead } = await f.read(b, 0, b.length, 0)
    return fileSummary(format, b.subarray(0, bytesRead), size)
  } finally {
    await f.close()
  }
}

export async function fileDelivery(ctx: Context, path: string, title: string) {
  const target = inside(ctx.pasta, path)
  if (ctx.maquina) {
    const data = await filesOf(ctx).ler(path)
    writable(ctx.pasta, path)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, data)
  }
  const info = await stat(target)
  const format = extname(path).slice(1).toLowerCase() || 'txt'
  const e = ctx.db.createDelivery({
    workspaceId: ctx.agente.workspaceId,
    agenteId: ctx.agente.id,
    execucaoId: ctx.execucao.id,
    titulo: title,
    formato: format,
    caminho: path,
    tamanho: info.size,
  })
  const start = IMAGE_TYPES[`.${format}`] ? '' : await fileStart(target, format, info.size)
  ctx.partes.push({ tipo: 'delivery', entregaId: e.id, titulo: e.titulo, formato: format, resumo: start })
  ctx.avisa({ tipo: 'entrega', entrega: e })
  return e
}

export const timezoneOf = (ctx: Context) =>
  ctx.db.workspace(ctx.agente.workspaceId)?.ajustes.fuso ?? 'America/Sao_Paulo'

export const NUMBER_BY_THE_TASK = {
  tarefa: {
    type: 'number',
    description: 'task number on the board; only needed if you are not working inside it',
  },
}

export function saveProof(
  ctx: Context,
  proof: Omit<TaskProof, 'id' | 'em'>,
  a: Record<string, unknown> = {},
) {
  const t = taskOf(ctx, a)
  const x = ctx.db.updateTask(t.id, {
    provas: [...t.provas, { ...proof, id: crypto.randomUUID(), em: Date.now() }],
  })
  if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
  return x ?? t
}

type FolderItem = { nome: string; pasta: boolean }

export function filesOf(ctx: Context) {
  const local = {
    async listar(path: string): Promise<FolderItem[]> {
      const target = inside(ctx.pasta, path)
      await mkdir(target, { recursive: true })
      const items = await readdir(target, { withFileTypes: true })
      return items.map((i) => ({ nome: i.name, pasta: i.isDirectory() }))
    },
    ler: (path: string) => readFile(inside(ctx.pasta, path)),
    async escrever(path: string, data: Buffer) {
      const target = writable(ctx.pasta, path)
      await mkdir(dirname(target), { recursive: true })
      await writeFile(target, data)
    },
  }
  const m = ctx.maquina
  if (!m) return local
  const request = async <T>(order: { acao: string; caminho: string; base64?: string }) => {
    await onAir(m, { sinal: ctx.sinal })
    inside(ctx.pasta, order.caminho)
    return m.central.request<T>(m.id, { tipo: 'arquivo', agente: ctx.agente.id, ...order } as Order, 60_000)
  }
  return {
    async listar(path: string) {
      return (await request<{ itens: FolderItem[] }>({ acao: 'listar', caminho: path })).itens
    },
    async ler(path: string) {
      try {
        return Buffer.from(
          (await request<{ base64: string }>({ acao: 'ler', caminho: path })).base64,
          'base64',
        )
      } catch (error) {
        const inServer = await local.ler(path).catch(() => null)
        if (inServer) return inServer
        throw error
      }
    },
    async escrever(path: string, data: Buffer) {
      if (data.length > 10 * 1024 * 1024) throw new Error('file larger than 10 MB')
      await request({ acao: 'escrever', caminho: path, base64: data.toString('base64') })
    },
  }
}

export async function onAir(
  m: { id: Id; central: EngineMachines },
  { sinal, semEsperar = false }: { sinal?: AbortSignal; semEsperar?: boolean } = {},
) {
  if (!semEsperar) return m.central.wait(m.id, sinal)
  if (!m.central.enabled(m.id)) throw new Error('your machine is off right now')
}

export const conversation = (ctx: Context) =>
  ctx.execucao.conversaId ? { conversa: ctx.execucao.conversaId } : {}

export const screenKey = (ctx: Context) =>
  `${ctx.maquina?.id}:${ctx.agente.id}:${ctx.execucao.conversaId ?? ''}`

export async function freeMachine(ctx: Context, { semEsperar = false } = {}) {
  const m = ctx.maquina
  if (!m) throw new Error('you do not have a machine; ask someone to turn one on in your profile')
  await onAir(m, { sinal: ctx.sinal, semEsperar })
  const who = m.central.assumedBy(m.id, ctx.agente.id)
  if (who) {
    const name = ctx.db.person(who)?.nome ?? 'a person'
    throw new Error(
      `${name} took over your screen right now. Wait for ${name} to hand it back, or carry on with commands only.`,
    )
  }
  return m
}

export async function photo(ctx: Context, text: string): Promise<Output> {
  const m = await freeMachine(ctx)
  await Bun.sleep(400)
  const e = USED_SECRETS.get(ctx.agente.id)
  if (e) {
    const refuse = (why: string) => `${text} I did not take the picture: ${why}`.trim()
    try {
      await inPage(ctx, { acao: 'ler' })
    } catch {
      return refuse(
        'I could not read the page to check it for vault values. Open a page in the browser and ask again.',
      )
    }
    if (e.leituraCortada) return refuse('the page is too large to check for vault values.')
    if (e.vistoNaPagina)
      return refuse(
        'the page shows a value from the vault. Hide the value (close the "show password" toggle) and ask again.',
      )
    if (e.quadroIlegivel)
      return refuse(
        'the page has an embedded frame I cannot check for vault values. Read the page as text or go to another one.',
      )
  }
  const askedAt = Date.now()
  const t = await m.central.request<ScreenResponse>(
    m.id,
    { tipo: 'tela', agente: ctx.agente.id, ...conversation(ctx) },
    30_000,
  )
  sawScreen(ctx.execucao.id, screenKey(ctx), askedAt)
  return { texto: `${text} Screen of ${t.largura}×${t.altura}.`, imagem: t.png }
}

export function gitHubEnvironment(
  token: string,
  already: Record<string, string> = {},
): Record<string, string> {
  return {
    BROTO_GITHUB_TOKEN: token,
    GIT_TERMINAL_PROMPT: '0',
    GIT_CONFIG_COUNT: '3',
    GIT_CONFIG_KEY_0: 'credential.https://github.com.helper',
    GIT_CONFIG_VALUE_0: '',
    GIT_CONFIG_KEY_1: 'credential.https://github.com.helper',
    GIT_CONFIG_VALUE_1:
      '!f() { test "$1" = get && echo username=x-access-token && echo "password=$BROTO_GITHUB_TOKEN"; }; f',
    GIT_CONFIG_KEY_2: 'url.https://github.com/.insteadOf',
    GIT_CONFIG_VALUE_2: 'git@github.com:',
    ...(already.GH_TOKEN ? {} : { GH_TOKEN: token }),
    ...(already.GITHUB_TOKEN ? {} : { GITHUB_TOKEN: token }),
  }
}

export const OF_MACHINE = new Set([
  'screen_view',
  'screen_click',
  'screen_type',
  'screen_key',
  'screen_scroll',
  'browser_open',
  'cofre_digitar',
  'browser_read',
  'browser_click',
  'browser_fill',
  'ask_help_on_screen',
  'browser_downloads',
  'browser_restart',
  'deliver_downloaded',
])

type PageAction =
  | { acao: 'ler' }
  | { acao: 'clicar'; alvo: string }
  | {
      acao: 'preencher'
      alvo: string
      texto: string
      enviar?: boolean
      campo?: 'senha' | 'usuario'
      site?: string
    }

export async function inPage(ctx: Context, a: PageAction) {
  const m = await freeMachine(ctx)
  try {
    const r = await m.central.request<PageResponse>(
      m.id,
      {
        tipo: 'pagina',
        agente: ctx.agente.id,
        ...conversation(ctx),
        network: machineNetwork(ctx),
        ...a,
      },
      30_000,
    )
    return hidePage(ctx.agente.id, r)
  } catch (e) {
    throw new Error(hideSecrets(ctx.agente.id, (e as Error).message))
  }
}

export async function seenPage(ctx: Context, a: PageAction) {
  const askedAt = Date.now()
  const r = await inPage(ctx, a)
  sawScreen(ctx.execucao.id, screenKey(ctx), askedAt)
  return r
}

interface UsedSecrets {
  valores: Set<string>
  vistoNaPagina: boolean
  leituraCortada: boolean
  quadroIlegivel: boolean
}

const USED_SECRETS = new Map<Id, UsedSecrets>()

const MAX_AGENTS_WITH_SECRETS = 500

function rememberSecret(agentId: Id, value: string) {
  if (value.length < 3) return
  let e = USED_SECRETS.get(agentId)
  if (!e) {
    if (USED_SECRETS.size >= MAX_AGENTS_WITH_SECRETS) {
      const first = USED_SECRETS.keys().next().value
      if (first) USED_SECRETS.delete(first)
    }
    e = { valores: new Set(), vistoNaPagina: false, leituraCortada: false, quadroIlegivel: false }
    USED_SECRETS.set(agentId, e)
  }
  e.valores.add(value)
}

export function hideSecrets(agentId: Id, t: string) {
  const e = USED_SECRETS.get(agentId)
  if (!e) return t
  return valueMask([...e.valores], 3)(t)
}

function hidePage(agentId: Id, r: PageResponse): PageResponse {
  const { naTela = [], naTelaCortada = false, naTelaIlegivel = false, ...p } = r.pagina
  const e = USED_SECRETS.get(agentId)
  if (!e) return { ...r, pagina: p }
  const es = (t: string) => hideSecrets(agentId, t)
  const shown = [JSON.stringify([r.feito, p]), ...naTela]
  const seen = shown.some((t) => es(t) !== t)
  e.vistoNaPagina = seen
  e.leituraCortada = naTelaCortada
  e.quadroIlegivel = naTelaIlegivel
  const values = [...e.valores]
  const cutLabel = cutValueMask(values, PAGE_LABEL_CHARS)
  const cutValue = cutValueMask(values, PAGE_VALUE_CHARS)
  const cutText = cutValueMask(values, PAGE_TEXT_CHARS)
  const label = (t: string) => es(cutLabel(t))
  return {
    ...r,
    feito: es((r.feito ?? '').replace(/"(.*)"/s, (_, quoted: string) => `"${cutLabel(quoted)}"`)),
    pagina: {
      ...p,
      url: es(p.url),
      titulo: es(p.titulo),
      texto: es(cutText(p.texto)),
      links: p.links.map((l) => ({ texto: label(l.texto), href: es(l.href) })),
      campos: p.campos.map((c) => ({
        ...c,
        nome: es(c.nome),
        rotulo: label(c.rotulo),
        ...(c.valor === undefined ? {} : { valor: es(cutValue(c.valor)) }),
      })),
    },
  }
}

export function describePage(p: PageResponse['pagina'], limit: number) {
  const links = p.links
    .filter((l) => l.texto)
    .slice(0, 40)
    .map((l) => `- ${l.texto} → ${l.href}`)
    .join('\n')
  const fields = p.campos
    .slice(0, 40)
    .map((c) => `- ${c.tipo}${c.nome ? ` (${c.nome})` : ''}: ${c.rotulo || 'no label'}`)
    .join('\n')
  return [
    `${p.titulo || 'Untitled'} · ${p.url}`,
    p.texto.length > limit ? `${p.texto.slice(0, limit)}\n[… cut off]` : p.texto,
    links && `Links:\n${links}`,
    fields && `Fields and buttons:\n${fields}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

export async function withPhoto(ctx: Context, t: string): Promise<Output> {
  try {
    const f = await photo(ctx, '')
    return typeof f === 'string' ? t : { texto: t, ...(f.imagem ? { imagem: f.imagem } : {}) }
  } catch {
    return t
  }
}

export function releasedSite(sites: string[] | null, url: string) {
  if (!sites) return true
  let host = ''
  try {
    host = new URL(url).hostname.toLowerCase()
  } catch {
    return false
  }
  return sites.some((d) => {
    const x = d
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/:\d+$/, '')
      .replace(/^\*\./, '')
    return x !== '' && (host === x || host.endsWith(`.${x}`))
  })
}

export function network(ctx: Context): NetworkOptions {
  return agentNetwork(ctx.db, ctx.agente, ctx.rede)
}

export function networkExceptions(db: Pick<Db, 'workspace'>, workspaceId: Id): string[] {
  return db.workspace(workspaceId)?.ajustes.networkExceptions ?? []
}

export function machineNetwork(ctx: Context) {
  return { exceptions: network(ctx).excecoes?.slice() ?? [] }
}

export function agentNetwork(
  db: Pick<Db, 'workspace'>,
  agent: Agent,
  base?: Omit<NetworkOptions, 'confere'>,
): NetworkOptions {
  return {
    ...base,
    excecoes: [...(base?.excecoes ?? []), ...networkExceptions(db, agent.workspaceId)],
    confere: (u) => checkSite(agent, u),
  }
}

export function checkSite(agent: Pick<Agent, 'sitesLiberados'>, url: string) {
  if (!releasedSite(agent.sitesLiberados, url))
    throw new Error(
      `this site is not on your list of allowed sites (${(agent.sitesLiberados ?? []).join(', ') || 'none'}); ask a person to allow it`,
    )
}

export function vaultItem(ctx: Context, name: string) {
  const it = ctx.db.vaultItemByName(ctx.agente.workspaceId, name)
  if (!it) throw new Error(`there is no "${name}" in the vault`)
  if (it.agentes && !it.agentes.includes(ctx.agente.id))
    throw new Error(`you are not allowed to use "${name}"`)
  if (it.expiraEm && it.expiraEm < Date.now())
    throw new Error(`"${name}" has expired; ask a person to replace the value in the vault`)
  return it
}

export async function vaultValue(ctx: Context, id: Id) {
  const v = await ctx.cofre?.(id)
  if (!v) throw new Error('the vault is not available on this server')
  const it = ctx.db.vaultItem(id)
  if (it && (!it.usadoEm || it.usadoEm < Date.now() - 3_600_000))
    ctx.db.register({
      workspaceId: ctx.agente.workspaceId,
      tipo: 'cofre.usado',
      atorTipo: 'agent',
      atorId: ctx.agente.id,
      resumo: `Used ${it.nome}`,
      dados: { itemId: id },
    })
  ctx.db.vaultUsageMark(id)
  rememberSecret(ctx.agente.id, v)
  return v
}

export const readableSize = (b: number) =>
  b < 1024 ? `${b} B` : b < 1024 ** 2 ? `${Math.round(b / 1024)} KB` : `${(b / 1024 ** 2).toFixed(1)} MB`

export const agentFolder = (dataDir: string, agentId: string) => join(dataDir, 'agentes', agentId)

export const attachmentPath = (dataDir: string, workspaceId: string, attachmentId: string) =>
  join(dataDir, 'anexos', workspaceId, attachmentId)

export function taskOf(ctx: Context, a: Record<string, unknown> = {}) {
  const number = Number(a.tarefa)
  if (a.tarefa !== undefined && a.tarefa !== null && a.tarefa !== '') {
    const t = Number.isInteger(number)
      ? ctx.db.tasks(ctx.agente.workspaceId).find((x) => x.numero === number)
      : undefined
    if (!t) throw new Error(`there is no task #${a.tarefa} on the board`)
    return t
  }
  const t = ctx.execucao.tarefaId ? ctx.db.task(ctx.execucao.tarefaId) : null
  if (!t) throw new Error('say which board task, by number, in tarefa (for example tarefa: 3)')
  return t
}
