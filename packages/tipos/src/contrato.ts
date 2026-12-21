import { type AmbienteDoProjeto, problemasNoAmbiente } from './ambienteDoProjeto'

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
    return [`${onde}: alvo é um objeto com papel, rotulo, acao ou texto`]
  const a = bruto as Record<string, unknown>
  const chaves = ['papel', 'rotulo', 'acao', 'texto'].filter((k) => a[k] !== undefined)
  if (chaves.length !== 1) return [`${onde}: alvo tem uma só entre papel, rotulo, acao ou texto`]
  const k = chaves[0] as string
  if (!ehTexto(a[k])) return [`${onde}.${k} precisa de texto`]
  if (k === 'papel' && !(PAPEIS_PILOTO as readonly string[]).includes(a.papel as string))
    return [`${onde}.papel é um de ${PAPEIS_PILOTO.join(', ')}`]
  if (a.nome !== undefined && (k !== 'papel' || !ehTexto(a.nome))) return [`${onde}.nome só vale com papel`]
  return []
}

function problemasNoPasso(bruto: unknown, onde: string): string[] {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return [`${onde}: passo é um objeto`]
  const p = bruto as Record<string, unknown>
  if (p.clicar !== undefined) return problemasNoAlvo(p.clicar, `${onde}.clicar`)
  if (p.esperar !== undefined) return problemasNoAlvo(p.esperar, `${onde}.esperar`)
  if (p.digitar !== undefined)
    return [
      ...(typeof p.digitar === 'string' ? [] : [`${onde}.digitar precisa do texto`]),
      ...problemasNoAlvo(p.em, `${onde}.em`),
    ]
  if (p.tecla !== undefined)
    return (TECLAS_PILOTO as readonly unknown[]).includes(p.tecla)
      ? []
      : [`${onde}.tecla é uma de ${TECLAS_PILOTO.join(', ')}`]
  if (p.retrato !== undefined)
    return ehTexto(p.retrato) && ID.test(p.retrato)
      ? []
      : [`${onde}.retrato é um nome em minúsculas com hífen`]
  return [`${onde}: passo é clicar, digitar, tecla, esperar ou retrato`]
}

export function problemasNaPilotagem(bruto: unknown, onde: string): string[] {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return [`${onde}: pilotagem é um objeto`]
  const p = bruto as Record<string, unknown>
  const erros: string[] = []
  if (!Array.isArray(p.comoChegar) || !p.comoChegar.length || !p.comoChegar.every(ehTexto))
    erros.push(`${onde}.comoChegar é a lista do caminho, do ponto de vista de quem usa`)
  if (p.partida !== undefined && !(ehTexto(p.partida) && p.partida.startsWith('/')))
    erros.push(`${onde}.partida começa com /`)
  if (!Array.isArray(p.passos) || !p.passos.length) erros.push(`${onde}.passos precisa de ao menos um passo`)
  else for (const [i, x] of p.passos.entries()) erros.push(...problemasNoPasso(x, `${onde}.passos[${i}]`))
  const e = (p.efeito ?? null) as Record<string, unknown> | null
  if (!e || !ehTexto(e.oQue)) erros.push(`${onde}.efeito.oQue diz o que se vê no fim`)
  else {
    if (e.rota !== undefined && !(ehTexto(e.rota) && e.rota.startsWith('/')))
      erros.push(`${onde}.efeito.rota começa com /`)
    if (e.ver !== undefined && !Array.isArray(e.ver)) erros.push(`${onde}.efeito.ver é uma lista de alvos`)
    else
      for (const [i, a] of ((e.ver as unknown[]) ?? []).entries())
        erros.push(...problemasNoAlvo(a, `${onde}.efeito.ver[${i}]`))
    if (e.rota === undefined && !(e.ver as unknown[] | undefined)?.length)
      erros.push(`${onde}.efeito precisa de rota ou ver para conferir`)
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
  if (b.versao !== 1) erros.push('versao precisa ser 1')
  if (!Array.isArray(b.funcoes) || !b.funcoes.length)
    erros.push('funcoes precisa ser uma lista com ao menos uma')
  const ids = new Set<string>()
  for (const [i, f] of (Array.isArray(b.funcoes) ? b.funcoes : []).entries()) {
    const x = (f ?? {}) as Record<string, unknown>
    if (!ehTexto(x.id) || !ID.test(x.id)) erros.push(`funcoes[${i}]: id em minúsculas com hífen`)
    else if (ids.has(x.id)) erros.push(`funcoes[${i}]: id repetido "${x.id}"`)
    else ids.add(x.id)
    if (!ehTexto(x.nome)) erros.push(`funcoes[${i}]: falta o nome`)
    if (!ehTexto(x.rota) || !x.rota.startsWith('/')) erros.push(`funcoes[${i}]: rota começa com /`)
    if (!ehTexto(x.oQue)) erros.push(`funcoes[${i}]: falta o que a pessoa faz ali`)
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
    return { ok: false, erros: ['broto.json precisa ser um objeto'] }
  const b = bruto as Record<string, unknown>
  if (b.versao !== 1) erros.push('versao precisa ser 1')
  const portoes = Array.isArray(b.portoes) ? b.portoes : []
  if (b.portoes !== undefined && !Array.isArray(b.portoes)) erros.push('portoes precisa ser uma lista')
  const nomes = new Set<string>()
  portoes.forEach((p, i) => {
    const x = p as Record<string, unknown>
    if (!ehTexto(x?.nome)) erros.push(`portoes[${i}]: falta o nome`)
    else if (nomes.has(x.nome)) erros.push(`portoes[${i}]: nome repetido "${x.nome}"`)
    else nomes.add(x.nome)
    if (!ehTexto(x?.comando)) erros.push(`portoes[${i}]: falta o comando`)
    if (x?.segundos !== undefined && !(typeof x.segundos === 'number' && x.segundos > 0))
      erros.push(`portoes[${i}]: segundos precisa ser um número positivo`)
  })
  const regras = Array.isArray(b.regras) ? b.regras : []
  if (b.regras !== undefined && !Array.isArray(b.regras)) erros.push('regras precisa ser uma lista')
  const ids = new Set<string>()
  regras.forEach((r, i) => {
    const x = r as Record<string, unknown>
    if (!ehTexto(x?.id) || !ID.test(x.id))
      erros.push(`regras[${i}]: id em minúsculas com hífen, como "cor-so-por-token"`)
    else if (ids.has(x.id)) erros.push(`regras[${i}]: id repetido "${x.id}"`)
    else ids.add(x.id)
    const tipo = x?.tipo ?? 'conteudo'
    if (tipo !== 'conteudo' && tipo !== 'arquivo' && tipo !== 'linhas')
      erros.push(`regras[${i}]: tipo é "conteudo", "arquivo" ou "linhas"`)
    if (tipo === 'linhas') {
      if (!(typeof x.limite === 'number' && Number.isInteger(x.limite) && x.limite > 0))
        erros.push(`regras[${i}]: limite precisa ser um número inteiro de linhas`)
    } else if (!ehTexto(x?.padrao)) erros.push(`regras[${i}]: falta o padrao`)
    else {
      try {
        new RegExp(x.padrao)
      } catch {
        erros.push(`regras[${i}]: padrao inválido`)
      }
    }
    if (!Array.isArray(x?.arquivos) || !x.arquivos.length || !x.arquivos.every(ehTexto))
      erros.push(`regras[${i}]: arquivos precisa ser uma lista de caminhos`)
    if (!ehTexto(x?.mensagem)) erros.push(`regras[${i}]: falta a mensagem de como corrigir`)
    if (x?.exemplos === undefined) {
      if (opcoes.exigeExemplos)
        erros.push(`regras[${i}]: faltam os exemplos (casa e naoCasa) que provam que a regra funciona`)
    } else
      for (const p of problemasNosExemplos(tipo as TipoDeRegra, x.exemplos)) erros.push(`regras[${i}]: ${p}`)
  })
  const nivel = (b.confianca as Record<string, unknown> | undefined)?.nivel
  if (b.confianca !== undefined && ![0, 1, 2, 3].includes(nivel as number))
    erros.push('confianca.nivel vai de 0 a 3')
  if (b.ambiente !== undefined) erros.push(...problemasNoAmbiente(b.ambiente))
  for (const k of ['catraca', 'mapa', 'desempenho'] as const)
    if (b[k] !== undefined && !ehTexto(b[k])) erros.push(`${k} precisa ser um caminho`)
  const provas = b.provas as Record<string, unknown> | undefined
  if (provas !== undefined && !ehTexto(provas?.endereco))
    erros.push('provas.endereco precisa do endereço das telas')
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
    return 'não pode ter espaço nem caractere de controle'
  const esquema = /^([A-Za-z][A-Za-z0-9+.-]*):/.exec(e)?.[1]?.toLowerCase()
  if (esquema === 'http' || esquema === 'https') {
    let url: URL
    try {
      url = new URL(e.replace('{rota}', '/'))
    } catch {
      return 'não é um endereço válido'
    }
    if (url.username || url.password) return 'não pode ter usuário nem senha'
    const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
    const local = host === 'localhost' || host === '::1' || /^127(\.\d{1,3}){3}$/.test(host)
    return local ? null : 'precisa ser localhost: as provas rodam só em ambiente de teste ou de demonstração'
  }
  if (esquema && esquema.length > 1) return 'precisa ser localhost ou um arquivo do repositório'
  if (e.startsWith('/') || e.startsWith('\\') || /^[A-Za-z]:/.test(e)) return 'não pode ser caminho absoluto'
  if (e.split(/[\\/#?]/).includes('..')) return 'não pode sair da pasta do repositório (..)'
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
        trecho: `${total} linhas (limite ${r.limite})`,
        ocorrencias: total,
      })
  }
  return out
}

export function problemasNosExemplos(tipo: TipoDeRegra, bruto: unknown): string[] {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto))
    return ['exemplos precisa ser um objeto com casa e naoCasa']
  const b = bruto as Record<string, unknown>
  const erros: string[] = []
  const vistos = new Set<string>()
  for (const lado of ['casa', 'naoCasa'] as const) {
    const lista = b[lado]
    if (!Array.isArray(lista) || !lista.length) {
      erros.push(`exemplos.${lado} precisa de ao menos um exemplo`)
      continue
    }
    for (const [i, ex] of lista.entries()) {
      const onde = `exemplos.${lado}[${i}]`
      if (tipo === 'linhas') {
        if (!(typeof ex === 'number' && Number.isInteger(ex) && ex > 0 && ex <= MAXIMO_DE_LINHAS_NA_PROVA))
          erros.push(`${onde} precisa ser um número de linhas, de 1 a ${MAXIMO_DE_LINHAS_NA_PROVA}`)
        continue
      }
      if (!ehTexto(ex) || ex.includes('\n')) {
        erros.push(`${onde} precisa ser um texto de uma linha`)
        continue
      }
      if (tipo === 'arquivo') {
        if (
          ex.startsWith('/') ||
          ex.includes('\\') ||
          ex.split('/').some((p) => p === '..' || p === '.' || !p)
        )
          erros.push(`${onde} precisa ser um caminho relativo, sem . nem ..`)
        else if (vistos.has(ex)) erros.push(`${onde} repete o caminho "${ex}"`)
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
        exemplo: `${n} linhas`,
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
  if (fim < 0) return [`regra ${r.id}: a prova dos exemplos não rodou`]
  const erro = linhas.slice(0, fim).find((l) => l.startsWith(MARCA_DE_ERRO_DA_PROVA))
  if (erro)
    return [
      `regra ${r.id}: o git recusou o padrão na prova (${erro.slice(MARCA_DE_ERRO_DA_PROVA.length).trim()})`,
    ]
  const pegos = new Set(achadosDaSaida(r, linhas.slice(0, fim).join('\n')).map((a) => a.arquivo))
  const falhas: string[] = []
  for (const a of arquivosDaProva(r)) {
    if (a.casa && !pegos.has(a.caminho))
      falhas.push(`regra ${r.id}: o exemplo "${a.exemplo}" deveria ser pego e não é`)
    if (!a.casa && pegos.has(a.caminho))
      falhas.push(`regra ${r.id}: o exemplo "${a.exemplo}" não deveria ser pego e é`)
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
  'Transforme esta minha correção numa regra do contrato do projeto, para eu não precisar repetir: ' +
  'use adicionar_regra (padrão, arquivos e a mensagem de como corrigir), corrija os casos que der e mande no PR. ' +
  `Se não der para conferir com um padrão, me diga e proponha uma mudança no código que torne o erro impossível.\n\n> ${correcao
    .trim()
    .split('\n')
    .join('\n> ')}`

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
  0: 'a pessoa revisa tudo',
  1: 'a pessoa revisa as provas',
  2: 'junta sozinho com portões e provas',
  3: 'junta sozinho com portões',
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
      motivos: [`neste projeto ${NOMES_DOS_NIVEIS[nivel]} (nível ${nivel}): quem junta é a pessoa`],
    }
  if (!contrato.portoes.length) motivos.push('o contrato não tem portões')
  if (nivel === 2 && !temProva) motivos.push('o nível 2 pede uma prova anexada à tarefa (anexar_prova)')
  if (saude.entregas < PRONTIDAO.minEntregas)
    motivos.push(
      `só ${saude.entregas} entregas nos últimos 30 dias; o laço precisa de ${PRONTIDAO.minEntregas} para se provar`,
    )
  else if (saude.reversoes / saude.entregas > PRONTIDAO.maxTaxaReversao)
    motivos.push(
      `${saude.reversoes} de ${saude.entregas} entregas foram revertidas (${Math.round((saude.reversoes / saude.entregas) * 1000) / 10}%); o limite é ${PRONTIDAO.maxTaxaReversao * 100}%`,
    )
  const v = saude.verificacoes
  if (v.length < PRONTIDAO.minVerificacoes)
    motivos.push(
      `só ${v.length} verificações do contrato registradas; precisa de ${PRONTIDAO.minVerificacoes}`,
    )
  else if (v.filter(Boolean).length / v.length < PRONTIDAO.minTaxaVerificacao)
    motivos.push(`menos de ${PRONTIDAO.minTaxaVerificacao * 100}% das últimas verificações passaram`)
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
