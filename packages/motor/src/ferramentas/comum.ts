import { mkdir, open, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { delimiter, dirname, extname, join, relative, resolve } from 'node:path'
import type { Banco } from '@broto/db'
import {
  type Agente,
  type Aviso,
  ambienteSeguro,
  type CategoriaAcao,
  type Execucao,
  type Id,
  mascaraValores,
  type Ordem,
  type Parte,
  type ProvaTarefa,
  type RespostaExec,
  type RespostaPagina,
  type RespostaTela,
  type Risco,
  resumoDeArquivo,
} from '@broto/tipos'
import type { GerenteDeProcessos } from '@broto/tipos/processos'
import { ambienteDaAws } from '../awsTemporaria'
import { LIMITES_COMANDO, rodaComLimites } from '../comando'
import type { OpcoesRede } from '../destinoSeguro'
import { comDiscoConferido, comPipefail, ehPesado, freio } from '../freio'
import type { GanchosGestao } from '../gestao/confere'
import type { DefinicaoFerramenta } from '../historico'
import type { MaquinasDoMotor, NovoEvento } from '../motor/base'

export interface Contexto {
  db: Banco
  agente: Agente
  execucao: Execucao
  pasta: string
  avisa: (aviso: Aviso) => void
  partes: Parte[]
  enfileira: (e: Execucao) => void
  maquina?: { id: Id; central: MaquinasDoMotor }
  cofre?: (itemId: Id) => Promise<string | null>
  credencialGit?: () => Promise<string | null>
  chave?: (nome: string) => string | undefined
  paraTrabalho?: (execucaoId: Id) => void
  urlPublica?: string
  processos?: GerenteDeProcessos
  chamadaId?: string
  sinal?: AbortSignal
  delega?: (p: PedidoDelegacao) => Saida
  recebe?: (d: NovoEvento) => void
  direta?: (pessoaId: Id, agente: Agente) => Id
  ganchos?: GanchosGestao
  comandos?: { segundos: number; maxSaidaKb: number }
  rede?: Omit<OpcoesRede, 'confere'>
  buscaSimilar?: (lembrancas: { id: string; texto: string }[], consulta: string) => Promise<string[] | null>
}

export interface PedidoDelegacao {
  agente: string
  pedido: string
  contexto: string
  formato?: string
  limites?: string
  esperar: boolean
  prazoMin: number
  onde?: string
}

export type Saida =
  | string
  | { texto: string; imagem?: string; imagemTipo?: string; aguarda?: Id; referencias?: string[] }

export interface Ferramenta extends DefinicaoFerramenta {
  grupo: string
  nivel: 'ler' | 'escrever'
  risco: (args: Record<string, unknown>) => Risco
  titulo: (args: Record<string, unknown>) => string
  executa: (ctx: Contexto, args: Record<string, unknown>) => Promise<Saida>
  pedePessoa?: boolean
  categoria?: CategoriaAcao
  deFora?: (args: Record<string, unknown>) => string
  impressao?: string
}

export const texto = (v: unknown, padrao = '') => (typeof v === 'string' ? v : padrao)

export const LIMITE = 20_000

export function dentro(pasta: string, caminho: string) {
  const alvo = resolve(pasta, caminho || '.')
  const rel = relative(pasta, alvo)
  if (rel.startsWith('..') || resolve(pasta, rel) !== alvo) throw new Error('path outside the agent folder')
  return alvo
}

export const obj = (props: Record<string, unknown>, obrigatorios: string[] = []) => ({
  type: 'object',
  properties: props,
  required: obrigatorios,
})

export const str = (descricao: string) => ({ type: 'string', description: descricao })

export const TIPOS_DE_IMAGEM: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}

export function ambienteLocal(
  pasta: string,
  origem: Record<string, string | undefined>,
  extra: Record<string, string>,
): Record<string, string> {
  const seguro = ambienteSeguro(origem)
  const ferramentas = join(pasta, '.ferramentas')
  return {
    ...seguro,
    PATH: [
      join(ferramentas, 'bin'),
      join(ferramentas, 'node_modules', '.bin'),
      join(pasta, 'compartilhada', '.ferramentas', 'bin'),
      seguro.PATH,
    ]
      .filter(Boolean)
      .join(delimiter),
    NPM_CONFIG_PREFIX: ferramentas,
    ...extra,
  }
}

const EMAIL_DE_RESERVA = 'agente@users.noreply.github.com'

export async function ambienteDoComando(ctx: Contexto, a: Record<string, unknown>) {
  const env: Record<string, string> = {}
  for (const n of Array.isArray(a.segredos) ? a.segredos.map(String) : []) {
    const it = itemDoCofre(ctx, n)
    const valor = await valorDoCofre(ctx, it.id)
    const aws =
      it.tipo === 'chave' ? await ambienteDaAws(valor, { sessao: `broto-${ctx.agente.nome}` }) : null
    if (aws) Object.assign(env, aws)
    else env[it.tipo === 'chave' ? it.nome : n.toUpperCase().replace(/[^A-Z0-9_]/g, '_')] = valor
  }
  const segredosUsados = Object.keys(env)
  const ocultos = Object.values(env)
  if (/\b(git|gh)\b/.test(texto(a.comando))) {
    const token = await ctx.credencialGit?.().catch(() => null)
    if (token) {
      Object.assign(env, ambienteGitHub(token, env))
      segredosUsados.push('Team GitHub')
      ocultos.push(token)
    }
  }
  if (/\bgit\b/.test(texto(a.comando)) && !env.EMAIL) env.EMAIL = EMAIL_DE_RESERVA
  const esconde = mascaraValores(ocultos)
  return { env, segredosUsados, esconde }
}

export async function rodaNoAgente(
  ctx: Contexto,
  comando: string,
  op: { segredos?: string[]; segundos?: number } = {},
): Promise<ResultadoComando> {
  if (!ehPesado(comando)) return rodaSemFreio(ctx, comando, op, preparaComando(ctx, comando, false))
  const chave = ctx.maquina?.id ?? 'local'
  const id = `cmd:${crypto.randomUUID()}`
  const vaga = await freio.espera(chave, id, ctx.agente.nome, comando, {
    sinal: ctx.sinal,
    maxMs: 5 * 60_000,
  })
  if (!vaga) {
    const base = ctx.comandos ?? LIMITES_COMANDO
    return {
      codigo: 75,
      saida: `[broto] the machine is busy with heavy commands (${freio.quemUsa(chave).join('; ') || 'other agents'}) and no slot opened within 5 minutes. Nothing ran. Try again later, or carry on with whatever does not need installing, building or testing.`,
      estouro: null,
      lim: { ...base, segundos: op.segundos ?? base.segundos },
    }
  }
  try {
    return await rodaSemFreio(ctx, comando, op, preparaComando(ctx, comando, true))
  } finally {
    freio.libera(id)
  }
}

export function preparaComando(ctx: Contexto, comando: string, pesado: boolean) {
  const so = ctx.maquina ? (ctx.db.maquina(ctx.maquina.id)?.sistema?.so ?? '') : process.platform
  if (/^win/i.test(so)) return comando
  const conferido = pesado ? comDiscoConferido(comando) : comando
  return ctx.maquina ? conferido : comPipefail(conferido)
}

interface ResultadoComando {
  codigo: number
  saida: string
  estouro: 'tempo' | 'saida' | null
  lim: { segundos: number; maxSaidaKb: number }
}

async function rodaSemFreio(
  ctx: Contexto,
  comando: string,
  op: { segredos?: string[]; segundos?: number },
  executado: string,
): Promise<ResultadoComando> {
  const { env, segredosUsados, esconde } = await ambienteDoComando(ctx, {
    comando,
    segredos: op.segredos ?? [],
  })
  const base = ctx.comandos ?? LIMITES_COMANDO
  const lim = { ...base, segundos: op.segundos ?? base.segundos }
  const rastro = (
    r: { codigo: number; estouro: 'tempo' | 'saida' | null; ms: number; bytes: number; retrato?: string },
    onde: string,
  ) =>
    ctx.db.registra({
      workspaceId: ctx.agente.workspaceId,
      tipo: 'comando.executado',
      atorTipo: 'agente',
      atorId: ctx.agente.id,
      resumo: `${ctx.agente.nome} ran \`${esconde(comando).slice(0, 80)}\`: ${
        r.estouro ? `stopped (${r.estouro === 'tempo' ? 'time' : 'output'})` : `exit ${r.codigo}`
      }`,
      dados: {
        execucaoId: ctx.execucao.id,
        comando: esconde(comando).slice(0, 2000),
        segredos: segredosUsados,
        onde,
        codigo: r.codigo,
        estouro: r.estouro,
        ms: r.ms,
        bytes: r.bytes,
        ...(r.retrato ? { retrato: r.retrato } : {}),
      },
    })
  if (ctx.maquina) {
    const m = ctx.maquina
    await noAr(m, { sinal: ctx.sinal })
    const t0 = Date.now()
    const r = await m.central.pede<RespostaExec>(
      m.id,
      {
        tipo: 'exec',
        agente: ctx.agente.id,
        comando: executado,
        env,
        segundos: lim.segundos,
        maxSaidaKb: lim.maxSaidaKb,
      },
      (lim.segundos + 15) * 1000,
    )
    rastro(
      {
        codigo: r.codigo,
        estouro: r.estouro ?? null,
        ms: Date.now() - t0,
        bytes: r.saida.length,
        ...(typeof r.retrato === 'string' && /^\d{10,16}-[0-9a-f]{6}$/.test(r.retrato)
          ? { retrato: r.retrato }
          : {}),
      },
      'maquina',
    )
    return { codigo: r.codigo, saida: esconde(r.saida), estouro: r.estouro ?? null, lim }
  }
  await mkdir(ctx.pasta, { recursive: true })
  const r = await rodaComLimites(
    ['sh', '-c', executado],
    {
      cwd: ctx.pasta,
      env: ambienteLocal(ctx.pasta, process.env, env),
      ...(ctx.sinal ? { sinal: ctx.sinal } : {}),
    },
    lim,
  )
  rastro(r, 'local')
  return { codigo: r.codigo, saida: esconde(r.saida), estouro: r.estouro, lim }
}

async function comecoDoArquivo(alvo: string, formato: string, tamanho: number) {
  const f = await open(alvo, 'r').catch(() => null)
  if (!f) return ''
  try {
    const b = Buffer.alloc(Math.min(4096, tamanho))
    const { bytesRead } = await f.read(b, 0, b.length, 0)
    return resumoDeArquivo(formato, b.subarray(0, bytesRead), tamanho)
  } finally {
    await f.close()
  }
}

export async function entregaDoArquivo(ctx: Contexto, caminho: string, titulo: string) {
  const alvo = dentro(ctx.pasta, caminho)
  if (ctx.maquina) {
    const dados = await arquivosDe(ctx).ler(caminho)
    await mkdir(dirname(alvo), { recursive: true })
    await writeFile(alvo, dados)
  }
  const info = await stat(alvo)
  const formato = extname(caminho).slice(1).toLowerCase() || 'txt'
  const e = ctx.db.criaEntrega({
    workspaceId: ctx.agente.workspaceId,
    agenteId: ctx.agente.id,
    execucaoId: ctx.execucao.id,
    titulo,
    formato,
    caminho,
    tamanho: info.size,
  })
  const inicio = TIPOS_DE_IMAGEM[`.${formato}`] ? '' : await comecoDoArquivo(alvo, formato, info.size)
  ctx.partes.push({ tipo: 'entrega', entregaId: e.id, titulo: e.titulo, formato, resumo: inicio })
  ctx.avisa({ tipo: 'entrega', entrega: e })
  return e
}

export const fusoDe = (ctx: Contexto) =>
  ctx.db.workspace(ctx.agente.workspaceId)?.ajustes.fuso ?? 'America/Sao_Paulo'

export const TAREFA_PELO_NUMERO = {
  tarefa: {
    type: 'number',
    description: 'task number on the board; only needed if you are not working inside it',
  },
}

export function guardaProva(
  ctx: Contexto,
  prova: Omit<ProvaTarefa, 'id' | 'em'>,
  a: Record<string, unknown> = {},
) {
  const t = tarefaDa(ctx, a)
  const x = ctx.db.atualizaTarefa(t.id, {
    provas: [...t.provas, { ...prova, id: crypto.randomUUID(), em: Date.now() }],
  })
  if (x) ctx.avisa({ tipo: 'tarefa', tarefa: x })
  return x ?? t
}

type ItemDePasta = { nome: string; pasta: boolean }

export function arquivosDe(ctx: Contexto) {
  const local = {
    async listar(caminho: string): Promise<ItemDePasta[]> {
      const alvo = dentro(ctx.pasta, caminho)
      await mkdir(alvo, { recursive: true })
      const itens = await readdir(alvo, { withFileTypes: true })
      return itens.map((i) => ({ nome: i.name, pasta: i.isDirectory() }))
    },
    ler: (caminho: string) => readFile(dentro(ctx.pasta, caminho)),
    async escrever(caminho: string, dados: Buffer) {
      const alvo = dentro(ctx.pasta, caminho)
      await mkdir(dirname(alvo), { recursive: true })
      await writeFile(alvo, dados)
    },
  }
  const m = ctx.maquina
  if (!m) return local
  const pede = async <T>(ordem: { acao: string; caminho: string; base64?: string }) => {
    await noAr(m, { sinal: ctx.sinal })
    dentro(ctx.pasta, ordem.caminho)
    return m.central.pede<T>(m.id, { tipo: 'arquivo', agente: ctx.agente.id, ...ordem } as Ordem, 60_000)
  }
  return {
    async listar(caminho: string) {
      return (await pede<{ itens: ItemDePasta[] }>({ acao: 'listar', caminho })).itens
    },
    async ler(caminho: string) {
      try {
        return Buffer.from((await pede<{ base64: string }>({ acao: 'ler', caminho })).base64, 'base64')
      } catch (erro) {
        const noServidor = await local.ler(caminho).catch(() => null)
        if (noServidor) return noServidor
        throw erro
      }
    },
    async escrever(caminho: string, dados: Buffer) {
      if (dados.length > 10 * 1024 * 1024) throw new Error('file larger than 10 MB')
      await pede({ acao: 'escrever', caminho, base64: dados.toString('base64') })
    },
  }
}

export async function noAr(
  m: { id: Id; central: MaquinasDoMotor },
  { sinal, semEsperar = false }: { sinal?: AbortSignal; semEsperar?: boolean } = {},
) {
  if (m.central.espera && !semEsperar) return m.central.espera(m.id, sinal)
  if (!m.central.ligada(m.id)) throw new Error('your machine is off right now')
}

export const conv = (ctx: Contexto) => (ctx.execucao.conversaId ? { conversa: ctx.execucao.conversaId } : {})

export async function maquinaLivre(ctx: Contexto, { semEsperar = false } = {}) {
  const m = ctx.maquina
  if (!m) throw new Error('you do not have a machine; ask someone to turn one on in your profile')
  await noAr(m, { sinal: ctx.sinal, semEsperar })
  const quem = m.central.assumidaPor(m.id, ctx.agente.id)
  if (quem) {
    const nome = ctx.db.pessoa(quem)?.nome ?? 'a person'
    throw new Error(
      `${nome} took over your screen right now. Wait for ${nome} to hand it back, or carry on with commands only.`,
    )
  }
  return m
}

export async function foto(ctx: Contexto, texto: string): Promise<Saida> {
  const m = await maquinaLivre(ctx)
  const e = SEGREDOS_USADOS.get(ctx.agente.id)
  if (e) {
    try {
      await naPagina(ctx, { acao: 'ler' })
    } catch {
      e.vistoNaPagina = false
    }
    if (e.vistoNaPagina)
      return `${texto} I did not take the picture: the page shows a value from the vault. Hide the value (close the "show password" toggle) and ask again.`.trim()
  }
  await Bun.sleep(400)
  const t = await m.central.pede<RespostaTela>(
    m.id,
    { tipo: 'tela', agente: ctx.agente.id, ...conv(ctx) },
    30_000,
  )
  return { texto: `${texto} Screen of ${t.largura}×${t.altura}.`, imagem: t.png }
}

export function ambienteGitHub(token: string, ja: Record<string, string> = {}): Record<string, string> {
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
    ...(ja.GH_TOKEN ? {} : { GH_TOKEN: token }),
    ...(ja.GITHUB_TOKEN ? {} : { GITHUB_TOKEN: token }),
  }
}

export const DA_MAQUINA = new Set([
  'tela_ver',
  'tela_clicar',
  'tela_digitar',
  'tela_tecla',
  'tela_rolar',
  'navegador_abrir',
  'cofre_digitar',
  'navegador_ler',
  'navegador_clicar',
  'navegador_preencher',
  'pedir_ajuda_na_tela',
  'navegador_baixados',
  'navegador_reiniciar',
  'entregar_baixado',
])

type AcaoPagina =
  | { acao: 'ler' }
  | { acao: 'clicar'; alvo: string }
  | { acao: 'preencher'; alvo: string; texto: string; enviar?: boolean; campo?: 'senha' | 'usuario' }

export async function naPagina(ctx: Contexto, a: AcaoPagina) {
  const m = await maquinaLivre(ctx)
  try {
    const r = await m.central.pede<RespostaPagina>(
      m.id,
      { tipo: 'pagina', agente: ctx.agente.id, ...conv(ctx), ...a },
      30_000,
    )
    return escondePagina(ctx.agente.id, r)
  } catch (e) {
    throw new Error(escondeSegredos(ctx.agente.id, (e as Error).message))
  }
}

const SEGREDOS_USADOS = new Map<Id, { valores: Set<string>; vistoNaPagina: boolean }>()

const MAX_AGENTES_COM_SEGREDOS = 500

function lembraSegredo(agenteId: Id, valor: string) {
  if (valor.length < 3) return
  let e = SEGREDOS_USADOS.get(agenteId)
  if (!e) {
    if (SEGREDOS_USADOS.size >= MAX_AGENTES_COM_SEGREDOS) {
      const primeiro = SEGREDOS_USADOS.keys().next().value
      if (primeiro) SEGREDOS_USADOS.delete(primeiro)
    }
    e = { valores: new Set(), vistoNaPagina: false }
    SEGREDOS_USADOS.set(agenteId, e)
  }
  e.valores.add(valor)
}

export function escondeSegredos(agenteId: Id, t: string) {
  const e = SEGREDOS_USADOS.get(agenteId)
  if (!e) return t
  return mascaraValores([...e.valores], 3)(t)
}

function escondePagina(agenteId: Id, r: RespostaPagina): RespostaPagina {
  const e = SEGREDOS_USADOS.get(agenteId)
  if (!e) return r
  const es = (t: string) => escondeSegredos(agenteId, t)
  const p = r.pagina
  const visto = es(JSON.stringify([r.feito, p])) !== JSON.stringify([r.feito, p])
  e.vistoNaPagina = visto
  return {
    ...r,
    feito: es(r.feito ?? ''),
    pagina: {
      ...p,
      url: es(p.url),
      titulo: es(p.titulo),
      texto: es(p.texto),
      links: p.links.map((l) => ({ texto: es(l.texto), href: es(l.href) })),
      campos: p.campos.map((c) => ({
        ...c,
        nome: es(c.nome),
        rotulo: es(c.rotulo),
        ...(c.valor === undefined ? {} : { valor: es(c.valor) }),
      })),
    },
  }
}

export function descrevePagina(p: RespostaPagina['pagina'], limite: number) {
  const links = p.links
    .filter((l) => l.texto)
    .slice(0, 40)
    .map((l) => `- ${l.texto} → ${l.href}`)
    .join('\n')
  const campos = p.campos
    .slice(0, 40)
    .map((c) => `- ${c.tipo}${c.nome ? ` (${c.nome})` : ''}: ${c.rotulo || 'no label'}`)
    .join('\n')
  return [
    `${p.titulo || 'Untitled'} · ${p.url}`,
    p.texto.length > limite ? `${p.texto.slice(0, limite)}\n[… cut off]` : p.texto,
    links && `Links:\n${links}`,
    campos && `Fields and buttons:\n${campos}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

export async function comFoto(ctx: Contexto, t: string): Promise<Saida> {
  try {
    const f = await foto(ctx, '')
    return typeof f === 'string' ? t : { texto: t, ...(f.imagem ? { imagem: f.imagem } : {}) }
  } catch {
    return t
  }
}

export function siteLiberado(sites: string[] | null, url: string) {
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

export function rede(ctx: Contexto): OpcoesRede {
  return redeDoAgente(ctx.agente, ctx.rede)
}

export function redeDoAgente(agente: Agente, base?: Omit<OpcoesRede, 'confere'>): OpcoesRede {
  const doAgente = (agente.sitesLiberados ?? []).map((d) =>
    d
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, ''),
  )
  return {
    ...base,
    excecoes: [...(base?.excecoes ?? []), ...doAgente.filter(Boolean)],
    confere: (u) => confereSite(agente, u),
  }
}

export function confereSite(agente: Pick<Agente, 'sitesLiberados'>, url: string) {
  if (!siteLiberado(agente.sitesLiberados, url))
    throw new Error(
      `this site is not on your list of allowed sites (${(agente.sitesLiberados ?? []).join(', ') || 'none'}); ask a person to allow it`,
    )
}

export function itemDoCofre(ctx: Contexto, nome: string) {
  const it = ctx.db.itemCofrePorNome(ctx.agente.workspaceId, nome)
  if (!it) throw new Error(`there is no "${nome}" in the vault`)
  if (it.agentes && !it.agentes.includes(ctx.agente.id))
    throw new Error(`you are not allowed to use "${nome}"`)
  if (it.expiraEm && it.expiraEm < Date.now())
    throw new Error(`"${nome}" has expired; ask a person to replace the value in the vault`)
  return it
}

export async function valorDoCofre(ctx: Contexto, id: Id) {
  const v = await ctx.cofre?.(id)
  if (!v) throw new Error('the vault is not available on this server')
  const it = ctx.db.itemCofre(id)
  if (it && (!it.usadoEm || it.usadoEm < Date.now() - 3_600_000))
    ctx.db.registra({
      workspaceId: ctx.agente.workspaceId,
      tipo: 'cofre.usado',
      atorTipo: 'agente',
      atorId: ctx.agente.id,
      resumo: `Used ${it.nome}`,
      dados: { itemId: id },
    })
  ctx.db.marcaUsoCofre(id)
  lembraSegredo(ctx.agente.id, v)
  return v
}

export const tamanhoLegivel = (b: number) =>
  b < 1024 ? `${b} B` : b < 1024 ** 2 ? `${Math.round(b / 1024)} KB` : `${(b / 1024 ** 2).toFixed(1)} MB`

export const pastaDoAgente = (dataDir: string, agenteId: string) => join(dataDir, 'agentes', agenteId)

export const caminhoDoAnexo = (dataDir: string, workspaceId: string, anexoId: string) =>
  join(dataDir, 'anexos', workspaceId, anexoId)

export function tarefaDa(ctx: Contexto, a: Record<string, unknown> = {}) {
  const numero = Number(a.tarefa)
  if (a.tarefa !== undefined && a.tarefa !== null && a.tarefa !== '') {
    const t = Number.isInteger(numero)
      ? ctx.db.tarefas(ctx.agente.workspaceId).find((x) => x.numero === numero)
      : undefined
    if (!t) throw new Error(`there is no task #${a.tarefa} on the board`)
    return t
  }
  const t = ctx.execucao.tarefaId ? ctx.db.tarefa(ctx.execucao.tarefaId) : null
  if (!t) throw new Error('say which board task, by number, in tarefa (for example tarefa: 3)')
  return t
}
