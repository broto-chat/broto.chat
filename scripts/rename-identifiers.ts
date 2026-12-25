import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, relative, sep } from 'node:path'
import ts from 'typescript'

const RAIZ = join(import.meta.dir, '..')
const GLOSSARIO = join(import.meta.dir, 'glossario-pt-en.json')

const FILTRO = process.env.SO_ARQUIVOS ? new RegExp(process.env.SO_ARQUIVOS) : undefined

const noFiltro = (rel: string): boolean => FILTRO === undefined || FILTRO.test(rel)

const raizDe = (nome: string): string =>
  nome === 'scripts'
    ? 'scripts'
    : existsSync(join(RAIZ, 'packages', nome, 'tsconfig.json')) ? `packages/${nome}` : `apps/${nome}`

interface Glossario {
  palavras: Record<string, string>
  contextuais: Record<string, string>
  textosExtras: Record<string, string>
  unidades: string[]
  manter: string[]
  identificadores: Record<string, string>
  arquivos: Record<string, string>
  pastasFixas: string[]
}

export const procura = (tabela: Record<string, string>, chave: string): string | undefined =>
  Object.hasOwn(tabela, chave) ? tabela[chave] : undefined

const carregaGlossario = (): Glossario => JSON.parse(readFileSync(GLOSSARIO, 'utf8')) as Glossario

const IGNORADAS = new Set(['node_modules', 'dist', '.git', '.expo', 'build', 'out', '.vite', 'coverage'])

const caminhaPor = (dir: string, aceita: (nome: string) => boolean, acc: string[] = []): string[] => {
  for (const nome of readdirSync(dir)) {
    if (IGNORADAS.has(nome)) continue
    const cheio = join(dir, nome)
    if (statSync(cheio).isDirectory()) caminhaPor(cheio, aceita, acc)
    else if (aceita(nome)) acc.push(cheio)
  }
  return acc
}

const ehCodigo = (nome: string) => /\.(ts|tsx|mts)$/.test(nome)

interface Projeto {
  nome: string
  dir: string
  opcoes: ts.CompilerOptions
  arquivos: string[]
}

const leOpcoes = (tsconfig: string): ts.CompilerOptions => {
  const lido = ts.readConfigFile(tsconfig, ts.sys.readFile)
  const analisado = ts.parseJsonConfigFileContent(lido.config, ts.sys, dirname(tsconfig))
  return { ...analisado.options, noEmit: true }
}

export const montaProjetos = (): Projeto[] => {
  const projetos: Projeto[] = []
  for (const grupo of ['packages', 'apps']) {
    for (const nome of readdirSync(join(RAIZ, grupo)).sort()) {
      const dir = join(RAIZ, grupo, nome)
      const tsconfig = join(dir, 'tsconfig.json')
      if (!existsSync(tsconfig)) continue
      projetos.push({
        nome: `${grupo}/${nome}`,
        dir,
        opcoes: leOpcoes(tsconfig),
        arquivos: caminhaPor(dir, ehCodigo),
      })
    }
  }
  const base = leOpcoes(join(RAIZ, 'packages/types/tsconfig.json'))
  projetos.push({
    nome: 'scripts',
    dir: RAIZ,
    opcoes: { ...base, types: ['bun'] },
    arquivos: [
      ...caminhaPor(join(RAIZ, 'scripts'), ehCodigo),
      ...readdirSync(RAIZ)
        .filter((n) => ehCodigo(n))
        .map((n) => join(RAIZ, n)),
    ],
  })
  return projetos
}

const dicionario = (): Set<string> => {
  const caminho = '/usr/share/dict/words'
  if (!existsSync(caminho)) return new Set()
  return new Set(
    readFileSync(caminho, 'utf8')
      .split('\n')
      .map((p) => p.toLowerCase()),
  )
}

const regexUnidades = (unidades: string[]) =>
  new RegExp(
    unidades.map((u) => `[${u[0]?.toUpperCase()}${u[0]?.toLowerCase()}]${u.slice(1)}`).join('|'),
    'g',
  )

export const separaTokens = (nome: string, unidades: string[] = []): string[] => {
  const tokens: string[] = []
  const padrao = unidades.length > 0 ? regexUnidades(unidades) : undefined
  for (const parte of nome.split(/[_\-.]+/)) {
    if (!parte) continue
    const pedacos: { texto: string; unidade: boolean }[] = []
    if (padrao) {
      let ultimo = 0
      for (const m of parte.matchAll(padrao)) {
        if (m.index > ultimo) pedacos.push({ texto: parte.slice(ultimo, m.index), unidade: false })
        pedacos.push({ texto: m[0], unidade: true })
        ultimo = m.index + m[0].length
      }
      if (ultimo < parte.length) pedacos.push({ texto: parte.slice(ultimo), unidade: false })
    } else pedacos.push({ texto: parte, unidade: false })
    for (const pedaco of pedacos) {
      if (pedaco.unidade) {
        tokens.push(pedaco.texto)
        continue
      }
      const achados = pedaco.texto.match(/[A-Z]+(?![a-z])[0-9]*|[A-Z]?[a-z]+[0-9]*|[0-9]+|[A-Z]+[0-9]*/g)
      if (achados) tokens.push(...achados)
    }
  }
  return tokens
}

type Classe = 'n' | 'v' | 'a' | 'p' | 'u'

interface Palavra {
  texto: string
  classe: Classe
  traduzida: boolean
  singular?: string
}

const pluraliza = (en: string): string => {
  const partes = en.split(' ')
  const ultima = partes.pop() ?? ''
  let plural = `${ultima}s`
  if (/(s|x|ch|sh)$/.test(ultima)) plural = `${ultima}es`
  else if (/[^aeiou]y$/.test(ultima)) plural = `${ultima.slice(0, -1)}ies`
  return [...partes, plural].join(' ')
}

const leEntrada = (valor: string): { texto: string; classe: Classe } => {
  const m = valor.match(/^([vap]):(.*)$/)
  if (m) return { classe: m[1] as Classe, texto: m[2] ?? '' }
  return { classe: 'n', texto: valor }
}

const SINGULARES: [RegExp, string][] = [
  [/oes$/, 'ao'],
  [/aes$/, 'ao'],
  [/eis$/, 'el'],
  [/ais$/, 'al'],
  [/ns$/, 'm'],
  [/(r|z)es$/, '$1'],
  [/s$/, ''],
]

type Traducao = { texto: string; classe: Classe; singular?: string }

export const traduzToken = (token: string, g: Glossario): Traducao | undefined => {
  const digitos = token.match(/^([A-Za-z]+)([0-9]+)$/)
  if (digitos) {
    const base = traduzTokenSimples(digitos[1] as string, g)
    return base ? { ...base, texto: `${base.texto}${digitos[2]}`, singular: undefined } : undefined
  }
  return traduzTokenSimples(token, g)
}

const traduzTokenSimples = (token: string, g: Glossario): Traducao | undefined => {
  const minusculo = token.toLowerCase()
  if (g.manter.includes(minusculo)) return undefined
  const direto = procura(g.palavras, minusculo)
  const acha = (): Traducao | undefined => {
    for (const [padrao, troca] of SINGULARES) {
      if (!padrao.test(minusculo)) continue
      const valor = procura(g.palavras, minusculo.replace(padrao, troca))
      if (valor === undefined) continue
      const e = leEntrada(valor)
      if (e.classe === 'n') return { classe: 'n', texto: pluraliza(e.texto), singular: e.texto }
      return e
    }
    return undefined
  }
  if (direto !== undefined) {
    const e = leEntrada(direto)
    if (e.classe !== 'n') return e
    const derivado = acha()
    return derivado?.singular !== undefined && derivado.texto === e.texto
      ? { ...e, singular: derivado.singular }
      : e
  }
  return acha()
}

const capitaliza = (s: string) => (s ? s[0]?.toUpperCase() + s.slice(1) : s)
const RESERVADAS: Record<string, string> = {
  new: 'fresh',
  default: 'defaultValue',
  delete: 'remove',
  class: 'kind',
  function: 'fn',
  var: 'variable',
  in: 'inside',
  void: 'empty',
  with: 'using',
  do: 'run',
  if: 'condition',
  else: 'otherwise',
  for: 'target',
  while: 'during',
  return: 'result',
  import: 'importing',
  export: 'exporting',
  enum: 'enumeration',
  null: 'nothing',
  true: 'yes',
  false: 'no',
  this: 'self',
  super: 'parent',
  try: 'attempt',
  catch: 'caught',
  finally: 'last',
  throw: 'raise',
  yield: 'produce',
  await: 'waiting',
  static: 'fixed',
  public: 'open',
  private: 'internal',
  protected: 'guarded',
  package: 'bundle',
  interface: 'contract',
  implements: 'implementing',
  let: 'binding',
  const: 'constant',
  typeof: 'typeName',
  instanceof: 'instanceName',
  switch: 'choose',
  case: 'caseValue',
  break: 'stop',
  continue: 'proceed',
  debugger: 'debug',
  extends: 'extending',
  eval: 'evaluate',
  escape: 'escapeText',
  valueOf: 'valueFrom',
  toString: 'stringify',
  hasOwnProperty: 'ownsProperty',
  unescape: 'unescapeText',
  arguments: 'args',
  undefined: 'unset',
}

const ARTIGOS_INGLESES = new Set(['by', 'of', 'in', 'with', 'for', 'from', 'to', 'on', 'and', 'or', 'at'])
const SUFIXOS_GENERICOS = new Set([
  'id',
  'ids',
  'ms',
  's',
  'url',
  'urls',
  'count',
  'total',
  'num',
  'sec',
  'secs',
])

const comecaCorrida = (nucleo: Palavra[], i: number) => {
  const p = nucleo[i]
  if (p?.classe === 'n') return true
  return p?.classe === 'u' && nucleo[i + 1]?.classe === 'a'
}

const ordenaSegmento = (ps: Palavra[]): Palavra[] => {
  let fim = ps.length
  while (
    fim > 0 &&
    ps[fim - 1]?.classe === 'u' &&
    SUFIXOS_GENERICOS.has((ps[fim - 1]?.texto ?? '').toLowerCase())
  )
    fim--
  const nucleo = ps.slice(0, fim)
  const cauda = ps.slice(fim)
  const saida: Palavra[] = []
  let i = 0
  while (i < nucleo.length) {
    if (!comecaCorrida(nucleo, i)) {
      saida.push(nucleo[i] as Palavra)
      i++
      continue
    }
    const corrida: Palavra[] = []
    while (i < nucleo.length && (nucleo[i]?.classe === 'n' || nucleo[i]?.classe === 'u')) {
      corrida.push(nucleo[i] as Palavra)
      i++
    }
    const adjetivos: Palavra[] = []
    while (i < nucleo.length && nucleo[i]?.classe === 'a') {
      adjetivos.push(nucleo[i] as Palavra)
      i++
    }
    const invertida = corrida.reverse().map((p, k, todos) => {
      if (k === todos.length - 1 || p.singular === undefined) return p
      return { ...p, texto: p.singular }
    })
    saida.push(...adjetivos, ...invertida)
  }
  return [...saida, ...cauda]
}

const processaFrase = (todas: Palavra[], depoisDeVerbo: boolean): Palavra[] => {
  const topo: Palavra[] = []
  let corte = 0
  while (
    corte < todas.length - 1 &&
    todas[corte]?.classe === 'u' &&
    ['max', 'min'].includes((todas[corte]?.texto ?? '').toLowerCase())
  ) {
    topo.push(todas[corte] as Palavra)
    corte++
  }
  let fimUtil = todas.length
  while (
    fimUtil > corte + 1 &&
    todas[fimUtil - 1]?.classe === 'u' &&
    SUFIXOS_GENERICOS.has((todas[fimUtil - 1]?.texto ?? '').toLowerCase())
  )
    fimUtil--
  const sufixo = todas.slice(fimUtil)
  const ps = todas.slice(corte, fimUtil)
  const primeira = ps[0]
  if (depoisDeVerbo && primeira?.traduzida && primeira.classe === 'p' && primeira.texto === 'of') {
    return [
      ...topo,
      { ...primeira, texto: 'from', traduzida: false },
      ...processaFraseBase(ps.slice(1), depoisDeVerbo),
      ...sufixo,
    ]
  }
  return [...topo, ...processaFraseBase(ps, depoisDeVerbo), ...sufixo]
}

const processaFraseBase = (ps: Palavra[], depoisDeVerbo: boolean): Palavra[] => {
  const descartavel = (p: Palavra) =>
    p.traduzida && p.classe === 'p' && (p.texto === 'of' || (p.texto === 'in' && !depoisDeVerbo))
  const segmentos: Palavra[][] = [[]]
  const separadores: Palavra[] = []
  for (const p of ps) {
    if (descartavel(p)) {
      segmentos.push([])
      separadores.push(p)
    } else segmentos[segmentos.length - 1]?.push(p)
  }
  if (segmentos.length === 1) return ordenaSegmento(ps)
  const inicio = segmentos[0]?.length === 0 ? [separadores[0] as Palavra] : []
  const ultimo = segmentos.length - 1
  const fim = segmentos[ultimo]?.length === 0 ? [separadores[separadores.length - 1] as Palavra] : []
  const miolo = segmentos
    .filter((s) => s.length > 0)
    .map((s, k) =>
      ordenaSegmento(s).map((p) =>
        k > 0 && p.classe === 'n' && p.singular !== undefined ? { ...p, texto: p.singular } : p,
      ),
    )
    .reverse()
    .flat()
  return [...inicio, ...miolo, ...fim]
}

export const traduzNome = (
  nome: string,
  g: Glossario,
  literal = false,
  arquivo?: string,
  semFixo = false,
): string | undefined => {
  const fixo = semFixo
    ? undefined
    : ((arquivo ? procura(g.identificadores, `${arquivo}#${nome}`) : undefined) ??
      procura(g.identificadores, nome))
  if (fixo !== undefined) return fixo === nome ? undefined : fixo
  if (g.manter.includes(nome)) return undefined
  const prefixado = nome.match(/^(use|set)([A-Z].*)$/)
  if (prefixado) {
    const cabeca = prefixado[2] as string
    const minusculo = (cabeca[0] ?? '').toLowerCase() + cabeca.slice(1)
    const dado =
      (arquivo ? procura(g.identificadores, `${arquivo}#${minusculo}`) : undefined) ??
      procura(g.identificadores, minusculo)
    const resto = dado === undefined ? traduzNome(cabeca, g, literal, arquivo, true) : capitaliza(dado)
    return resto ? `${prefixado[1]}${resto}` : undefined
  }
  const prefixo = nome.match(/^[_$]+/)?.[0] ?? ''
  const corpo = nome.slice(prefixo.length)
  const constante = /^[A-Z][A-Z0-9_]+$/.test(corpo)
  const pascal = /^[A-Z]/.test(corpo) && !constante
  const tokens = separaTokens(corpo, g.unidades)
  const palavras: Palavra[] = tokens.map((t, i) => {
    if (i === 0 && t.toLowerCase() === 'para' && tokens.length > 1)
      return { texto: 'to', classe: 'v', traduzida: true }
    if (t === 'E' && i > 0 && i < tokens.length - 1) return { texto: 'and', classe: 'p', traduzida: true }
    const en = traduzToken(t, g)
    if (!en) {
      const minusculo = t.toLowerCase()
      if (ARTIGOS_INGLESES.has(minusculo) && t === t.toLowerCase())
        return { texto: t, classe: 'p', traduzida: false }
      return { texto: t, classe: 'u', traduzida: false }
    }
    return {
      texto: en.texto === '' && literal ? 'a' : en.texto,
      classe: en.classe,
      traduzida: true,
      singular: en.singular,
    }
  })
  if (!palavras.some((p) => p.traduzida)) return undefined
  tokens.forEach((t, i) => {
    const en = procura(g.contextuais, t.toLowerCase())
    if (en !== undefined) palavras[i] = { texto: en, classe: 'n', traduzida: true }
  })
  let ordem: Palavra[] = palavras
  if (!literal) {
    if (palavras[0]?.classe === 'v') ordem = [palavras[0], ...processaFrase(palavras.slice(1), true)]
    else ordem = processaFrase(palavras, false)
  }
  const partes = ordem.flatMap((p) =>
    p.texto
      .split(' ')
      .filter(Boolean)
      .map((t) => ({ t, traduzida: p.traduzida })),
  )
  if (partes.length === 0) return undefined
  const montado = partes.map(({ t, traduzida }, i) => {
    if (constante) return t.toUpperCase()
    const acronimo = !traduzida && t.length > 1 && t === t.toUpperCase() && /[A-Z]/.test(t)
    if (i === 0) {
      if (pascal) return capitaliza(t)
      return acronimo ? t.toLowerCase() : t[0]?.toLowerCase() + t.slice(1)
    }
    return capitaliza(t)
  })
  let resultado = prefixo + (constante ? montado.join('_') : montado.join(''))
  const reservada = Object.hasOwn(RESERVADAS, resultado) ? RESERVADAS[resultado] : undefined
  if (reservada !== undefined) resultado = reservada
  return resultado === nome || /^\d/.test(resultado.replace(/^[_$]+/, '')) ? undefined : resultado
}

type Tipo =
  'function' | 'class' | 'interface' | 'type' | 'enum' | 'variable' | 'parameter' | 'method' | 'typeParameter'

interface Simbolo {
  id: number
  arquivo: string
  posicao: number
  antigo: string
  novo: string
  tipo: Tipo
  global: boolean
  exportado: boolean
  pacote: string
  classePai?: string
  familia?: string[]
}

interface Local {
  arquivo: string
  inicio: number
  tamanho: number
  prefixo: string
  sufixo: string
}

const PROPRIEDADE_NOME = (no: ts.Node): boolean => {
  const pai = no.parent
  if (!pai) return false
  if (ts.isPropertyAccessExpression(pai) && pai.name === no) return true
  if (ts.isPropertyAssignment(pai) && pai.name === no) return true
  if (ts.isPropertySignature(pai) && pai.name === no) return true
  if (ts.isPropertyDeclaration(pai) && pai.name === no) return true
  if (ts.isEnumMember(pai) && pai.name === no) return true
  if (ts.isMethodSignature(pai) && pai.name === no) return true
  if (ts.isMethodDeclaration(pai) && pai.name === no) return true
  if (ts.isGetAccessor(pai) || ts.isSetAccessor(pai)) return pai.name === no
  if (ts.isBindingElement(pai) && pai.propertyName === no) return true
  if (ts.isJsxAttribute(pai) && pai.name === no) return true
  if (ts.isQualifiedName(pai) && pai.right === no) return true
  return false
}

const ehAmbiente = (no: ts.Node): boolean => {
  for (let n: ts.Node | undefined = no; n; n = n.parent) {
    const mods = ts.canHaveModifiers(n) ? ts.getModifiers(n) : undefined
    if (mods?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword)) return true
  }
  return false
}

const qualifica = (novo: string, rel: string, g: Glossario): string => {
  const base = (rel.split('/').pop() ?? '')
    .replace(/\.(test|fuzz|erro)?\.?(ts|tsx)$/, '')
    .replace(/\.[a-z]+$/, '')
  const traduzido = traduzNome(base, g) ?? base
  const tokens = separaTokens(traduzido, g.unidades)
  const palavra =
    tokens.length > 0 ? tokens.map((t) => capitaliza(t.toLowerCase())).join('') : capitaliza(traduzido)
  if (!palavra || novo.toLowerCase().includes(palavra.toLowerCase())) return novo
  const pascal = /^[A-Z]/.test(novo)
  const constante = /^[A-Z][A-Z0-9_]+$/.test(novo)
  if (constante) return `${tokens.map((t) => t.toUpperCase()).join('_')}_${novo}`
  return pascal ? `${palavra}${novo}` : `${palavra[0]?.toLowerCase()}${palavra.slice(1)}${capitaliza(novo)}`
}

const coletaDeclaracoes = (
  pacote: string,
  arquivos: string[],
  g: Glossario,
  ignorados: Map<string, string[]>,
  literais: Set<string>,
  qualificados: Set<string>,
): Omit<Simbolo, 'id'>[] => {
  const saida: Omit<Simbolo, 'id'>[] = []
  const ignora = (motivo: string, nome: string) => {
    const l = ignorados.get(motivo) ?? []
    l.push(nome)
    ignorados.set(motivo, l)
  }
  for (const arq of arquivos) {
    if (!noFiltro(relative(RAIZ, arq))) continue
    if (arq.endsWith('.d.ts')) continue
    const sf = ts.createSourceFile(arq, readFileSync(arq, 'utf8'), ts.ScriptTarget.ES2023, true)
    const adiciona = (id: ts.Identifier, tipo: Tipo, global: boolean, classePai?: string) => {
      const declaracao = ts.findAncestor(
        id,
        (n) => ts.isVariableStatement(n) || (ts.isDeclarationStatement(n) && n.parent === sf),
      )
      const mods = declaracao && ts.canHaveModifiers(declaracao) ? ts.getModifiers(declaracao) : undefined
      const exportado =
        !!mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) &&
        !/\.(test|fuzz)\.tsx?$|\.test\.[a-z]+\.ts$/.test(arq)
      const rel = relative(RAIZ, arq)
      const chave = `${rel}:${id.getStart(sf)}`
      let novo = traduzNome(id.text, g, literais.has(chave), rel)
      if (novo && qualificados.has(chave)) novo = qualifica(novo, rel, g)
      if (!novo || novo === id.text) return
      saida.push({
        arquivo: arq,
        posicao: id.getStart(sf),
        antigo: id.text,
        novo,
        tipo,
        global,
        exportado: global && exportado,
        pacote,
        classePai,
      })
    }
    const visita = (no: ts.Node): void => {
      const topo = no.parent && (ts.isSourceFile(no.parent) || ts.isModuleBlock(no.parent))
      const estaNoTopo = (n: ts.Node) => {
        const p = n.parent?.parent?.parent
        return p !== undefined && (ts.isSourceFile(p) || ts.isModuleBlock(p))
      }
      if (ehAmbiente(no)) return
      if (ts.isFunctionDeclaration(no) && no.name) adiciona(no.name, 'function', !!topo)
      else if (ts.isClassDeclaration(no) && no.name) adiciona(no.name, 'class', !!topo)
      else if (ts.isInterfaceDeclaration(no)) adiciona(no.name, 'interface', !!topo)
      else if (ts.isTypeAliasDeclaration(no)) adiciona(no.name, 'type', !!topo)
      else if (ts.isEnumDeclaration(no)) adiciona(no.name, 'enum', !!topo)
      else if (ts.isTypeParameterDeclaration(no)) adiciona(no.name, 'typeParameter', false)
      else if (ts.isVariableDeclaration(no) && ts.isIdentifier(no.name))
        adiciona(no.name, 'variable', estaNoTopo(no))
      else if (ts.isParameter(no) && ts.isIdentifier(no.name)) {
        if (no.name.text === 'this') {
          ts.forEachChild(no, visita)
          return
        }
        const mods = ts.getModifiers(no)
        if (mods && mods.length > 0) ignora('propriedade de parametro', no.name.text)
        else adiciona(no.name, 'parameter', false)
      } else if (ts.isBindingElement(no) && ts.isIdentifier(no.name)) {
        const ligado = ts.isObjectBindingPattern(no.parent) && !no.propertyName
        if (ligado) {
          if (traduzNome(no.name.text, g)) ignora('propriedade ligada (desestruturacao)', no.name.text)
        } else adiciona(no.name, 'variable', false)
      } else if (ts.isMethodDeclaration(no) && ts.isIdentifier(no.name)) {
        if (ts.isClassLike(no.parent)) adiciona(no.name, 'method', true, no.parent.name?.text)
        else if (traduzNome(no.name.text, g)) ignora('metodo de objeto', no.name.text)
      }
      ts.forEachChild(no, visita)
    }
    visita(sf)
  }
  return saida
}

const buscaNo = (sf: ts.SourceFile, pos: number): ts.Node | undefined => {
  let achado: ts.Node | undefined
  const visita = (n: ts.Node) => {
    if (pos < n.getStart(sf) || pos >= n.getEnd()) return
    achado = n
    ts.forEachChild(n, visita)
  }
  visita(sf)
  return achado
}

const criaServico = (p: Projeto, cache: Map<string, string | undefined>) => {
  const le = (f: string) => {
    if (!cache.has(f)) cache.set(f, ts.sys.readFile(f))
    return cache.get(f)
  }
  const host: ts.LanguageServiceHost = {
    getScriptFileNames: () => p.arquivos,
    getScriptVersion: () => '1',
    getScriptSnapshot: (f) => {
      const t = le(f)
      return t === undefined ? undefined : ts.ScriptSnapshot.fromString(t)
    },
    getCurrentDirectory: () => p.dir,
    getCompilationSettings: () => p.opcoes,
    getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
    fileExists: ts.sys.fileExists,
    readFile: le,
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
    realpath: ts.sys.realpath,
  }
  return ts.createLanguageService(host, ts.createDocumentRegistry())
}

const noRepositorio = (f: string) => f.startsWith(RAIZ) && !f.includes('/node_modules/')

interface Proposta {
  simbolo: Simbolo
  locais: Local[]
  motivoRecusa?: string
}

interface LiteralDeChave {
  arquivo: string
  inicio: number
  tamanho: number
  objeto: ts.TypeNode
}

const coletaLiteraisDeChave = (
  programa: ts.Program,
  arquivos: Set<string>,
): Map<string, LiteralDeChave[]> => {
  const mapa = new Map<string, LiteralDeChave[]>()
  const adiciona = (sf: ts.SourceFile, alvo: ts.TypeNode, objeto: ts.TypeNode) => {
    const nos = ts.isUnionTypeNode(alvo) ? alvo.types : [alvo]
    for (const n of nos) {
      if (ts.isLiteralTypeNode(n) && ts.isStringLiteral(n.literal)) {
        const l = mapa.get(n.literal.text) ?? []
        l.push({
          arquivo: sf.fileName,
          inicio: n.literal.getStart(sf) + 1,
          tamanho: n.literal.text.length,
          objeto,
        })
        mapa.set(n.literal.text, l)
      }
    }
  }
  for (const sf of programa.getSourceFiles()) {
    if (!arquivos.has(sf.fileName)) continue
    const visita = (no: ts.Node): void => {
      if (ts.isIndexedAccessTypeNode(no)) adiciona(sf, no.indexType, no.objectType)
      else if (
        ts.isTypeReferenceNode(no) &&
        ts.isIdentifier(no.typeName) &&
        ['Pick', 'Omit'].includes(no.typeName.text) &&
        no.typeArguments?.length === 2
      )
        adiciona(sf, no.typeArguments[1] as ts.TypeNode, no.typeArguments[0] as ts.TypeNode)
      ts.forEachChild(no, visita)
    }
    visita(sf)
  }
  return mapa
}

interface Hierarquia {
  bases: Map<ts.Node, Set<ts.Node>>
  derivadas: Map<ts.Node, Set<ts.Node>>
}

const declaracaoDe = (s: ts.Symbol | undefined): ts.Node | undefined =>
  s?.declarations?.find((d) => ts.isClassLike(d))

const montaHierarquia = (programa: ts.Program, checker: ts.TypeChecker): Hierarquia => {
  const h: Hierarquia = { bases: new Map(), derivadas: new Map() }
  const liga = (mapa: Map<ts.Node, Set<ts.Node>>, de: ts.Node, para: ts.Node) =>
    mapa.set(de, new Set([...(mapa.get(de) ?? []), para]))
  for (const sf of programa.getSourceFiles()) {
    if (
      programa.isSourceFileDefaultLibrary(sf) ||
      programa.isSourceFileFromExternalLibrary(sf) ||
      sf.fileName.includes('/node_modules/')
    )
      continue
    const visita = (no: ts.Node): void => {
      if (ts.isClassDeclaration(no) || ts.isClassExpression(no)) {
        const heranca = no.heritageClauses?.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword)
        const expr = heranca?.types[0]?.expression
        let base = expr ? checker.getSymbolAtLocation(expr) : undefined
        if (base && base.flags & ts.SymbolFlags.Alias) base = checker.getAliasedSymbol(base)
        const decl = declaracaoDe(base)
        if (decl) {
          liga(h.bases, no, decl)
          liga(h.derivadas, decl, no)
        }
      }
      ts.forEachChild(no, visita)
    }
    visita(sf)
  }
  return h
}

const fecho = (inicio: ts.Node, mapa: Map<ts.Node, Set<ts.Node>>): Set<ts.Node> => {
  const visto = new Set<ts.Node>()
  const fila = [inicio]
  while (fila.length > 0) {
    const atual = fila.pop() as ts.Node
    for (const n of mapa.get(atual) ?? []) {
      if (!visto.has(n)) {
        visto.add(n)
        fila.push(n)
      }
    }
  }
  return visto
}

const membrosDe = (c: ts.Node): Set<string> => {
  const nomes = new Set<string>()
  if (!ts.isClassLike(c)) return nomes
  for (const m of c.members)
    if (m.name && (ts.isIdentifier(m.name) || ts.isStringLiteral(m.name))) nomes.add(m.name.text)
  return nomes
}

const conflitoDeMembro = (h: Hierarquia, sf: ts.SourceFile, s: Simbolo): string | undefined => {
  const no = buscaNo(sf, s.posicao)
  const interfacePai = no ? ts.findAncestor(no, ts.isInterfaceDeclaration) : undefined
  if (interfacePai) {
    const iguais = interfacePai.members.some(
      (m) => m.name && ts.isIdentifier(m.name) && m.name.text === s.novo,
    )
    return iguais ? `membro ${s.novo} ja existe em ${interfacePai.name.text}` : undefined
  }
  const classe = no ? ts.findAncestor(no, (n): n is ts.ClassLikeDeclaration => ts.isClassLike(n)) : undefined
  if (!classe) return undefined
  const familia = new Set<ts.Node>([classe, ...fecho(classe, h.bases), ...fecho(classe, h.derivadas)])
  for (const c of familia) {
    if (membrosDe(c).has(s.novo)) return `membro ${s.novo} ja existe na familia de ${s.classePai ?? '?'}`
  }
  s.familia = [
    ...new Set([
      ...(s.familia ?? []),
      ...[...familia].map(
        (c) => `${(c as ts.ClassLikeDeclaration).name?.text ?? '?'}@${c.getSourceFile().fileName}`,
      ),
    ]),
  ]
  return undefined
}

const SIGNIFICADO =
  ts.SymbolFlags.Value | ts.SymbolFlags.Type | ts.SymbolFlags.Namespace | ts.SymbolFlags.Alias

const calculaPropostas = (
  pacotes: string[],
  literais: Set<string>,
  qualificados: Set<string>,
): { propostas: Proposta[]; ignorados: Map<string, string[]>; topos: Map<string, Set<string>> } => {
  const g = carregaGlossario()
  const projetos = montaProjetos()
  const ignorados = new Map<string, string[]>()
  const simbolos: Simbolo[] = []
  const topos = new Map<string, Set<string>>()
  for (const pacote of pacotes) {
    const proj = projetos.find((p) => p.nome === raizDe(pacote))
    if (!proj) throw new Error(`pacote desconhecido: ${pacote}`)
    topos.set(pacote, nomesDoTopo(proj.arquivos))
    for (const s of coletaDeclaracoes(pacote, proj.arquivos, g, ignorados, literais, qualificados))
      simbolos.push({ ...s, id: simbolos.length })
  }
  const propostas: Proposta[] = simbolos.map((s) => ({ simbolo: s, locais: [] }))
  const cache = new Map<string, string | undefined>()
  const palavrasDe = new Map<string, Set<string>>()
  const palavrasDoArquivo = (f: string) => {
    let s = palavrasDe.get(f)
    if (!s) {
      s = new Set(readFileSync(f, 'utf8').match(/[A-Za-z_$][\w$]*/g) ?? [])
      palavrasDe.set(f, s)
    }
    return s
  }
  for (const proj of projetos) {
    const vocabulario = new Set<string>()
    for (const f of proj.arquivos) for (const w of palavrasDoArquivo(f)) vocabulario.add(w)
    const conjunto = new Set(proj.arquivos)
    const candidatos = propostas.filter((p) => {
      if (p.motivoRecusa) return false
      const dono = p.simbolo.pacote
      if (!p.simbolo.global) return proj.nome === raizDe(dono)
      return conjunto.has(p.simbolo.arquivo) || vocabulario.has(p.simbolo.antigo)
    })
    if (candidatos.length === 0) continue
    const servico = criaServico(proj, cache)
    const programa = servico.getProgram()
    if (!programa) continue
    const checker = programa.getTypeChecker()
    const chaves = coletaLiteraisDeChave(programa, conjunto)
    const hierarquia = montaHierarquia(programa, checker)
    const porSimbolo = new Map<ts.Symbol, Proposta>()
    for (const prop of candidatos) {
      const sfDecl = programa.getSourceFile(prop.simbolo.arquivo)
      const noDecl = sfDecl ? buscaNo(sfDecl, prop.simbolo.posicao) : undefined
      const sim = noDecl ? checker.getSymbolAtLocation(noDecl) : undefined
      if (sim) porSimbolo.set(checker.getExportSymbolOfSymbol(sim), prop)
    }
    for (const prop of candidatos) {
      const s = prop.simbolo
      const sf = programa.getSourceFile(s.arquivo)
      if (!sf) continue
      if (s.tipo === 'method') {
        const conflito = conflitoDeMembro(hierarquia, sf, s)
        if (conflito) {
          prop.motivoRecusa = conflito
          continue
        }
      }
      const locais = servico.findRenameLocations(s.arquivo, s.posicao, false, false, {
        providePrefixAndSuffixTextForRename: true,
      })
      if (!locais) continue
      for (const l of locais) {
        if (!noRepositorio(l.fileName)) {
          prop.motivoRecusa = `local fora do repositorio: ${l.fileName}`
          break
        }
        const alvo = programa.getSourceFile(l.fileName)
        if (!alvo) continue
        const no = buscaNo(alvo, l.textSpan.start)
        if (no && PROPRIEDADE_NOME(no) && s.tipo !== 'method' && !l.prefixText) {
          prop.motivoRecusa = `toca propriedade: ${relative(RAIZ, l.fileName)}`
          break
        }
        if (no) {
          const visiveis = checker.getSymbolsInScope(no, SIGNIFICADO)
          const colide = visiveis.find((v) => {
            if (v.escapedName !== s.novo) return false
            const decls = v.declarations ?? []
            if (decls.length === 0) return false
            const delib = decls.every((d) => programa.isSourceFileDefaultLibrary(d.getSourceFile()))
            if (delib) return palavrasDoArquivo(l.fileName).has(s.novo)
            return true
          })
          if (colide && !PROPRIEDADE_NOME(no)) {
            prop.motivoRecusa = `colide com ${s.novo} em ${relative(RAIZ, l.fileName)}`
            break
          }
          const irma = visiveis.find((v) => {
            const outra = porSimbolo.get(checker.getExportSymbolOfSymbol(v))
            return (
              outra !== undefined &&
              outra !== prop &&
              outra.simbolo.novo === s.novo &&
              !(outra.simbolo.antigo === s.antigo && outra.simbolo.arquivo === s.arquivo)
            )
          })
          if (irma && !PROPRIEDADE_NOME(no)) {
            prop.motivoRecusa = `outro simbolo tambem vira ${s.novo} em ${relative(RAIZ, l.fileName)}`
            break
          }
        }
        if (!prop.locais.some((x) => x.arquivo === l.fileName && x.inicio === l.textSpan.start)) {
          prop.locais.push({
            arquivo: l.fileName,
            inicio: l.textSpan.start,
            tamanho: l.textSpan.length,
            prefixo: l.prefixText ?? '',
            sufixo: l.suffixText ?? '',
          })
        }
      }
      if (s.tipo === 'method' && !prop.motivoRecusa) {
        for (const lit of chaves.get(s.antigo) ?? []) {
          const tipoObjeto = checker.getTypeFromTypeNode(lit.objeto)
          const propriedade = tipoObjeto.getProperty(s.antigo)
          const declaracao = buscaNo(sf, s.posicao)?.parent
          if (
            !propriedade ||
            !declaracao ||
            !propriedade.declarations?.includes(declaracao as ts.Declaration)
          )
            continue
          if (!prop.locais.some((x) => x.arquivo === lit.arquivo && x.inicio === lit.inicio)) {
            prop.locais.push({
              arquivo: lit.arquivo,
              inicio: lit.inicio,
              tamanho: lit.tamanho,
              prefixo: '',
              sufixo: '',
            })
          }
        }
      }
    }
    servico.dispose()
  }
  return { propostas, ignorados, topos }
}

const nomesDoTopo = (arquivos: string[]): Set<string> => {
  const nomes = new Set<string>()
  for (const arq of arquivos) {
    if (arq.endsWith('.d.ts') || /\.(test|fuzz)\.tsx?$|\.test\.[a-z]+\.ts$/.test(arq)) continue
    const sf = ts.createSourceFile(arq, readFileSync(arq, 'utf8'), ts.ScriptTarget.ES2023, true)
    for (const no of sf.statements) {
      const mods = ts.canHaveModifiers(no) ? ts.getModifiers(no) : undefined
      if (!mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue
      if (
        (ts.isFunctionDeclaration(no) ||
          ts.isClassDeclaration(no) ||
          ts.isInterfaceDeclaration(no) ||
          ts.isTypeAliasDeclaration(no) ||
          ts.isEnumDeclaration(no)) &&
        no.name
      )
        nomes.add(no.name.text)
      else if (ts.isVariableStatement(no))
        for (const d of no.declarationList.declarations) if (ts.isIdentifier(d.name)) nomes.add(d.name.text)
    }
  }
  return nomes
}

const resolveConflitos = (propostas: Proposta[], topos: Map<string, Set<string>>) => {
  const metodos = new Map<string, Proposta[]>()
  for (const p of propostas) {
    if (p.motivoRecusa || p.simbolo.tipo !== 'method') continue
    const l = metodos.get(p.simbolo.novo) ?? []
    l.push(p)
    metodos.set(p.simbolo.novo, l)
  }
  for (const [novo, ps] of metodos) {
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i] as Proposta
        const b = ps[j] as Proposta
        if (a.simbolo.antigo === b.simbolo.antigo && a.simbolo.classePai === b.simbolo.classePai) continue
        const fa = new Set(a.simbolo.familia ?? [])
        if ((b.simbolo.familia ?? []).some((c) => fa.has(c))) {
          a.motivoRecusa ??= `membro ${novo} igual na familia de ${a.simbolo.classePai ?? '?'}`
          b.motivoRecusa ??= `membro ${novo} igual na familia de ${b.simbolo.classePai ?? '?'}`
        }
      }
    }
  }
  const porNomeNoPacote = new Map<string, Proposta[]>()
  for (const p of propostas) {
    if (p.motivoRecusa || !p.simbolo.exportado || p.simbolo.tipo === 'method') continue
    const k = `${p.simbolo.pacote}\0${p.simbolo.novo}`
    const l = porNomeNoPacote.get(k) ?? []
    l.push(p)
    porNomeNoPacote.set(k, l)
    if (topos.get(p.simbolo.pacote)?.has(p.simbolo.novo))
      p.motivoRecusa = `ja existe ${p.simbolo.novo} no pacote`
  }
  for (const ps of porNomeNoPacote.values())
    if (new Set(ps.map((p) => `${p.simbolo.arquivo}\0${p.simbolo.antigo}`)).size > 1)
      for (const p of ps) p.motivoRecusa ??= `dois simbolos do pacote viram ${p.simbolo.novo}`
  const porSpan = new Map<string, Proposta[]>()
  for (const p of propostas) {
    if (p.motivoRecusa) continue
    for (const l of p.locais) {
      const k = `${l.arquivo}:${l.inicio}`
      const l2 = porSpan.get(k) ?? []
      l2.push(p)
      porSpan.set(k, l2)
    }
  }
  for (const [k, ps] of porSpan) {
    const unicos = [...new Set(ps)]
    const primeiro = unicos[0]
    const mesmos = unicos.every(
      (p) =>
        p.simbolo.antigo === primeiro?.simbolo.antigo &&
        p.simbolo.novo === primeiro?.simbolo.novo &&
        p.simbolo.arquivo === primeiro?.simbolo.arquivo,
    )
    if (unicos.length > 1 && !mesmos)
      for (const p of unicos) p.motivoRecusa = `edicao sobreposta em ${relative(RAIZ, k)}`
  }
}

const relatorio = (propostas: Proposta[], ignorados: Map<string, string[]>) => {
  const vistos = new Set<string>()
  const aplicaveis = propostas.filter((p) => {
    if (p.motivoRecusa) return false
    const posicoes = p.locais
      .map((l) => l.inicio)
      .sort((a, b) => a - b)
      .join(',')
    const chave = `${p.simbolo.arquivo}\0${p.simbolo.antigo}\0${p.simbolo.novo}\0${posicoes}`
    if (vistos.has(chave)) return false
    vistos.add(chave)
    return true
  })
  const recusadas = propostas.filter((p) => p.motivoRecusa)
  const porTipo = new Map<string, number>()
  for (const p of aplicaveis) porTipo.set(p.simbolo.tipo, (porTipo.get(p.simbolo.tipo) ?? 0) + 1)
  console.log(
    `propostas: ${propostas.length}; aplicaveis: ${aplicaveis.length}; recusadas: ${recusadas.length}`,
  )
  console.log([...porTipo.entries()].map(([t, n]) => `${t}:${n}`).join(' '))
  for (const [motivo, nomes] of ignorados)
    console.log(`ignorados (${motivo}): ${new Set(nomes).size} nomes distintos`)
  return { aplicaveis, recusadas }
}

const aplicaEdicoes = (propostas: Proposta[]) => {
  const porArquivo = new Map<string, { inicio: number; tamanho: number; texto: string }[]>()
  for (const p of propostas) {
    for (const l of p.locais) {
      const lista = porArquivo.get(l.arquivo) ?? []
      lista.push({ inicio: l.inicio, tamanho: l.tamanho, texto: `${l.prefixo}${p.simbolo.novo}${l.sufixo}` })
      porArquivo.set(l.arquivo, lista)
    }
  }
  for (const [arquivo, edicoes] of porArquivo) {
    let texto = readFileSync(arquivo, 'utf8')
    for (const e of edicoes.sort((a, b) => b.inicio - a.inicio)) {
      texto = texto.slice(0, e.inicio) + e.texto + texto.slice(e.inicio + e.tamanho)
    }
    writeFileSync(arquivo, texto)
  }
  return porArquivo.size
}

const ehComposto = (n: string) =>
  /[a-z0-9][A-Z]/.test(n) || /^[A-Z][a-z0-9]+[A-Z]/.test(n) || /^[A-Z0-9]+_[A-Z0-9_]+$/.test(n)

const substituiForaDeIdentificadores = (
  arquivo: string,
  texto: string,
  regex: RegExp,
  mapa: Map<string, string>,
): string => {
  const sf = ts.createSourceFile(
    arquivo,
    texto,
    ts.ScriptTarget.ES2023,
    true,
    arquivo.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
  const protegidos = new Set<number>()
  const visita = (no: ts.Node) => {
    if (ts.isIdentifier(no) || ts.isPrivateIdentifier(no)) protegidos.add(no.getStart(sf))
    ts.forEachChild(no, visita)
  }
  visita(sf)
  return texto.replace(regex, (m, _grupo: string, offset: number) =>
    protegidos.has(offset) ? m : (mapa.get(m) ?? m),
  )
}

const coletaPropriedades = (rastreados: string[]): Set<string> => {
  const nomes = new Set<string>()
  for (const rel of rastreados) {
    const base = rel.split('/').pop() ?? ''
    nomes.add(base.split('.')[0] ?? '')
    for (const parte of rel.split('/')) nomes.add(parte)
  }
  for (const rel of rastreados) {
    if (!/\.(ts|tsx|mts|js|mjs)$/.test(rel)) continue
    const abs = join(RAIZ, rel)
    const sf = ts.createSourceFile(abs, readFileSync(abs, 'utf8'), ts.ScriptTarget.ES2023, true)
    const visita = (no: ts.Node) => {
      if (ts.isIdentifier(no)) nomes.add(no.text)
      if (
        ts.isPropertyAssignment(no) ||
        ts.isPropertySignature(no) ||
        ts.isPropertyDeclaration(no) ||
        ts.isShorthandPropertyAssignment(no)
      ) {
        if (ts.isIdentifier(no.name)) nomes.add(no.name.text)
      } else if (ts.isPropertyAccessExpression(no)) nomes.add(no.name.text)
      else if (ts.isBindingElement(no) && no.propertyName && ts.isIdentifier(no.propertyName))
        nomes.add(no.propertyName.text)
      ts.forEachChild(no, visita)
    }
    visita(sf)
  }
  return nomes
}

const atualizaTextos = (pacotes: string[]) => {
  const mapa = new Map<string, Set<string>>()
  {
    const arq = join(process.env.PROPOSTA_DIR ?? '/tmp', `proposta-${pacotes.join('-')}.json`)
    const dados = JSON.parse(readFileSync(arq, 'utf8')) as {
      aplicaveis: { antigo: string; novo: string; global: boolean; tipo: string }[]
    }
    for (const a of dados.aplicaveis) {
      if (!a.global || a.tipo === 'method' || !ehComposto(a.antigo)) continue
      const l = mapa.get(a.antigo) ?? new Set<string>()
      l.add(a.novo)
      mapa.set(a.antigo, l)
    }
  }
  const rastreados = git(['ls-files']).split('\n').filter(Boolean)
  const propriedades = coletaPropriedades(rastreados)
  const unico = new Map<string, string>()
  for (const [antigo, novos] of mapa) {
    if (novos.size !== 1 || propriedades.has(antigo)) continue
    unico.set(antigo, [...novos][0] as string)
  }
  for (const [antigo, novo] of Object.entries(carregaGlossario().textosExtras)) unico.set(antigo, novo)
  const regex = new RegExp(
    `(?<![A-Za-z0-9_$])(${[...unico.keys()].sort((a, b) => b.length - a.length).join('|')})(?![A-Za-z0-9_$])`,
    'g',
  )
  let n = 0
  for (const rel of rastreados) {
    if (
      rel.startsWith('docs/adr/') ||
      rel.startsWith('docs/renames/') ||
      rel === 'bun.lock' ||
      rel.endsWith('glossario-pt-en.json')
    )
      continue
    if (rel === 'scripts/rename-identifiers.ts') continue
    if (!/\.(ts|tsx|mts|js|mjs|md|json|yml|yaml|sh)$/.test(rel)) continue
    const abs = join(RAIZ, rel)
    if (!existsSync(abs)) continue
    const texto = readFileSync(abs, 'utf8')
    const novo = /\.(ts|tsx|mts|js|mjs)$/.test(rel)
      ? substituiForaDeIdentificadores(abs, texto, regex, unico)
      : texto.replace(regex, (m) => unico.get(m) ?? m)
    if (novo !== texto) {
      writeFileSync(abs, novo)
      n++
    }
  }
  console.log(`textos atualizados em ${n} arquivos (${unico.size} nomes)`)
}

const caractereDeNome = (c: string | undefined) => c !== undefined && /[A-Za-z0-9_-]/.test(c)

const trocaTrecho = (texto: string, de: string, para: string): string => {
  let saida = ''
  let i = 0
  for (;;) {
    const k = texto.indexOf(de, i)
    if (k < 0) break
    const fim = k + de.length
    if (caractereDeNome(texto[fim])) {
      saida += texto.slice(i, fim)
      i = fim
      continue
    }
    saida += texto.slice(i, k) + para
    i = fim
  }
  return saida + texto.slice(i)
}

const contemPalavra = (texto: string, palavra: string): boolean => {
  let i = 0
  for (;;) {
    const k = texto.indexOf(palavra, i)
    if (k < 0) return false
    const fim = k + palavra.length
    if (!/[A-Za-z0-9_$]/.test(texto[k - 1] ?? '') && !/[A-Za-z0-9_$]/.test(texto[fim] ?? '')) return true
    i = fim
  }
}

const NOMES_DE_PACOTE: Record<string, string> = { tipos: 'types', motor: 'engine', mascote: 'mascot' }

const renomeiaPacotes = (pacotes: string[]) => {
  const rastreados = git(['ls-files'])
    .split('\n')
    .filter((f) => f && !f.startsWith('docs/adr/') && !f.startsWith('docs/renames/') && f !== 'bun.lock')
    .filter((f) => ARQUIVOS_DE_TEXTO.test(f) || f === 'Dockerfile')
  for (const antigo of pacotes) {
    const novo = NOMES_DE_PACOTE[antigo]
    if (!novo) throw new Error(`sem nome novo para o pacote ${antigo}`)
    git(['mv', `packages/${antigo}`, `packages/${novo}`])
  }
  let n = 0
  for (const rel of rastreados) {
    const caminho = rel.replace(/^packages\/([a-z]+)\//, (m, p: string) =>
      NOMES_DE_PACOTE[p] && pacotes.includes(p) ? `packages/${NOMES_DE_PACOTE[p]}/` : m,
    )
    const abs = join(RAIZ, caminho)
    if (!existsSync(abs)) continue
    const texto = readFileSync(abs, 'utf8')
    let novo = texto
    for (const antigo of pacotes) {
      const depois = NOMES_DE_PACOTE[antigo] as string
      novo = trocaTrecho(novo, `@broto/${antigo}`, `@broto/${depois}`)
      novo = trocaTrecho(novo, `packages/${antigo}`, `packages/${depois}`)
    }
    if (novo !== texto) {
      writeFileSync(abs, novo)
      n++
    }
  }
  console.log(`pacotes renomeados: ${pacotes.join(', ')}; ${n} arquivos atualizados`)
}

const renomeiaDobles = (pacotes: string[]) => {
  const arq = join(process.env.PROPOSTA_DIR ?? '/tmp', `proposta-${pacotes.join('-')}.json`)
  const dados = JSON.parse(readFileSync(arq, 'utf8')) as {
    aplicaveis: { antigo: string; novo: string; tipo: string; classePai?: string }[]
  }
  const porClasse = new Map<string, Map<string, string>>()
  for (const a of dados.aplicaveis) {
    if (a.tipo !== 'method' || !a.classePai) continue
    const m = porClasse.get(a.classePai) ?? new Map<string, string>()
    m.set(a.antigo, a.novo)
    porClasse.set(a.classePai, m)
  }
  const arquivos = git(['ls-files'])
    .split('\n')
    .filter((f) => /\.test\.tsx?$/.test(f) || /\/(teste|test)\//.test(f))
    .filter((f) => /\.tsx?$/.test(f))
  let total = 0
  for (const rel of arquivos) {
    const abs = join(RAIZ, rel)
    if (!existsSync(abs)) continue
    const texto = readFileSync(abs, 'utf8')
    const sf = ts.createSourceFile(abs, texto, ts.ScriptTarget.ES2023, true)
    const edicoes: { inicio: number; fim: number; texto: string }[] = []
    const visita = (no: ts.Node): void => {
      if (ts.isAsExpression(no) && ts.isTypeReferenceNode(no.type) && ts.isIdentifier(no.type.typeName)) {
        const mapa = porClasse.get(no.type.typeName.text)
        let alvo: ts.Expression = no.expression
        while (ts.isAsExpression(alvo) || ts.isParenthesizedExpression(alvo)) alvo = alvo.expression
        if (mapa && ts.isObjectLiteralExpression(alvo)) {
          for (const p of alvo.properties) {
            if (
              (ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p)) &&
              ts.isIdentifier(p.name) &&
              mapa.has(p.name.text)
            )
              edicoes.push({
                inicio: p.name.getStart(sf),
                fim: p.name.getEnd(),
                texto: mapa.get(p.name.text) as string,
              })
          }
        }
      }
      ts.forEachChild(no, visita)
    }
    visita(sf)
    if (edicoes.length === 0) continue
    let novo = texto
    for (const e of edicoes.sort((a, b) => b.inicio - a.inicio))
      novo = novo.slice(0, e.inicio) + e.texto + novo.slice(e.fim)
    writeFileSync(abs, novo)
    total += edicoes.length
  }
  console.log(`chaves de dobles de teste renomeadas: ${total}`)
}

const kebabParaCamel = (s: string) => s.replace(/-([a-zA-Z0-9])/g, (_, c: string) => c.toUpperCase())
const camelParaKebab = (s: string, g: Glossario) =>
  separaTokens(s, g.unidades)
    .map((t) => t.toLowerCase())
    .join('-')

const traduzParte = (parte: string, g: Glossario): string => {
  const fixo = procura(g.arquivos, parte)
  if (fixo !== undefined) return fixo
  if (parte.includes('-')) {
    const camel = kebabParaCamel(parte)
    const novo = traduzNome(camel, g)
    return novo ? camelParaKebab(novo, g) : parte
  }
  return traduzNome(parte, g) ?? parte
}

export const traduzSegmento = (nome: string, g: Glossario, ehDir: boolean): string => {
  if (g.pastasFixas.includes(nome)) return nome
  const fixo = procura(g.arquivos, nome)
  if (fixo !== undefined) return fixo
  if (ehDir) return traduzParte(nome, g)
  const partes = nome.split('.')
  if (partes.length === 1) return nome
  const ext = partes.pop() ?? ''
  return [...partes.map((p) => traduzParte(p, g)), ext].join('.')
}

const git = (args: string[]) => {
  const r = spawnSync('git', args, { cwd: RAIZ, encoding: 'utf8', maxBuffer: 1 << 28 })
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`)
  return r.stdout
}

const EXTENSOES_RESOLVIDAS = ['', '.ts', '.tsx', '.mts', '.js', '.mjs', '.json', '.css']

const resolveEspecificador = (
  dirDe: string,
  especificador: string,
  existe: (p: string) => boolean,
): string | undefined => {
  const base = join(dirDe, especificador)
  for (const ext of EXTENSOES_RESOLVIDAS) {
    const c = base + ext
    if (existe(c) && !c.endsWith(sep)) return c
  }
  for (const idx of ['index.ts', 'index.tsx', 'index.js']) {
    const c = join(base, idx)
    if (existe(c)) return c
  }
  return undefined
}

const caminhosDeTexto = (rel: string) => rel.split(sep).join('/')

const planejaMovimentos = (pacote: string, g: Glossario) => {
  const raizPacote = raizDe(pacote)
  const arquivos = git(['ls-files', raizPacote]).split('\n').filter(Boolean)
  const mapaArquivos = new Map<string, string>()
  const mapaDirs = new Map<string, string>()
  for (const rel of arquivos) {
    const partes = rel.split('/')
    const profundidade = pacote === 'scripts' ? 1 : 2
    const base = partes.slice(0, profundidade)
    const resto = partes.slice(profundidade)
    if (resto.length === 0) continue
    if (!noFiltro(rel)) continue
    const novas: string[] = []
    resto.forEach((p, i) => {
      const ehDir = i < resto.length - 1
      if (!ehDir && ['package.json', 'tsconfig.json'].includes(p)) {
        novas.push(p)
        return
      }
      novas.push(traduzSegmento(p, g, ehDir))
    })
    const novo = [...base, ...novas].join('/')
    if (novo !== rel) mapaArquivos.set(rel, novo)
    for (let k = 1; k < resto.length; k++) {
      const antigoDir = [...base, ...resto.slice(0, k)].join('/')
      const novoDir = [...base, ...novas.slice(0, k)].join('/')
      if (antigoDir !== novoDir) mapaDirs.set(antigoDir, novoDir)
    }
  }
  const destinos = new Map<string, string>()
  const conflitos: string[] = []
  for (const [a, b] of mapaArquivos) {
    const outro = destinos.get(b)
    if (outro) conflitos.push(`${a} e ${outro} -> ${b}`)
    destinos.set(b, a)
  }
  const existentes = new Set(arquivos)
  for (const [a, b] of mapaArquivos)
    if (existentes.has(b) && !mapaArquivos.has(b)) conflitos.push(`${a} -> ${b} (ja existe)`)
  return { mapaArquivos, mapaDirs, conflitos }
}

const ARQUIVOS_DE_TEXTO = /\.(ts|tsx|mts|js|mjs|json|md|css|html|yml|yaml|sh|toml|swift|txt)$/

const aplicaMovimentos = (pacote: string, g: Glossario, simulado: boolean) => {
  const { mapaArquivos, mapaDirs, conflitos } = planejaMovimentos(pacote, g)
  console.log(
    `arquivos a mover: ${mapaArquivos.size}; pastas: ${mapaDirs.size}; conflitos: ${conflitos.length}`,
  )
  for (const c of conflitos) console.log(`  conflito: ${c}`)
  if (simulado || conflitos.length > 0) {
    for (const [a, b] of [...mapaArquivos].slice(0, 400)) console.log(`  ${a} -> ${b}`)
    return
  }
  const rastreados = git(['ls-files'])
    .split('\n')
    .filter((f) => f && !f.startsWith('docs/adr/') && ARQUIVOS_DE_TEXTO.test(f) && f !== 'bun.lock')
  const existeAntes = new Set(git(['ls-files']).split('\n').filter(Boolean))
  const novoCaminho = (rel: string) => mapaArquivos.get(rel) ?? rel
  const reescritos = new Map<string, string>()
  for (const rel of rastreados) {
    if (!/\.(ts|tsx|mts|js|mjs)$/.test(rel)) continue
    const abs = join(RAIZ, rel)
    const texto = readFileSync(abs, 'utf8')
    const sf = ts.createSourceFile(abs, texto, ts.ScriptTarget.ES2023, true)
    const edicoes: { inicio: number; fim: number; texto: string }[] = []
    const visita = (no: ts.Node) => {
      if (ts.isStringLiteral(no) || ts.isNoSubstitutionTemplateLiteral(no)) {
        const v = no.text
        if (v.startsWith('./') || v.startsWith('../')) {
          const alvo = resolveEspecificador(dirname(rel), v, (p) => existeAntes.has(caminhosDeTexto(p)))
          if (alvo) {
            const alvoRel = caminhosDeTexto(alvo)
            const novoAlvo = novoCaminho(alvoRel)
            const novoImportador = novoCaminho(rel)
            let destino = relative(dirname(novoImportador), novoAlvo)
            const extEspec = extname(v)
            const alvoTemExt =
              EXTENSOES_RESOLVIDAS.includes(extEspec) && extEspec !== '' && alvoRel.endsWith(extEspec)
            const viaIndex = !alvoTemExt && /\/index\.(ts|tsx|js)$/.test(alvoRel) && !v.endsWith('index')
            if (!alvoTemExt) destino = destino.replace(/\.(ts|tsx|mts|js|mjs)$/, '')
            if (viaIndex) destino = destino.replace(/\/index$/, '').replace(/^index$/, '.')
            if (!destino.startsWith('.')) destino = `./${destino}`
            const barraFinal = v.endsWith('/') ? '/' : ''
            const final = destino + barraFinal
            if (final !== v) edicoes.push({ inicio: no.getStart(sf) + 1, fim: no.getEnd() - 1, texto: final })
          }
        }
      }
      ts.forEachChild(no, visita)
    }
    visita(sf)
    if (edicoes.length > 0) {
      let novo = texto
      for (const e of edicoes.sort((a, b) => b.inicio - a.inicio))
        novo = novo.slice(0, e.inicio) + e.texto + novo.slice(e.fim)
      reescritos.set(rel, novo)
    }
  }
  for (const [rel, texto] of reescritos) writeFileSync(join(RAIZ, rel), texto)
  console.log(`especificadores reescritos em ${reescritos.size} arquivos`)
  const dirsOrdenados = [...mapaDirs.keys()]
  for (const [a, b] of mapaArquivos) {
    spawnSync('mkdir', ['-p', dirname(join(RAIZ, b))])
    git(['mv', a, b])
  }
  void dirsOrdenados
  const substituicoes: [string, string][] = [
    ...[...mapaArquivos].map(([a, b]) => [a, b] as [string, string]),
    ...[...mapaDirs].map(([a, b]) => [a, b] as [string, string]),
  ].sort((x, y) => y[0].length - x[0].length)
  const alterados: string[] = []
  const atuais = git(['ls-files'])
    .split('\n')
    .filter((f) => f && !f.startsWith('docs/adr/') && ARQUIVOS_DE_TEXTO.test(f) && f !== 'bun.lock')
  for (const rel of atuais) {
    const abs = join(RAIZ, rel)
    if (!existsSync(abs)) continue
    const texto = readFileSync(abs, 'utf8')
    let novo = texto
    for (const [a, b] of substituicoes) novo = trocaTrecho(novo, a, b)
    if (novo !== texto) {
      writeFileSync(abs, novo)
      alterados.push(rel)
    }
  }
  console.log(`caminhos citados atualizados em ${alterados.length} arquivos`)
  const subcaminhos = atualizaExports(pacote, g, mapaArquivos)
  let n = 0
  for (const rel of atuais) {
    const abs = join(RAIZ, rel)
    if (!existsSync(abs)) continue
    const texto = readFileSync(abs, 'utf8')
    let novo = texto
    for (const [a, b] of subcaminhos)
      novo = trocaTrecho(novo, `@broto/${pacote}/${a}`, `@broto/${pacote}/${b}`)
    if (novo !== texto) {
      writeFileSync(abs, novo)
      n++
    }
  }
  console.log(`subcaminhos de pacote atualizados em ${n} arquivos`)
  const mapa = { arquivos: Object.fromEntries(mapaArquivos), pastas: Object.fromEntries(mapaDirs) }
  const pasta = join(RAIZ, 'docs/renames')
  spawnSync('mkdir', ['-p', pasta])
  writeFileSync(join(pasta, `arquivos-${pacote}.json`), `${JSON.stringify(mapa, null, 2)}\n`)
}

const atualizaExports = (pacote: string, g: Glossario, mapa: Map<string, string>): [string, string][] => {
  const caminho = join(RAIZ, `${raizDe(pacote)}/package.json`)
  if (!existsSync(caminho)) return []
  const pkg = JSON.parse(readFileSync(caminho, 'utf8')) as { exports?: Record<string, string> }
  const trocas: [string, string][] = []
  if (!pkg.exports) return trocas
  const novos: Record<string, string> = {}
  for (const [chave, valor] of Object.entries(pkg.exports)) {
    let novaChave = chave
    if (chave !== '.' && !chave.includes('.css')) {
      const sub = chave.replace(/^\.\//, '')
      const traduzido = traduzSegmento(sub, g, true)
      if (traduzido !== sub) {
        novaChave = `./${traduzido}`
        trocas.push([sub, traduzido])
      }
    }
    const movido = mapa.get(`${raizDe(pacote)}/${valor.replace(/^\.\//, '')}`)
    novos[novaChave] = movido ? `./${movido.slice(`${raizDe(pacote)}/`.length)}` : valor
  }
  pkg.exports = novos
  writeFileSync(caminho, `${JSON.stringify(pkg, null, 2)}\n`)
  return trocas
}

if (import.meta.main) {
  const [comando, ...resto] = process.argv.slice(2)
  if (comando === 'inventario') {
    const dic = dicionario()
    const contagem = new Map<string, number>()
    const g = carregaGlossario()
    const projetos = montaProjetos().filter((p) => resto.some((x) => p.nome === raizDe(x)))
    for (const projeto of projetos) {
      const ign = new Map<string, string[]>()
      const brutos = coletaDeclaracoesTodas(projeto.arquivos)
      for (const nome of brutos)
        for (const t of separaTokens(nome)) {
          const k = t.toLowerCase()
          contagem.set(k, (contagem.get(k) ?? 0) + 1)
        }
      void ign
    }
    const nao = [...contagem.entries()].filter(([t]) => !traduzToken(t, g))
    const desconhecidos = nao
      .filter(([t]) => !dic.has(t) && !g.manter.includes(t))
      .sort((a, b) => b[1] - a[1])
    console.log(desconhecidos.map(([t, n]) => `${t}:${n}`).join(' '))
  } else if (comando === 'dobles') {
    renomeiaDobles(resto)
  } else if (comando === 'pacotes') {
    renomeiaPacotes(resto)
  } else if (comando === 'textos') {
    atualizaTextos(resto)
  } else if (comando === 'restos') {
    const arq = join(process.env.PROPOSTA_DIR ?? '/tmp', `proposta-${resto.join('-')}.json`)
    const dados = JSON.parse(readFileSync(arq, 'utf8')) as {
      aplicaveis: { antigo: string; novo: string; global: boolean }[]
    }
    const nomes = [
      ...new Set(dados.aplicaveis.filter((a) => a.global && a.antigo.length >= 5).map((a) => a.antigo)),
    ]
    const saida = git([
      'grep',
      '-n',
      '-w',
      '-I',
      '-E',
      nomes.join('|'),
      '--',
      ':!docs/adr',
      ':!bun.lock',
      ':!docs/renames',
    ])
    const porNome = new Map<string, string[]>()
    for (const linha of saida.split('\n')) {
      if (!linha) continue
      for (const n of nomes) {
        if (contemPalavra(linha, n)) {
          const l = porNome.get(n) ?? []
          l.push(linha.slice(0, 200))
          porNome.set(n, l)
        }
      }
    }
    for (const [n, l] of porNome) console.log(`${n} (${l.length})\n  ${l.slice(0, 3).join('\n  ')}`)
  } else if (comando === 'arquivos' || comando === 'arquivos-simulado') {
    aplicaMovimentos(resto[0] ?? '', carregaGlossario(), comando === 'arquivos-simulado')
  } else if (comando === 'propor' || comando === 'aplicar') {
    const chaveDe = (p: Proposta) => `${relative(RAIZ, p.simbolo.arquivo)}:${p.simbolo.posicao}`
    let { propostas, ignorados, topos } = calculaPropostas(resto, new Set(), new Set())
    resolveConflitos(propostas, topos)
    const repetir = new Set(
      propostas
        .filter((p) => p.motivoRecusa && /^(colide|outro simbolo|dois simbolos|membro)/.test(p.motivoRecusa))
        .map(chaveDe),
    )
    const qualificar = new Set(
      propostas
        .filter((p) => p.motivoRecusa && /^(dois simbolos do pacote|ja existe)/.test(p.motivoRecusa))
        .map(chaveDe),
    )
    if (repetir.size > 0 || qualificar.size > 0) {
      ;({ propostas, ignorados, topos } = calculaPropostas(resto, repetir, qualificar))
      resolveConflitos(propostas, topos)
    }
    const { aplicaveis, recusadas } = relatorio(propostas, ignorados)
    const saida = join(process.env.PROPOSTA_DIR ?? '/tmp', `proposta-${resto.join('-')}.json`)
    writeFileSync(
      saida,
      JSON.stringify(
        {
          aplicaveis: aplicaveis.map((p) => ({
            ...p.simbolo,
            arquivo: relative(RAIZ, p.simbolo.arquivo),
            locais: p.locais.length,
          })),
          recusadas: recusadas.map((p) => ({
            ...p.simbolo,
            arquivo: relative(RAIZ, p.simbolo.arquivo),
            motivo: p.motivoRecusa,
          })),
          ignorados: Object.fromEntries([...ignorados].map(([k, v]) => [k, [...new Set(v)]])),
        },
        null,
        1,
      ),
    )
    console.log(`proposta em ${saida}`)
    if (comando === 'aplicar') {
      const n = aplicaEdicoes(aplicaveis)
      console.log(`aplicado: ${aplicaveis.length} simbolos em ${n} arquivos`)
      const exportados: Record<string, string> = {}
      for (const p of aplicaveis) {
        if (p.simbolo.global)
          exportados[`${relative(RAIZ, p.simbolo.arquivo)}#${p.simbolo.antigo}`] = p.simbolo.novo
      }
      const porTipo: Record<string, number> = {}
      for (const p of aplicaveis) porTipo[p.simbolo.tipo] = (porTipo[p.simbolo.tipo] ?? 0) + 1
      const pasta = join(RAIZ, 'docs/renames')
      spawnSync('mkdir', ['-p', pasta])
      writeFileSync(
        join(pasta, `identifiers-${resto.join('-')}.json`),
        `${JSON.stringify({ total: aplicaveis.length, porTipo, simbolosDeModulo: exportados }, null, 2)}\n`,
      )
    }
  }
}

function coletaDeclaracoesTodas(arquivos: string[]): string[] {
  const nomes: string[] = []
  for (const arq of arquivos) {
    if (arq.endsWith('.d.ts')) continue
    const sf = ts.createSourceFile(arq, readFileSync(arq, 'utf8'), ts.ScriptTarget.ES2023, true)
    const visita = (no: ts.Node) => {
      if (
        (ts.isFunctionDeclaration(no) ||
          ts.isClassDeclaration(no) ||
          ts.isInterfaceDeclaration(no) ||
          ts.isTypeAliasDeclaration(no) ||
          ts.isEnumDeclaration(no) ||
          ts.isVariableDeclaration(no) ||
          ts.isParameter(no) ||
          ts.isMethodDeclaration(no) ||
          ts.isTypeParameterDeclaration(no) ||
          ts.isBindingElement(no)) &&
        no.name &&
        ts.isIdentifier(no.name)
      )
        nomes.push(no.name.text)
      ts.forEachChild(no, visita)
    }
    visita(sf)
  }
  return nomes
}
