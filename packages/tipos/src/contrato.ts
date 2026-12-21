import { type AmbienteDoProjeto, problemasNoAmbiente } from './ambienteDoProjeto'
import { traduz } from './i18n'

export * from './ambienteDoProjeto'

export interface PortaoContrato {
  nome: string
  comando: string
  segundos?: number
}

interface BaseDaRegra {
  id: string
  arquivos: string[]
  mensagem: string
}

export interface RegraDePadrao extends BaseDaRegra {
  padrao: string
  tipo?: 'conteudo' | 'arquivo'
  exemplos?: ExemplosDaRegra
}

export interface RegraDeLinhas extends BaseDaRegra {
  tipo: 'linhas'
  limite: number
  exemplos?: ExemplosDeLinhas
}

export type RegraContrato = RegraDePadrao | RegraDeLinhas

export type TipoDeRegra = NonNullable<RegraContrato['tipo']>

export interface ExemplosDaRegra {
  casa: string[]
  naoCasa: string[]
}

export interface ExemplosDeLinhas {
  casa: number[]
  naoCasa: number[]
}

export const MAXIMO_DE_LINHAS_NA_PROVA = 100_000

export const PRAZO_DOS_EXEMPLOS = '2027-03-31'

export const exemplosObrigatorios = (agora: number) =>
  agora > Date.parse(`${PRAZO_DOS_EXEMPLOS}T23:59:59.999-03:00`)

export interface OpcoesDaValidacao {
  exigeExemplos?: boolean
}

export interface ProvasContrato {
  construir?: string
  iniciar?: string
  endereco: string
  funcoes?: string[]
  antesDeAbrir?: string
}

export interface FuncaoDoMapa {
  id: string
  nome: string
  rota: string
  oQue: string
  pilotagem?: PilotagemDaFuncao
}

export type AlvoPiloto =
  | { papel: string; nome?: string }
  | { rotulo: string }
  | { acao: string }
  | { texto: string }

export type PassoPiloto =
  | { clicar: AlvoPiloto }
  | { digitar: string; em: AlvoPiloto }
  | { tecla: TeclaPiloto }
  | { esperar: AlvoPiloto }
  | { retrato: string }

export const TECLAS_PILOTO = ['Enter', 'Escape', 'Tab', 'ArrowDown', 'ArrowUp'] as const

export type TeclaPiloto = (typeof TECLAS_PILOTO)[number]

export const PAPEIS_PILOTO = [
  'button',
  'link',
  'tab',
  'textbox',
  'heading',
  'checkbox',
  'menuitem',
  'option',
] as const

export interface PilotagemDaFuncao {
  comoChegar: string[]
  partida?: string
  passos: PassoPiloto[]
  efeito: { oQue: string; rota?: string; ver?: AlvoPiloto[] }
}

export function problemasNoAlvo(bruto: unknown, onde: string): string[] {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto))
    return [`${onde}: target is an object with papel, rotulo, acao or texto`]
  const a = bruto as Record<string, unknown>
  const chaves = ['papel', 'rotulo', 'acao', 'texto'].filter((k) => a[k] !== undefined)
  if (chaves.length !== 1) return [`${onde}: target has exactly one of papel, rotulo, acao or texto`]
  const k = chaves[0] as string
  if (!ehTexto(a[k])) return [`${onde}.${k} needs text`]
  if (k === 'papel' && !(PAPEIS_PILOTO as readonly string[]).includes(a.papel as string))
    return [`${onde}.papel is one of ${PAPEIS_PILOTO.join(', ')}`]
  if (a.nome !== undefined && (k !== 'papel' || !ehTexto(a.nome)))
    return [`${onde}.nome only works with papel`]
  return []
}

function problemasNoPasso(bruto: unknown, onde: string): string[] {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return [`${onde}: step is an object`]
  const p = bruto as Record<string, unknown>
  if (p.clicar !== undefined) return problemasNoAlvo(p.clicar, `${onde}.clicar`)
  if (p.esperar !== undefined) return problemasNoAlvo(p.esperar, `${onde}.esperar`)
  if (p.digitar !== undefined)
    return [
      ...(typeof p.digitar === 'string' ? [] : [`${onde}.digitar needs the text`]),
      ...problemasNoAlvo(p.em, `${onde}.em`),
    ]
  if (p.tecla !== undefined)
    return (TECLAS_PILOTO as readonly unknown[]).includes(p.tecla)
      ? []
      : [`${onde}.tecla is one of ${TECLAS_PILOTO.join(', ')}`]
  if (p.retrato !== undefined)
    return ehTexto(p.retrato) && ID.test(p.retrato)
      ? []
      : [`${onde}.retrato is a lowercase name with hyphens`]
  return [`${onde}: step is clicar, digitar, tecla, esperar or retrato`]
}

export function problemasNaPilotagem(bruto: unknown, onde: string): string[] {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return [`${onde}: pilotagem is an object`]
  const p = bruto as Record<string, unknown>
  const erros: string[] = []
  if (!Array.isArray(p.comoChegar) || !p.comoChegar.length || !p.comoChegar.every(ehTexto))
    erros.push(`${onde}.comoChegar is the list of the path, from the point of view of whoever uses it`)
  if (p.partida !== undefined && !(ehTexto(p.partida) && p.partida.startsWith('/')))
    erros.push(`${onde}.partida starts with /`)
  if (!Array.isArray(p.passos) || !p.passos.length) erros.push(`${onde}.passos needs at least one step`)
  else for (const [i, x] of p.passos.entries()) erros.push(...problemasNoPasso(x, `${onde}.passos[${i}]`))
  const e = (p.efeito ?? null) as Record<string, unknown> | null
  if (!e || !ehTexto(e.oQue)) erros.push(`${onde}.efeito.oQue says what is seen at the end`)
  else {
    if (e.rota !== undefined && !(ehTexto(e.rota) && e.rota.startsWith('/')))
      erros.push(`${onde}.efeito.rota starts with /`)
    if (e.ver !== undefined && !Array.isArray(e.ver)) erros.push(`${onde}.efeito.ver is a list of targets`)
    else
      for (const [i, a] of ((e.ver as unknown[]) ?? []).entries())
        erros.push(...problemasNoAlvo(a, `${onde}.efeito.ver[${i}]`))
    if (e.rota === undefined && !(e.ver as unknown[] | undefined)?.length)
      erros.push(`${onde}.efeito needs rota or ver to check`)
  }
  return erros
}

export interface MapaFuncoes {
  versao: 1
  funcoes: FuncaoDoMapa[]
}

export function validaMapa(bruto: unknown): { ok: true; mapa: MapaFuncoes } | { ok: false; erros: string[] } {
  const erros: string[] = []
  const b = (bruto ?? {}) as Record<string, unknown>
  if (b.versao !== 1) erros.push('versao must be 1')
  if (!Array.isArray(b.funcoes) || !b.funcoes.length) erros.push('funcoes must be a list with at least one')
  const ids = new Set<string>()
  for (const [i, f] of (Array.isArray(b.funcoes) ? b.funcoes : []).entries()) {
    const x = (f ?? {}) as Record<string, unknown>
    if (!ehTexto(x.id) || !ID.test(x.id)) erros.push(`funcoes[${i}]: id in lowercase with hyphens`)
    else if (ids.has(x.id)) erros.push(`funcoes[${i}]: duplicate id "${x.id}"`)
    else ids.add(x.id)
    if (!ehTexto(x.nome)) erros.push(`funcoes[${i}]: missing name`)
    if (!ehTexto(x.rota) || !x.rota.startsWith('/')) erros.push(`funcoes[${i}]: rota starts with /`)
    if (!ehTexto(x.oQue)) erros.push(`funcoes[${i}]: missing what the person does there`)
    if (x.pilotagem !== undefined) erros.push(...problemasNaPilotagem(x.pilotagem, `funcoes[${i}].pilotagem`))
  }
  if (erros.length) return { ok: false, erros }
  return { ok: true, mapa: b as unknown as MapaFuncoes }
}

export const enderecoDaRota = (endereco: string, rota: string) =>
  endereco.includes('{rota}') ? endereco.replace('{rota}', rota) : `${endereco.replace(/\/$/, '')}${rota}`

export type NivelConfianca = 0 | 1 | 2 | 3

export interface ContratoProjeto {
  versao: 1
  portoes: PortaoContrato[]
  regras: RegraContrato[]
  catraca?: string
  mapa?: string
  desempenho?: string
  provas?: ProvasContrato
  confianca?: { nivel: NivelConfianca }
  ambiente?: AmbienteDoProjeto
}

export const ARQUIVO_CONTRATO = 'broto.json'
export const CATRACA_PADRAO = 'broto.catraca.json'
export const DESEMPENHO_PADRAO = 'broto.desempenho.json'

export type Catraca = Record<string, Record<string, number>>

export interface Achado {
  regra: string
  arquivo: string
  linha: number
  trecho: string
  ocorrencias?: number
}

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/

const ehTexto = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0

export function validaContrato(
  bruto: unknown,
  opcoes: OpcoesDaValidacao = {},
): { ok: true; contrato: ContratoProjeto } | { ok: false; erros: string[] } {
  const erros: string[] = []
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto))
    return { ok: false, erros: ['broto.json must be an object'] }
  const b = bruto as Record<string, unknown>
  if (b.versao !== 1) erros.push('versao must be 1')
  const portoes = Array.isArray(b.portoes) ? b.portoes : []
  if (b.portoes !== undefined && !Array.isArray(b.portoes)) erros.push('portoes must be a list')
  const nomes = new Set<string>()
  portoes.forEach((p, i) => {
    const x = p as Record<string, unknown>
    if (!ehTexto(x?.nome)) erros.push(`portoes[${i}]: missing name`)
    else if (nomes.has(x.nome)) erros.push(`portoes[${i}]: duplicate name "${x.nome}"`)
    else nomes.add(x.nome)
    if (!ehTexto(x?.comando)) erros.push(`portoes[${i}]: missing command`)
    if (x?.segundos !== undefined && !(typeof x.segundos === 'number' && x.segundos > 0))
      erros.push(`portoes[${i}]: segundos must be a positive number`)
  })
  const regras = Array.isArray(b.regras) ? b.regras : []
  if (b.regras !== undefined && !Array.isArray(b.regras)) erros.push('regras must be a list')
  const ids = new Set<string>()
  regras.forEach((r, i) => {
    const x = r as Record<string, unknown>
    if (!ehTexto(x?.id) || !ID.test(x.id))
      erros.push(`regras[${i}]: id in lowercase with hyphens, like "cor-so-por-token"`)
    else if (ids.has(x.id)) erros.push(`regras[${i}]: duplicate id "${x.id}"`)
    else ids.add(x.id)
    const tipo = x?.tipo ?? 'conteudo'
    if (tipo !== 'conteudo' && tipo !== 'arquivo' && tipo !== 'linhas')
      erros.push(`regras[${i}]: tipo is "conteudo", "arquivo" or "linhas"`)
    if (tipo === 'linhas') {
      if (!(typeof x.limite === 'number' && Number.isInteger(x.limite) && x.limite > 0))
        erros.push(`regras[${i}]: limite must be a whole number of lines`)
    } else if (!ehTexto(x?.padrao)) erros.push(`regras[${i}]: missing padrao`)
    else {
      try {
        new RegExp(x.padrao)
      } catch {
        erros.push(`regras[${i}]: invalid padrao`)
      }
    }
    if (!Array.isArray(x?.arquivos) || !x.arquivos.length || !x.arquivos.every(ehTexto))
      erros.push(`regras[${i}]: arquivos must be a list of paths`)
    if (!ehTexto(x?.mensagem)) erros.push(`regras[${i}]: missing the message on how to fix it`)
    if (x?.exemplos === undefined) {
      if (opcoes.exigeExemplos)
        erros.push(`regras[${i}]: missing the exemplos (casa and naoCasa) that prove the rule works`)
    } else
      for (const p of problemasNosExemplos(tipo as TipoDeRegra, x.exemplos)) erros.push(`regras[${i}]: ${p}`)
  })
  const nivel = (b.confianca as Record<string, unknown> | undefined)?.nivel
  if (b.confianca !== undefined && ![0, 1, 2, 3].includes(nivel as number))
    erros.push('confianca.nivel goes from 0 to 3')
  if (b.ambiente !== undefined) erros.push(...problemasNoAmbiente(b.ambiente))
  for (const k of ['catraca', 'mapa', 'desempenho'] as const)
    if (b[k] !== undefined && !ehTexto(b[k])) erros.push(`${k} must be a path`)
  const provas = b.provas as Record<string, unknown> | undefined
  if (provas !== undefined && !ehTexto(provas?.endereco))
    erros.push('provas.endereco needs the address of the screens')
  else if (provas !== undefined) {
    const motivo = problemaNoEnderecoDasProvas(provas.endereco as string)
    if (motivo) erros.push(`provas.endereco ${motivo}`)
  }
  if (erros.length) return { ok: false, erros }
  return {
    ok: true,
    contrato: {
      ...(b as unknown as ContratoProjeto),
      portoes: portoes as PortaoContrato[],
      regras: regras as RegraContrato[],
    },
  }
}

export function problemaNoEnderecoDasProvas(endereco: string): string | null {
  const e = endereco.trim()
  if (/\s/.test(e) || [...e].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127))
    return 'cannot contain spaces or control characters'
  const esquema = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(e)?.[1]?.toLowerCase()
  if (esquema === 'http' || esquema === 'https') {
    let url: URL
    try {
      url = new URL(e.replace('{rota}', '/'))
    } catch {
      return 'is not a valid address'
    }
    if (url.username || url.password) return 'cannot contain a user or password'
    const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
    const local = host === 'localhost' || host === '::1' || /^127(\.\d{1,3}){3}$/.test(host)
    return local ? null : 'must be localhost: the proofs only run in a test or demo environment'
  }
  if (esquema && esquema.length > 1) return 'must be localhost or a file in the repository'
  if (e.startsWith('/') || e.startsWith('\\') || /^[A-Za-z]:/.test(e)) return 'cannot be an absolute path'
  if (e.split(/[\\/#?]/).includes('..')) return 'cannot leave the repository folder (..)'
  return null
}

export const aspas = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`

export function argvDaRegra(r: RegraContrato): string[] {
  if (r.tipo === 'arquivo')
    return ['git', 'ls-files', '--cached', '--others', '--exclude-standard', '--', ...r.arquivos]
  if (r.tipo === 'linhas') return ['git', 'grep', '--untracked', '-cI', '-e', '', '--', ...r.arquivos]
  return ['git', 'grep', '--untracked', '-nIE', '-e', r.padrao, '--', ...r.arquivos]
}

export const comandoDaRegra = (r: RegraContrato) => argvDaRegra(r).map(aspas).join(' ')

export function achadosDaSaida(r: RegraContrato, saida: string): Achado[] {
  const linhas = saida.split('\n').filter((l) => l.length)
  if (r.tipo === 'arquivo') {
    const re = new RegExp(r.padrao)
    return linhas
      .filter((l) => re.test(l))
      .map((arquivo) => ({ regra: r.id, arquivo, linha: 0, trecho: arquivo }))
  }
  if (r.tipo === 'linhas') return arquivosAcimaDoLimite(r, linhas)
  const out: Achado[] = []
  for (const l of linhas) {
    const m = /^(.+?):(\d+):(.*)$/s.exec(l)
    if (m)
      out.push({
        regra: r.id,
        arquivo: m[1] as string,
        linha: Number(m[2]),
        trecho: (m[3] as string).trim().slice(0, 160),
      })
  }
  return out
}

function arquivosAcimaDoLimite(r: RegraDeLinhas, linhas: string[]): Achado[] {
  const out: Achado[] = []
  for (const l of linhas) {
    const m = /^(.+):(\d+)$/.exec(l)
    const total = Number(m?.[2])
    if (m && total > r.limite)
      out.push({
        regra: r.id,
        arquivo: m[1] as string,
        linha: 0,
        trecho: `${total} lines (limit ${r.limite})`,
        ocorrencias: total,
      })
  }
  return out
}

export function problemasNosExemplos(tipo: TipoDeRegra, bruto: unknown): string[] {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto))
    return ['exemplos must be an object with casa and naoCasa']
  const b = bruto as Record<string, unknown>
  const erros: string[] = []
  const vistos = new Set<string>()
  for (const lado of ['casa', 'naoCasa'] as const) {
    const lista = b[lado]
    if (!Array.isArray(lista) || !lista.length) {
      erros.push(`exemplos.${lado} needs at least one example`)
      continue
    }
    for (const [i, ex] of lista.entries()) {
      const onde = `exemplos.${lado}[${i}]`
      if (tipo === 'linhas') {
        if (!(typeof ex === 'number' && Number.isInteger(ex) && ex > 0 && ex <= MAXIMO_DE_LINHAS_NA_PROVA))
          erros.push(`${onde} must be a number of lines, from 1 to ${MAXIMO_DE_LINHAS_NA_PROVA}`)
        continue
      }
      if (!ehTexto(ex) || ex.includes('\n')) {
        erros.push(`${onde} must be a one-line text`)
        continue
      }
      if (tipo === 'arquivo') {
        if (
          ex.startsWith('/') ||
          ex.includes('\\') ||
          ex.split('/').some((p) => p === '..' || p === '.' || !p)
        )
          erros.push(`${onde} must be a relative path, without . or ..`)
        else if (vistos.has(ex)) erros.push(`${onde} repeats the path "${ex}"`)
        vistos.add(ex)
      }
    }
  }
  return erros
}

export const MARCA_DO_FIM_DA_PROVA = '@@broto-prova-fim'
export const MARCA_DE_ERRO_DA_PROVA = '@@broto-prova-erro'

interface ArquivoDaProva {
  caminho: string
  conteudo: string | { linhas: number }
  exemplo: string
  casa: boolean
}

const caminhoDaProva = (casa: boolean, i: number) => `${casa ? 'casa' : 'nao-casa'}/${i}`

export function arquivosDaProva(r: RegraContrato): ArquivoDaProva[] {
  if (r.tipo === 'linhas') {
    const ex = r.exemplos ?? { casa: [], naoCasa: [] }
    const lado = (lista: number[], casa: boolean): ArquivoDaProva[] =>
      lista.map((n, i) => ({
        caminho: caminhoDaProva(casa, i),
        conteudo: { linhas: n },
        exemplo: `${n} lines`,
        casa,
      }))
    return [...lado(ex.casa, true), ...lado(ex.naoCasa, false)]
  }
  const ex = r.exemplos ?? { casa: [], naoCasa: [] }
  const lado = (lista: string[], casa: boolean): ArquivoDaProva[] =>
    lista.map((exemplo, i) =>
      r.tipo === 'arquivo'
        ? { caminho: exemplo, conteudo: '', exemplo, casa }
        : { caminho: caminhoDaProva(casa, i), conteudo: `${exemplo}\n`, exemplo, casa },
    )
  return [...lado(ex.casa, true), ...lado(ex.naoCasa, false)]
}

const base64 = (s: string) =>
  btoa(Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join(''))

function comandoDoMotorNaProva(r: RegraContrato, arquivos: ArquivoDaProva[]): string {
  if (r.tipo === 'arquivo') return comandoDaRegra(r)
  const busca = r.tipo === 'linhas' ? ['-cI', '-e', ''] : ['-nIE', '-e', r.padrao]
  return ['git', 'grep', '--no-index', ...busca, '--', ...arquivos.map((a) => a.caminho)].map(aspas).join(' ')
}

const escreveNaProva = (a: ArquivoDaProva) =>
  typeof a.conteudo === 'string'
    ? `printf %s ${aspas(base64(a.conteudo))} | base64 -d > ${aspas(a.caminho)}`
    : `awk 'BEGIN { for (i = 0; i < ${a.conteudo.linhas}; i++) print "x" }' > ${aspas(a.caminho)}`

export function comandoDaProva(r: RegraContrato): string {
  const arquivos = arquivosDaProva(r)
  const escreve = arquivos.map((a) => `mkdir -p "$(dirname ${aspas(a.caminho)})" && ${escreveNaProva(a)}`)
  return [
    '(',
    'd="$(mktemp -d)" && e="$(mktemp)" && trap \'rm -rf "$d" "$e"\' EXIT && cd "$d" &&',
    ...(r.tipo === 'arquivo' ? ['git init -q . >/dev/null 2>&1 &&'] : []),
    ...escreve.map((w) => `${w} &&`),
    `{ ${comandoDoMotorNaProva(r, arquivos)} 2>"$e"; c=$?;`,
    `[ "$c" -le 1 ] || echo "${MARCA_DE_ERRO_DA_PROVA} $c $(head -c 300 "$e" | tr '\\n' ' ')";`,
    `echo ${MARCA_DO_FIM_DA_PROVA}; }`,
    ')',
  ].join(' ')
}

export function falhasDaProva(r: RegraContrato, saida: string): string[] {
  const linhas = saida.split('\n')
  const fim = linhas.findIndex((l) => l.trim() === MARCA_DO_FIM_DA_PROVA)
  if (fim < 0) return [`rule ${r.id}: the proof of the examples did not run`]
  const erro = linhas.slice(0, fim).find((l) => l.startsWith(MARCA_DE_ERRO_DA_PROVA))
  if (erro)
    return [
      `rule ${r.id}: git rejected the pattern in the proof (${erro.slice(MARCA_DE_ERRO_DA_PROVA.length).trim()})`,
    ]
  const pegos = new Set(achadosDaSaida(r, linhas.slice(0, fim).join('\n')).map((a) => a.arquivo))
  const falhas: string[] = []
  for (const a of arquivosDaProva(r)) {
    if (a.casa && !pegos.has(a.caminho))
      falhas.push(`rule ${r.id}: the example "${a.exemplo}" should be caught and is not`)
    if (!a.casa && pegos.has(a.caminho))
      falhas.push(`rule ${r.id}: the example "${a.exemplo}" should not be caught and is`)
  }
  return falhas
}

export function contaAchados(regras: RegraContrato[], achados: Achado[]): Catraca {
  const contagem = new Map<string, Map<string, number>>()
  for (const r of regras) contagem.set(r.id, new Map())
  for (const a of achados) {
    const porArquivo = contagem.get(a.regra) ?? new Map<string, number>()
    porArquivo.set(a.arquivo, (porArquivo.get(a.arquivo) ?? 0) + (a.ocorrencias ?? 1))
    contagem.set(a.regra, porArquivo)
  }
  return Object.fromEntries(
    [...contagem].map(([regra, porArquivo]) => [regra, Object.fromEntries(porArquivo)]),
  )
}

export interface Mudanca {
  regra: string
  arquivo: string
  antes: number
  agora: number
}

export interface Comparacao {
  piorou: Mudanca[]
  melhorou: Mudanca[]
}

const daChave = <T>(o: Record<string, T>, chave: string): T | undefined =>
  Object.hasOwn(o, chave) ? o[chave] : undefined

export function comparaCatraca(guardada: Catraca, atual: Catraca): Comparacao {
  const piorou: Mudanca[] = []
  const melhorou: Mudanca[] = []
  const regras = new Set([...Object.keys(guardada), ...Object.keys(atual)])
  for (const regra of regras) {
    const g = daChave(guardada, regra) ?? {}
    const a = daChave(atual, regra) ?? {}
    for (const arquivo of new Set([...Object.keys(g), ...Object.keys(a)])) {
      const antes = daChave(g, arquivo) ?? 0
      const agora = daChave(a, arquivo) ?? 0
      if (agora > antes) piorou.push({ regra, arquivo, antes, agora })
      else if (agora < antes) melhorou.push({ regra, arquivo, antes, agora })
    }
  }
  const ordem = (x: Mudanca, y: Mudanca) =>
    x.regra.localeCompare(y.regra) || x.arquivo.localeCompare(y.arquivo)
  return { piorou: piorou.sort(ordem), melhorou: melhorou.sort(ordem) }
}

export function desceCatraca(guardada: Catraca, atual: Catraca, regras: RegraContrato[]): Catraca {
  return Object.fromEntries(
    regras.map(({ id }) => {
      const g = daChave(guardada, id) ?? {}
      const a = daChave(atual, id) ?? {}
      const porArquivo = Object.keys(g)
        .sort()
        .map((arquivo) => [arquivo, Math.min(g[arquivo] as number, daChave(a, arquivo) ?? 0)] as const)
        .filter(([, n]) => n > 0)
      return [id, Object.fromEntries(porArquivo)]
    }),
  )
}

export function catracaInicial(atual: Catraca): Catraca {
  return Object.fromEntries(
    Object.keys(atual)
      .sort()
      .map((regra) => {
        const daRegra = atual[regra] ?? {}
        return [
          regra,
          Object.fromEntries(
            Object.keys(daRegra)
              .sort()
              .map((arquivo) => [arquivo, daRegra[arquivo] as number]),
          ),
        ]
      }),
  )
}

export const totalDaCatraca = (c: Catraca) =>
  Object.values(c).reduce((s, porArquivo) => s + Object.values(porArquivo).reduce((x, n) => x + n, 0), 0)

export function relatorioDasRegras(regras: RegraContrato[], comp: Comparacao, achados: Achado[]): string {
  if (!comp.piorou.length) return ''
  const porId = new Map(regras.map((r) => [r.id, r]))
  const partes: string[] = []
  for (const id of [...new Set(comp.piorou.map((m) => m.regra))]) {
    const r = porId.get(id)
    partes.push(`Regra ${id}: ${r?.mensagem ?? ''}`)
    for (const m of comp.piorou.filter((x) => x.regra === id)) {
      partes.push(`  ${m.arquivo}: ${m.antes ? `tinha ${m.antes}, agora ${m.agora}` : `${m.agora} nova(s)`}`)
      for (const a of achados.filter((x) => x.regra === id && x.arquivo === m.arquivo).slice(0, 5))
        partes.push(a.linha ? `    linha ${a.linha}: ${a.trecho}` : `    ${a.trecho}`)
    }
  }
  return partes.join('\n')
}

export const pedidoDeRegra = (correcao: string) =>
  traduz('chatPrompt.ruleFromFix', {
    fix: correcao.trim().split('\n').join('\n> '),
  })

export function comRegra(contrato: ContratoProjeto | null, r: RegraContrato): ContratoProjeto {
  const base: ContratoProjeto = contrato ?? { versao: 1, portoes: [], regras: [] }
  return { ...base, regras: [...base.regras.filter((x) => x.id !== r.id), r] }
}

export interface SaudeDoProjeto {
  entregas: number
  reversoes: number
  verificacoes: boolean[]
}

export const PRONTIDAO = {
  minEntregas: 10,
  maxTaxaReversao: 0.02,
  minVerificacoes: 5,
  minTaxaVerificacao: 0.8,
}

export const NOMES_DOS_NIVEIS: Record<NivelConfianca, string> = {
  0: 'the person reviews everything',
  1: 'the person reviews the proofs',
  2: 'merges on its own with gates and proofs',
  3: 'merges on its own with gates',
}

export function prontidao(
  nivel: NivelConfianca,
  contrato: ContratoProjeto,
  saude: SaudeDoProjeto,
  temProva: boolean,
): { pode: boolean; motivos: string[] } {
  const motivos: string[] = []
  if (nivel < 2)
    return {
      pode: false,
      motivos: [`in this project ${NOMES_DOS_NIVEIS[nivel]} (level ${nivel}): the person is who merges`],
    }
  if (!contrato.portoes.length) motivos.push('the contract has no gates')
  if (nivel === 2 && !temProva) motivos.push('level 2 requires a proof attached to the task (anexar_prova)')
  if (saude.entregas < PRONTIDAO.minEntregas)
    motivos.push(
      `only ${saude.entregas} deliveries in the last 30 days; the loop needs ${PRONTIDAO.minEntregas} to prove itself`,
    )
  else if (saude.reversoes / saude.entregas > PRONTIDAO.maxTaxaReversao)
    motivos.push(
      `${saude.reversoes} of ${saude.entregas} deliveries were reverted (${Math.round((saude.reversoes / saude.entregas) * 1000) / 10}%); the limit is ${PRONTIDAO.maxTaxaReversao * 100}%`,
    )
  const v = saude.verificacoes
  if (v.length < PRONTIDAO.minVerificacoes)
    motivos.push(`only ${v.length} contract checks recorded; it needs ${PRONTIDAO.minVerificacoes}`)
  else if (v.filter(Boolean).length / v.length < PRONTIDAO.minTaxaVerificacao)
    motivos.push(`fewer than ${PRONTIDAO.minTaxaVerificacao * 100}% of the latest checks passed`)
  return { pode: !motivos.length, motivos }
}

export function arquivoDeConfianca(
  caminho: string,
  contrato?: Pick<ContratoProjeto, 'catraca' | 'mapa' | 'desempenho'> | null,
): boolean {
  const c = caminho.replace(/^\.?\//, '').replace(/\\/g, '/')
  const fixos = [ARQUIVO_CONTRATO, CATRACA_PADRAO, DESEMPENHO_PADRAO, 'docs/mapa-de-funcoes.json']
  if (contrato?.catraca) fixos.push(contrato.catraca.replace(/^\.?\//, ''))
  if (contrato?.mapa) fixos.push(contrato.mapa.replace(/^\.?\//, ''))
  if (contrato?.desempenho) fixos.push(contrato.desempenho.replace(/^\.?\//, ''))
  return (
    fixos.includes(c) ||
    c.startsWith('.github/') ||
    c.startsWith('provas/') ||
    c.startsWith('docs/provas/') ||
    c.startsWith('scripts/prova') ||
    c.startsWith('scripts/verificar')
  )
}
