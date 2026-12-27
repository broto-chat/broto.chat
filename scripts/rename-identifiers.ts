import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, extname, join, relative, sep } from 'node:path'
import ts from 'typescript'

const ROOT = join(import.meta.dir, '..')
const GLOSSARIO = join(import.meta.dir, 'glossario-pt-en.json')

const FILTER = process.env.SO_ARQUIVOS ? new RegExp(process.env.SO_ARQUIVOS) : undefined

const inFilter = (rel: string): boolean => FILTER === undefined || FILTER.test(rel)

const rootOf = (name: string): string =>
  name === 'scripts'
    ? 'scripts'
    : existsSync(join(ROOT, 'packages', name, 'tsconfig.json'))
      ? `packages/${name}`
      : `apps/${name}`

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

export const lookup = (table: Record<string, string>, key: string): string | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined

export const loadGlossary = (): Glossario => JSON.parse(readFileSync(GLOSSARIO, 'utf8')) as Glossario

const IGNORED = new Set(['node_modules', 'dist', '.git', '.expo', 'build', 'out', '.vite', 'coverage'])

const walkThrough = (dir: string, accept: (name: string) => boolean, acc: string[] = []): string[] => {
  for (const name of readdirSync(dir)) {
    if (IGNORED.has(name)) continue
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walkThrough(full, accept, acc)
    else if (accept(name)) acc.push(full)
  }
  return acc
}

const isCode = (name: string) => /\.(ts|tsx|mts)$/.test(name)

interface Project {
  nome: string
  dir: string
  opcoes: ts.CompilerOptions
  arquivos: string[]
}

const readOptions = (tsconfig: string): ts.CompilerOptions => {
  const read = ts.readConfigFile(tsconfig, ts.sys.readFile)
  const analisado = ts.parseJsonConfigFileContent(read.config, ts.sys, dirname(tsconfig))
  return { ...analisado.options, noEmit: true }
}

export const buildProjects = (): Project[] => {
  const projects: Project[] = []
  for (const group of ['packages', 'apps']) {
    for (const name of readdirSync(join(ROOT, group)).sort()) {
      const dir = join(ROOT, group, name)
      const tsconfig = join(dir, 'tsconfig.json')
      if (!existsSync(tsconfig)) continue
      projects.push({
        nome: `${group}/${name}`,
        dir,
        opcoes: readOptions(tsconfig),
        arquivos: walkThrough(dir, isCode),
      })
    }
  }
  const base = readOptions(join(ROOT, 'packages/types/tsconfig.json'))
  projects.push({
    nome: 'scripts',
    dir: ROOT,
    opcoes: { ...base, types: ['bun'] },
    arquivos: [
      ...walkThrough(join(ROOT, 'scripts'), isCode),
      ...readdirSync(ROOT)
        .filter((n) => isCode(n))
        .map((n) => join(ROOT, n)),
    ],
  })
  return projects
}

const dictionary = (): Set<string> => {
  const path = '/usr/share/dict/words'
  if (!existsSync(path)) return new Set()
  return new Set(
    readFileSync(path, 'utf8')
      .split('\n')
      .map((p) => p.toLowerCase()),
  )
}

const unitsRegex = (units: string[]) =>
  new RegExp(units.map((u) => `[${u[0]?.toUpperCase()}${u[0]?.toLowerCase()}]${u.slice(1)}`).join('|'), 'g')

export const splitTokens = (name: string, units: string[] = []): string[] => {
  const tokens: string[] = []
  const defaultValue = units.length > 0 ? unitsRegex(units) : undefined
  for (const part of name.split(/[_\-.]+/)) {
    if (!part) continue
    const pieces: { texto: string; unidade: boolean }[] = []
    if (defaultValue) {
      let last = 0
      for (const m of part.matchAll(defaultValue)) {
        if (m.index > last) pieces.push({ texto: part.slice(last, m.index), unidade: false })
        pieces.push({ texto: m[0], unidade: true })
        last = m.index + m[0].length
      }
      if (last < part.length) pieces.push({ texto: part.slice(last), unidade: false })
    } else pieces.push({ texto: part, unidade: false })
    for (const piece of pieces) {
      if (piece.unidade) {
        tokens.push(piece.texto)
        continue
      }
      const findings = piece.texto.match(/[A-Z]+(?![a-z])[0-9]*|[A-Z]?[a-z]+[0-9]*|[0-9]+|[A-Z]+[0-9]*/g)
      if (findings) tokens.push(...findings)
    }
  }
  return tokens
}

type Class = 'n' | 'v' | 'a' | 'p' | 'u'

interface Word {
  texto: string
  classe: Class
  traduzida: boolean
  singular?: string
}

const pluraliza = (en: string): string => {
  const parts = en.split(' ')
  const lastOne = parts.pop() ?? ''
  let plural = `${lastOne}s`
  if (/(s|x|ch|sh)$/.test(lastOne)) plural = `${lastOne}es`
  else if (/[^aeiou]y$/.test(lastOne)) plural = `${lastOne.slice(0, -1)}ies`
  return [...parts, plural].join(' ')
}

const readInput = (value: string): { texto: string; classe: Class } => {
  const m = value.match(/^([vap]):(.*)$/)
  if (m) return { classe: m[1] as Class, texto: m[2] ?? '' }
  return { classe: 'n', texto: value }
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

type Traducao = { texto: string; classe: Class; singular?: string }

export const translateToken = (token: string, g: Glossario): Traducao | undefined => {
  const digits = token.match(/^([A-Za-z]+)([0-9]+)$/)
  if (digits) {
    const base = translateSimpleToken(digits[1] as string, g)
    return base ? { ...base, texto: `${base.texto}${digits[2]}`, singular: undefined } : undefined
  }
  return translateSimpleToken(token, g)
}

const translateSimpleToken = (token: string, g: Glossario): Traducao | undefined => {
  const lowercase = token.toLowerCase()
  if (g.manter.includes(lowercase)) return undefined
  const direto = lookup(g.palavras, lowercase)
  const find = (): Traducao | undefined => {
    for (const [defaultValue, swap] of SINGULARES) {
      if (!defaultValue.test(lowercase)) continue
      const value = lookup(g.palavras, lowercase.replace(defaultValue, swap))
      if (value === undefined) continue
      const e = readInput(value)
      if (e.classe === 'n') return { classe: 'n', texto: pluraliza(e.texto), singular: e.texto }
      return e
    }
    return undefined
  }
  if (direto !== undefined) {
    const e = readInput(direto)
    if (e.classe !== 'n') return e
    const derivado = find()
    return derivado?.singular !== undefined && derivado.texto === e.texto
      ? { ...e, singular: derivado.singular }
      : e
  }
  return find()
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
const GENERIC_SUFFIXES = new Set([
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

const startsRun = (core: Word[], i: number) => {
  const p = core[i]
  if (p?.classe === 'n') return true
  return p?.classe === 'u' && core[i + 1]?.classe === 'a'
}

const sortSegment = (ps: Word[]): Word[] => {
  let end = ps.length
  while (
    end > 0 &&
    ps[end - 1]?.classe === 'u' &&
    GENERIC_SUFFIXES.has((ps[end - 1]?.texto ?? '').toLowerCase())
  )
    end--
  const core = ps.slice(0, end)
  const tail = ps.slice(end)
  const output: Word[] = []
  let i = 0
  while (i < core.length) {
    if (!startsRun(core, i)) {
      output.push(core[i] as Word)
      i++
      continue
    }
    const run: Word[] = []
    while (i < core.length && (core[i]?.classe === 'n' || core[i]?.classe === 'u')) {
      run.push(core[i] as Word)
      i++
    }
    const adjetivos: Word[] = []
    while (i < core.length && core[i]?.classe === 'a') {
      adjetivos.push(core[i] as Word)
      i++
    }
    const invertida = run.reverse().map((p, k, all) => {
      if (k === all.length - 1 || p.singular === undefined) return p
      return { ...p, texto: p.singular }
    })
    output.push(...adjetivos, ...invertida)
  }
  return [...output, ...tail]
}

const processPhrase = (all: Word[], verbAfter: boolean): Word[] => {
  const top: Word[] = []
  let cut = 0
  while (
    cut < all.length - 1 &&
    all[cut]?.classe === 'u' &&
    ['max', 'min'].includes((all[cut]?.texto ?? '').toLowerCase())
  ) {
    top.push(all[cut] as Word)
    cut++
  }
  let usefulEnd = all.length
  while (
    usefulEnd > cut + 1 &&
    all[usefulEnd - 1]?.classe === 'u' &&
    GENERIC_SUFFIXES.has((all[usefulEnd - 1]?.texto ?? '').toLowerCase())
  )
    usefulEnd--
  const suffix = all.slice(usefulEnd)
  const ps = all.slice(cut, usefulEnd)
  const first = ps[0]
  if (verbAfter && first?.traduzida && first.classe === 'p' && first.texto === 'of') {
    return [
      ...top,
      { ...first, texto: 'from', traduzida: false },
      ...processBasePhrase(ps.slice(1), verbAfter),
      ...suffix,
    ]
  }
  return [...top, ...processBasePhrase(ps, verbAfter), ...suffix]
}

const processBasePhrase = (ps: Word[], verbAfter: boolean): Word[] => {
  const descartavel = (p: Word) =>
    p.traduzida && p.classe === 'p' && (p.texto === 'of' || (p.texto === 'in' && !verbAfter))
  const segments: Word[][] = [[]]
  const separators: Word[] = []
  for (const p of ps) {
    if (descartavel(p)) {
      segments.push([])
      separators.push(p)
    } else segments[segments.length - 1]?.push(p)
  }
  if (segments.length === 1) return sortSegment(ps)
  const start = segments[0]?.length === 0 ? [separators[0] as Word] : []
  const last = segments.length - 1
  const end = segments[last]?.length === 0 ? [separators[separators.length - 1] as Word] : []
  const miolo = segments
    .filter((s) => s.length > 0)
    .map((s, k) =>
      sortSegment(s).map((p) =>
        k > 0 && p.classe === 'n' && p.singular !== undefined ? { ...p, texto: p.singular } : p,
      ),
    )
    .reverse()
    .flat()
  return [...start, ...miolo, ...end]
}

export const translateName = (
  name: string,
  g: Glossario,
  literal = false,
  file?: string,
  withoutPinned = false,
): string | undefined => {
  const fixed = withoutPinned
    ? undefined
    : ((file ? lookup(g.identificadores, `${file}#${name}`) : undefined) ?? lookup(g.identificadores, name))
  if (fixed !== undefined) return fixed === name ? undefined : fixed
  if (g.manter.includes(name)) return undefined
  const prefixado = name.match(/^(use|set)([A-Z].*)$/)
  if (prefixado) {
    const head = prefixado[2] as string
    const lowercase = (head[0] ?? '').toLowerCase() + head.slice(1)
    const data =
      (file ? lookup(g.identificadores, `${file}#${lowercase}`) : undefined) ??
      lookup(g.identificadores, lowercase)
    const rest = data === undefined ? translateName(head, g, literal, file, true) : capitaliza(data)
    return rest ? `${prefixado[1]}${rest}` : undefined
  }
  const prefix = name.match(/^[_$]+/)?.[0] ?? ''
  const body = name.slice(prefix.length)
  const constant = /^[A-Z][A-Z0-9_]+$/.test(body)
  const pascal = /^[A-Z]/.test(body) && !constant
  const tokens = splitTokens(body, g.unidades)
  const words: Word[] = tokens.map((t, i) => {
    if (i === 0 && t.toLowerCase() === 'para' && tokens.length > 1)
      return { texto: 'to', classe: 'v', traduzida: true }
    if (t === 'E' && i > 0 && i < tokens.length - 1) return { texto: 'and', classe: 'p', traduzida: true }
    const en = translateToken(t, g)
    if (!en) {
      const lowercase = t.toLowerCase()
      if (ARTIGOS_INGLESES.has(lowercase) && t === t.toLowerCase())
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
  if (!words.some((p) => p.traduzida)) return undefined
  tokens.forEach((t, i) => {
    const en = lookup(g.contextuais, t.toLowerCase())
    if (en !== undefined) words[i] = { texto: en, classe: 'n', traduzida: true }
  })
  let order: Word[] = words
  if (!literal) {
    if (words[0]?.classe === 'v') order = [words[0], ...processPhrase(words.slice(1), true)]
    else order = processPhrase(words, false)
  }
  const parts = order.flatMap((p) =>
    p.texto
      .split(' ')
      .filter(Boolean)
      .map((t) => ({ t, traduzida: p.traduzida })),
  )
  if (parts.length === 0) return undefined
  const built = parts.map(({ t, traduzida }, i) => {
    if (constant) return t.toUpperCase()
    const acronimo = !traduzida && t.length > 1 && t === t.toUpperCase() && /[A-Z]/.test(t)
    if (i === 0) {
      if (pascal) return capitaliza(t)
      return acronimo ? t.toLowerCase() : t[0]?.toLowerCase() + t.slice(1)
    }
    return capitaliza(t)
  })
  let result = prefix + (constant ? built.join('_') : built.join(''))
  const reservada = Object.hasOwn(RESERVADAS, result) ? RESERVADAS[result] : undefined
  if (reservada !== undefined) result = reservada
  return result === name || /^\d/.test(result.replace(/^[_$]+/, '')) ? undefined : result
}

type Type =
  'function' | 'class' | 'interface' | 'type' | 'enum' | 'variable' | 'parameter' | 'method' | 'typeParameter'

interface Simbolo {
  id: number
  arquivo: string
  posicao: number
  antigo: string
  novo: string
  tipo: Type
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

const NAME_PROPERTY = (node: ts.Node): boolean => {
  const parent = node.parent
  if (!parent) return false
  if (ts.isPropertyAccessExpression(parent) && parent.name === node) return true
  if (ts.isPropertyAssignment(parent) && parent.name === node) return true
  if (ts.isPropertySignature(parent) && parent.name === node) return true
  if (ts.isPropertyDeclaration(parent) && parent.name === node) return true
  if (ts.isEnumMember(parent) && parent.name === node) return true
  if (ts.isMethodSignature(parent) && parent.name === node) return true
  if (ts.isMethodDeclaration(parent) && parent.name === node) return true
  if (ts.isGetAccessor(parent) || ts.isSetAccessor(parent)) return parent.name === node
  if (ts.isBindingElement(parent) && parent.propertyName === node) return true
  if (ts.isJsxAttribute(parent) && parent.name === node) return true
  if (ts.isQualifiedName(parent) && parent.right === node) return true
  return false
}

const isEnvironment = (node: ts.Node): boolean => {
  for (let n: ts.Node | undefined = node; n; n = n.parent) {
    const mods = ts.canHaveModifiers(n) ? ts.getModifiers(n) : undefined
    if (mods?.some((m) => m.kind === ts.SyntaxKind.DeclareKeyword)) return true
  }
  return false
}

const qualifica = (fresh: string, rel: string, g: Glossario): string => {
  const base = (rel.split('/').pop() ?? '')
    .replace(/\.(test|fuzz|erro)?\.?(ts|tsx)$/, '')
    .replace(/\.[a-z]+$/, '')
  const translated = translateName(base, g) ?? base
  const tokens = splitTokens(translated, g.unidades)
  const word =
    tokens.length > 0 ? tokens.map((t) => capitaliza(t.toLowerCase())).join('') : capitaliza(translated)
  if (!word || fresh.toLowerCase().includes(word.toLowerCase())) return fresh
  const pascal = /^[A-Z]/.test(fresh)
  const constant = /^[A-Z][A-Z0-9_]+$/.test(fresh)
  if (constant) return `${tokens.map((t) => t.toUpperCase()).join('_')}_${fresh}`
  return pascal ? `${word}${fresh}` : `${word[0]?.toLowerCase()}${word.slice(1)}${capitaliza(fresh)}`
}

const collectDeclarations = (
  bundle: string,
  files: string[],
  g: Glossario,
  ignorados: Map<string, string[]>,
  literals: Set<string>,
  qualificados: Set<string>,
): Omit<Simbolo, 'id'>[] => {
  const output: Omit<Simbolo, 'id'>[] = []
  const ignore = (reason: string, name: string) => {
    const l = ignorados.get(reason) ?? []
    l.push(name)
    ignorados.set(reason, l)
  }
  for (const file of files) {
    if (!inFilter(relative(ROOT, file))) continue
    if (file.endsWith('.d.ts')) continue
    const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.ES2023, true)
    const add = (id: ts.Identifier, type: Type, global: boolean, parentClass?: string) => {
      const declaration = ts.findAncestor(
        id,
        (n) => ts.isVariableStatement(n) || (ts.isDeclarationStatement(n) && n.parent === sf),
      )
      const mods = declaration && ts.canHaveModifiers(declaration) ? ts.getModifiers(declaration) : undefined
      const exported =
        !!mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) &&
        !/\.(test|fuzz)\.tsx?$|\.test\.[a-z]+\.ts$/.test(file)
      const rel = relative(ROOT, file)
      const key = `${rel}:${id.getStart(sf)}`
      let fresh = translateName(id.text, g, literals.has(key), rel)
      if (fresh && qualificados.has(key)) fresh = qualifica(fresh, rel, g)
      if (!fresh || fresh === id.text) return
      output.push({
        arquivo: file,
        posicao: id.getStart(sf),
        antigo: id.text,
        novo: fresh,
        tipo: type,
        global,
        exportado: global && exported,
        pacote: bundle,
        classePai: parentClass,
      })
    }
    const visit = (node: ts.Node): void => {
      const top = node.parent && (ts.isSourceFile(node.parent) || ts.isModuleBlock(node.parent))
      const isAtTop = (n: ts.Node) => {
        const p = n.parent?.parent?.parent
        return p !== undefined && (ts.isSourceFile(p) || ts.isModuleBlock(p))
      }
      if (isEnvironment(node)) return
      if (ts.isFunctionDeclaration(node) && node.name) add(node.name, 'function', !!top)
      else if (ts.isClassDeclaration(node) && node.name) add(node.name, 'class', !!top)
      else if (ts.isInterfaceDeclaration(node)) add(node.name, 'interface', !!top)
      else if (ts.isTypeAliasDeclaration(node)) add(node.name, 'type', !!top)
      else if (ts.isEnumDeclaration(node)) add(node.name, 'enum', !!top)
      else if (ts.isTypeParameterDeclaration(node)) add(node.name, 'typeParameter', false)
      else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name))
        add(node.name, 'variable', isAtTop(node))
      else if (ts.isParameter(node) && ts.isIdentifier(node.name)) {
        if (node.name.text === 'this') {
          ts.forEachChild(node, visit)
          return
        }
        const mods = ts.getModifiers(node)
        if (mods && mods.length > 0) ignore('propriedade de parametro', node.name.text)
        else add(node.name, 'parameter', false)
      } else if (ts.isBindingElement(node) && ts.isIdentifier(node.name)) {
        const enabled = ts.isObjectBindingPattern(node.parent) && !node.propertyName
        if (enabled) {
          if (translateName(node.name.text, g)) ignore('propriedade ligada (desestruturacao)', node.name.text)
        } else add(node.name, 'variable', false)
      } else if (ts.isMethodDeclaration(node) && ts.isIdentifier(node.name)) {
        if (ts.isClassLike(node.parent)) add(node.name, 'method', true, node.parent.name?.text)
        else if (translateName(node.name.text, g)) ignore('metodo de objeto', node.name.text)
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  return output
}

const searchIn = (sf: ts.SourceFile, pos: number): ts.Node | undefined => {
  let finding: ts.Node | undefined
  const visit = (n: ts.Node) => {
    if (pos < n.getStart(sf) || pos >= n.getEnd()) return
    finding = n
    ts.forEachChild(n, visit)
  }
  visit(sf)
  return finding
}

const createService = (p: Project, cache: Map<string, string | undefined>) => {
  const read = (f: string) => {
    if (!cache.has(f)) cache.set(f, ts.sys.readFile(f))
    return cache.get(f)
  }
  const host: ts.LanguageServiceHost = {
    getScriptFileNames: () => p.arquivos,
    getScriptVersion: () => '1',
    getScriptSnapshot: (f) => {
      const t = read(f)
      return t === undefined ? undefined : ts.ScriptSnapshot.fromString(t)
    },
    getCurrentDirectory: () => p.dir,
    getCompilationSettings: () => p.opcoes,
    getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
    fileExists: ts.sys.fileExists,
    readFile: read,
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
    realpath: ts.sys.realpath,
  }
  return ts.createLanguageService(host, ts.createDocumentRegistry())
}

const inRepository = (f: string) => f.startsWith(ROOT) && !f.includes('/node_modules/')

interface Proposal {
  simbolo: Simbolo
  locais: Local[]
  motivoRecusa?: string
}

interface KeyLiteral {
  arquivo: string
  inicio: number
  tamanho: number
  objeto: ts.TypeNode
}

const collectKeyLiterals = (program: ts.Program, files: Set<string>): Map<string, KeyLiteral[]> => {
  const map = new Map<string, KeyLiteral[]>()
  const add = (sf: ts.SourceFile, target: ts.TypeNode, object: ts.TypeNode) => {
    const nodes = ts.isUnionTypeNode(target) ? target.types : [target]
    for (const n of nodes) {
      if (ts.isLiteralTypeNode(n) && ts.isStringLiteral(n.literal)) {
        const l = map.get(n.literal.text) ?? []
        l.push({
          arquivo: sf.fileName,
          inicio: n.literal.getStart(sf) + 1,
          tamanho: n.literal.text.length,
          objeto: object,
        })
        map.set(n.literal.text, l)
      }
    }
  }
  for (const sf of program.getSourceFiles()) {
    if (!files.has(sf.fileName)) continue
    const visit = (node: ts.Node): void => {
      if (ts.isIndexedAccessTypeNode(node)) add(sf, node.indexType, node.objectType)
      else if (
        ts.isTypeReferenceNode(node) &&
        ts.isIdentifier(node.typeName) &&
        ['Pick', 'Omit'].includes(node.typeName.text) &&
        node.typeArguments?.length === 2
      )
        add(sf, node.typeArguments[1] as ts.TypeNode, node.typeArguments[0] as ts.TypeNode)
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  return map
}

interface Hierarchy {
  bases: Map<ts.Node, Set<ts.Node>>
  derivadas: Map<ts.Node, Set<ts.Node>>
}

const declarationOf = (s: ts.Symbol | undefined): ts.Node | undefined =>
  s?.declarations?.find((d) => ts.isClassLike(d))

const buildHierarchy = (program: ts.Program, checker: ts.TypeChecker): Hierarchy => {
  const h: Hierarchy = { bases: new Map(), derivadas: new Map() }
  const enable = (map: Map<ts.Node, Set<ts.Node>>, from: ts.Node, target: ts.Node) =>
    map.set(from, new Set([...(map.get(from) ?? []), target]))
  for (const sf of program.getSourceFiles()) {
    if (
      program.isSourceFileDefaultLibrary(sf) ||
      program.isSourceFileFromExternalLibrary(sf) ||
      sf.fileName.includes('/node_modules/')
    )
      continue
    const visit = (node: ts.Node): void => {
      if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
        const inheritance = node.heritageClauses?.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword)
        const expr = inheritance?.types[0]?.expression
        let base = expr ? checker.getSymbolAtLocation(expr) : undefined
        if (base && base.flags & ts.SymbolFlags.Alias) base = checker.getAliasedSymbol(base)
        const decl = declarationOf(base)
        if (decl) {
          enable(h.bases, node, decl)
          enable(h.derivadas, decl, node)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  return h
}

const fecho = (start: ts.Node, map: Map<ts.Node, Set<ts.Node>>): Set<ts.Node> => {
  const seen = new Set<ts.Node>()
  const queue = [start]
  while (queue.length > 0) {
    const current = queue.pop() as ts.Node
    for (const n of map.get(current) ?? []) {
      if (!seen.has(n)) {
        seen.add(n)
        queue.push(n)
      }
    }
  }
  return seen
}

const membersOf = (c: ts.Node): Set<string> => {
  const names = new Set<string>()
  if (!ts.isClassLike(c)) return names
  for (const m of c.members)
    if (m.name && (ts.isIdentifier(m.name) || ts.isStringLiteral(m.name))) names.add(m.name.text)
  return names
}

const memberConflict = (h: Hierarchy, sf: ts.SourceFile, s: Simbolo): string | undefined => {
  const node = searchIn(sf, s.posicao)
  const parentInterface = node ? ts.findAncestor(node, ts.isInterfaceDeclaration) : undefined
  if (parentInterface) {
    const equal = parentInterface.members.some(
      (m) => m.name && ts.isIdentifier(m.name) && m.name.text === s.novo,
    )
    return equal ? `membro ${s.novo} ja existe em ${parentInterface.name.text}` : undefined
  }
  const kind = node
    ? ts.findAncestor(node, (n): n is ts.ClassLikeDeclaration => ts.isClassLike(n))
    : undefined
  if (!kind) return undefined
  const family = new Set<ts.Node>([kind, ...fecho(kind, h.bases), ...fecho(kind, h.derivadas)])
  for (const c of family) {
    if (membersOf(c).has(s.novo)) return `membro ${s.novo} ja existe na familia de ${s.classePai ?? '?'}`
  }
  s.familia = [
    ...new Set([
      ...(s.familia ?? []),
      ...[...family].map(
        (c) => `${(c as ts.ClassLikeDeclaration).name?.text ?? '?'}@${c.getSourceFile().fileName}`,
      ),
    ]),
  ]
  return undefined
}

const SIGNIFICADO =
  ts.SymbolFlags.Value | ts.SymbolFlags.Type | ts.SymbolFlags.Namespace | ts.SymbolFlags.Alias

const computeProposals = (
  packages: string[],
  literals: Set<string>,
  qualificados: Set<string>,
): { propostas: Proposal[]; ignorados: Map<string, string[]>; topos: Map<string, Set<string>> } => {
  const g = loadGlossary()
  const projects = buildProjects()
  const ignorados = new Map<string, string[]>()
  const symbols: Simbolo[] = []
  const tops = new Map<string, Set<string>>()
  for (const bundle of packages) {
    const proj = projects.find((p) => p.nome === rootOf(bundle))
    if (!proj) throw new Error(`pacote desconhecido: ${bundle}`)
    tops.set(bundle, topNames(proj.arquivos))
    for (const s of collectDeclarations(bundle, proj.arquivos, g, ignorados, literals, qualificados))
      symbols.push({ ...s, id: symbols.length })
  }
  const proposals: Proposal[] = symbols.map((s) => ({ simbolo: s, locais: [] }))
  const cache = new Map<string, string | undefined>()
  const wordsOf = new Map<string, Set<string>>()
  const fileWords = (f: string) => {
    let s = wordsOf.get(f)
    if (!s) {
      s = new Set(readFileSync(f, 'utf8').match(/[A-Za-z_$][\w$]*/g) ?? [])
      wordsOf.set(f, s)
    }
    return s
  }
  for (const proj of projects) {
    const vocabulary = new Set<string>()
    for (const f of proj.arquivos) for (const w of fileWords(f)) vocabulary.add(w)
    const conjunto = new Set(proj.arquivos)
    const candidates = proposals.filter((p) => {
      if (p.motivoRecusa) return false
      const owner = p.simbolo.pacote
      if (!p.simbolo.global) return proj.nome === rootOf(owner)
      return conjunto.has(p.simbolo.arquivo) || vocabulary.has(p.simbolo.antigo)
    })
    if (candidates.length === 0) continue
    const service = createService(proj, cache)
    const program = service.getProgram()
    if (!program) continue
    const checker = program.getTypeChecker()
    const keys = collectKeyLiterals(program, conjunto)
    const hierarchy = buildHierarchy(program, checker)
    const bySymbol = new Map<ts.Symbol, Proposal>()
    for (const prop of candidates) {
      const sfDecl = program.getSourceFile(prop.simbolo.arquivo)
      const inDecl = sfDecl ? searchIn(sfDecl, prop.simbolo.posicao) : undefined
      const yes = inDecl ? checker.getSymbolAtLocation(inDecl) : undefined
      if (yes) bySymbol.set(checker.getExportSymbolOfSymbol(yes), prop)
    }
    for (const prop of candidates) {
      const s = prop.simbolo
      const sf = program.getSourceFile(s.arquivo)
      if (!sf) continue
      if (s.tipo === 'method') {
        const conflict = memberConflict(hierarchy, sf, s)
        if (conflict) {
          prop.motivoRecusa = conflict
          continue
        }
      }
      const local = service.findRenameLocations(s.arquivo, s.posicao, false, false, {
        providePrefixAndSuffixTextForRename: true,
      })
      if (!local) continue
      for (const l of local) {
        if (!inRepository(l.fileName)) {
          prop.motivoRecusa = `local fora do repositorio: ${l.fileName}`
          break
        }
        const target = program.getSourceFile(l.fileName)
        if (!target) continue
        const node = searchIn(target, l.textSpan.start)
        if (node && NAME_PROPERTY(node) && s.tipo !== 'method' && !l.prefixText) {
          prop.motivoRecusa = `toca propriedade: ${relative(ROOT, l.fileName)}`
          break
        }
        if (node) {
          const visible = checker.getSymbolsInScope(node, SIGNIFICADO)
          const colide = visible.find((v) => {
            if (v.escapedName !== s.novo) return false
            const decls = v.declarations ?? []
            if (decls.length === 0) return false
            const delib = decls.every((d) => program.isSourceFileDefaultLibrary(d.getSourceFile()))
            if (delib) return fileWords(l.fileName).has(s.novo)
            return true
          })
          if (colide && !NAME_PROPERTY(node)) {
            prop.motivoRecusa = `colide com ${s.novo} em ${relative(ROOT, l.fileName)}`
            break
          }
          const irma = visible.find((v) => {
            const other = bySymbol.get(checker.getExportSymbolOfSymbol(v))
            return (
              other !== undefined &&
              other !== prop &&
              other.simbolo.novo === s.novo &&
              !(other.simbolo.antigo === s.antigo && other.simbolo.arquivo === s.arquivo)
            )
          })
          if (irma && !NAME_PROPERTY(node)) {
            prop.motivoRecusa = `outro simbolo tambem vira ${s.novo} em ${relative(ROOT, l.fileName)}`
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
        for (const lit of keys.get(s.antigo) ?? []) {
          const objectType = checker.getTypeFromTypeNode(lit.objeto)
          const propriedade = objectType.getProperty(s.antigo)
          const declaration = searchIn(sf, s.posicao)?.parent
          if (
            !propriedade ||
            !declaration ||
            !propriedade.declarations?.includes(declaration as ts.Declaration)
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
    service.dispose()
  }
  return { propostas: proposals, ignorados, topos: tops }
}

const topNames = (files: string[]): Set<string> => {
  const names = new Set<string>()
  for (const file of files) {
    if (file.endsWith('.d.ts') || /\.(test|fuzz)\.tsx?$|\.test\.[a-z]+\.ts$/.test(file)) continue
    const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.ES2023, true)
    for (const node of sf.statements) {
      const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined
      if (!mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue
      if (
        (ts.isFunctionDeclaration(node) ||
          ts.isClassDeclaration(node) ||
          ts.isInterfaceDeclaration(node) ||
          ts.isTypeAliasDeclaration(node) ||
          ts.isEnumDeclaration(node)) &&
        node.name
      )
        names.add(node.name.text)
      else if (ts.isVariableStatement(node))
        for (const d of node.declarationList.declarations) if (ts.isIdentifier(d.name)) names.add(d.name.text)
    }
  }
  return names
}

const resolveConflicts = (proposals: Proposal[], tops: Map<string, Set<string>>) => {
  const methods = new Map<string, Proposal[]>()
  for (const p of proposals) {
    if (p.motivoRecusa || p.simbolo.tipo !== 'method') continue
    const l = methods.get(p.simbolo.novo) ?? []
    l.push(p)
    methods.set(p.simbolo.novo, l)
  }
  for (const [fresh, ps] of methods) {
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i] as Proposal
        const b = ps[j] as Proposal
        if (a.simbolo.antigo === b.simbolo.antigo && a.simbolo.classePai === b.simbolo.classePai) continue
        const fa = new Set(a.simbolo.familia ?? [])
        if ((b.simbolo.familia ?? []).some((c) => fa.has(c))) {
          a.motivoRecusa ??= `membro ${fresh} igual na familia de ${a.simbolo.classePai ?? '?'}`
          b.motivoRecusa ??= `membro ${fresh} igual na familia de ${b.simbolo.classePai ?? '?'}`
        }
      }
    }
  }
  const packageByName = new Map<string, Proposal[]>()
  for (const p of proposals) {
    if (p.motivoRecusa || !p.simbolo.exportado || p.simbolo.tipo === 'method') continue
    const k = `${p.simbolo.pacote}\0${p.simbolo.novo}`
    const l = packageByName.get(k) ?? []
    l.push(p)
    packageByName.set(k, l)
    if (tops.get(p.simbolo.pacote)?.has(p.simbolo.novo))
      p.motivoRecusa = `ja existe ${p.simbolo.novo} no pacote`
  }
  for (const ps of packageByName.values())
    if (new Set(ps.map((p) => `${p.simbolo.arquivo}\0${p.simbolo.antigo}`)).size > 1)
      for (const p of ps) p.motivoRecusa ??= `dois simbolos do pacote viram ${p.simbolo.novo}`
  const bySpan = new Map<string, Proposal[]>()
  for (const p of proposals) {
    if (p.motivoRecusa) continue
    for (const l of p.locais) {
      const k = `${l.arquivo}:${l.inicio}`
      const l2 = bySpan.get(k) ?? []
      l2.push(p)
      bySpan.set(k, l2)
    }
  }
  for (const [k, ps] of bySpan) {
    const single = [...new Set(ps)]
    const first = single[0]
    const same = single.every(
      (p) =>
        p.simbolo.antigo === first?.simbolo.antigo &&
        p.simbolo.novo === first?.simbolo.novo &&
        p.simbolo.arquivo === first?.simbolo.arquivo,
    )
    if (single.length > 1 && !same)
      for (const p of single) p.motivoRecusa = `edicao sobreposta em ${relative(ROOT, k)}`
  }
}

const report = (proposals: Proposal[], ignorados: Map<string, string[]>) => {
  const seen = new Set<string>()
  const aplicaveis = proposals.filter((p) => {
    if (p.motivoRecusa) return false
    const positions = p.locais
      .map((l) => l.inicio)
      .sort((a, b) => a - b)
      .join(',')
    const key = `${p.simbolo.arquivo}\0${p.simbolo.antigo}\0${p.simbolo.novo}\0${positions}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const declined = proposals.filter((p) => p.motivoRecusa)
  const byType = new Map<string, number>()
  for (const p of aplicaveis) byType.set(p.simbolo.tipo, (byType.get(p.simbolo.tipo) ?? 0) + 1)
  console.log(
    `propostas: ${proposals.length}; aplicaveis: ${aplicaveis.length}; recusadas: ${declined.length}`,
  )
  console.log([...byType.entries()].map(([t, n]) => `${t}:${n}`).join(' '))
  for (const [reason, names] of ignorados)
    console.log(`ignorados (${reason}): ${new Set(names).size} nomes distintos`)
  return { aplicaveis, recusadas: declined }
}

const applyEdits = (proposals: Proposal[]) => {
  const byFile = new Map<string, { inicio: number; tamanho: number; texto: string }[]>()
  for (const p of proposals) {
    for (const l of p.locais) {
      const list = byFile.get(l.arquivo) ?? []
      list.push({ inicio: l.inicio, tamanho: l.tamanho, texto: `${l.prefixo}${p.simbolo.novo}${l.sufixo}` })
      byFile.set(l.arquivo, list)
    }
  }
  for (const [file, edits] of byFile) {
    let text = readFileSync(file, 'utf8')
    for (const e of edits.sort((a, b) => b.inicio - a.inicio)) {
      text = text.slice(0, e.inicio) + e.texto + text.slice(e.inicio + e.tamanho)
    }
    writeFileSync(file, text)
  }
  return byFile.size
}

const isCompound = (n: string) =>
  /[a-z0-9][A-Z]/.test(n) || /^[A-Z][a-z0-9]+[A-Z]/.test(n) || /^[A-Z0-9]+_[A-Z0-9_]+$/.test(n)

const replaceOutsideIdentifiers = (
  file: string,
  text: string,
  regex: RegExp,
  map: Map<string, string>,
): string => {
  const sf = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.ES2023,
    true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  )
  const protegidos = new Set<number>()
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) protegidos.add(node.getStart(sf))
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return text.replace(regex, (m, _group: string, offset: number) =>
    protegidos.has(offset) ? m : (map.get(m) ?? m),
  )
}

const collectPropriedades = (rastreados: string[]): Set<string> => {
  const names = new Set<string>()
  for (const rel of rastreados) {
    const base = rel.split('/').pop() ?? ''
    names.add(base.split('.')[0] ?? '')
    for (const part of rel.split('/')) names.add(part)
  }
  for (const rel of rastreados) {
    if (!/\.(ts|tsx|mts|js|mjs)$/.test(rel)) continue
    const abs = join(ROOT, rel)
    const sf = ts.createSourceFile(abs, readFileSync(abs, 'utf8'), ts.ScriptTarget.ES2023, true)
    const visit = (node: ts.Node) => {
      if (ts.isIdentifier(node)) names.add(node.text)
      if (
        ts.isPropertyAssignment(node) ||
        ts.isPropertySignature(node) ||
        ts.isPropertyDeclaration(node) ||
        ts.isShorthandPropertyAssignment(node)
      ) {
        if (ts.isIdentifier(node.name)) names.add(node.name.text)
      } else if (ts.isPropertyAccessExpression(node)) names.add(node.name.text)
      else if (ts.isBindingElement(node) && node.propertyName && ts.isIdentifier(node.propertyName))
        names.add(node.propertyName.text)
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  return names
}

const updateTexts = (packages: string[]) => {
  const map = new Map<string, Set<string>>()
  {
    const file = join(process.env.PROPOSTA_DIR ?? '/tmp', `proposta-${packages.join('-')}.json`)
    const data = JSON.parse(readFileSync(file, 'utf8')) as {
      aplicaveis: { antigo: string; novo: string; global: boolean; tipo: string }[]
    }
    for (const a of data.aplicaveis) {
      if (!a.global || a.tipo === 'method' || !isCompound(a.antigo)) continue
      const l = map.get(a.antigo) ?? new Set<string>()
      l.add(a.novo)
      map.set(a.antigo, l)
    }
  }
  const rastreados = git(['ls-files']).split('\n').filter(Boolean)
  const propriedades = collectPropriedades(rastreados)
  const single = new Map<string, string>()
  for (const [old, fresh] of map) {
    if (fresh.size !== 1 || propriedades.has(old)) continue
    single.set(old, [...fresh][0] as string)
  }
  for (const [old, fresh] of Object.entries(loadGlossary().textosExtras)) single.set(old, fresh)
  const regex = new RegExp(
    `(?<![A-Za-z0-9_$])(${[...single.keys()].sort((a, b) => b.length - a.length).join('|')})(?![A-Za-z0-9_$])`,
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
    const abs = join(ROOT, rel)
    if (!existsSync(abs)) continue
    const text = readFileSync(abs, 'utf8')
    const fresh = /\.(ts|tsx|mts|js|mjs)$/.test(rel)
      ? replaceOutsideIdentifiers(abs, text, regex, single)
      : text.replace(regex, (m) => single.get(m) ?? m)
    if (fresh !== text) {
      writeFileSync(abs, fresh)
      n++
    }
  }
  console.log(`textos atualizados em ${n} arquivos (${single.size} nomes)`)
}

const nameCharacter = (c: string | undefined) => c !== undefined && /[A-Za-z0-9_-]/.test(c)

const swapSnippet = (text: string, from: string, target: string): string => {
  let output = ''
  let i = 0
  for (;;) {
    const k = text.indexOf(from, i)
    if (k < 0) break
    const end = k + from.length
    if (nameCharacter(text[end])) {
      output += text.slice(i, end)
      i = end
      continue
    }
    output += text.slice(i, k) + target
    i = end
  }
  return output + text.slice(i)
}

const containsWord = (text: string, word: string): boolean => {
  let i = 0
  for (;;) {
    const k = text.indexOf(word, i)
    if (k < 0) return false
    const end = k + word.length
    if (!/[A-Za-z0-9_$]/.test(text[k - 1] ?? '') && !/[A-Za-z0-9_$]/.test(text[end] ?? '')) return true
    i = end
  }
}

const PACKAGE_NAMES: Record<string, string> = { tipos: 'types', motor: 'engine', mascote: 'mascot' }

const renamePackages = (packages: string[]) => {
  const rastreados = git(['ls-files'])
    .split('\n')
    .filter((f) => f && !f.startsWith('docs/adr/') && !f.startsWith('docs/renames/') && f !== 'bun.lock')
    .filter((f) => TEXT_FILES.test(f) || f === 'Dockerfile')
  for (const old of packages) {
    const fresh = PACKAGE_NAMES[old]
    if (!fresh) throw new Error(`sem nome novo para o pacote ${old}`)
    git(['mv', `packages/${old}`, `packages/${fresh}`])
  }
  let n = 0
  for (const rel of rastreados) {
    const path = rel.replace(/^packages\/([a-z]+)\//, (m, p: string) =>
      PACKAGE_NAMES[p] && packages.includes(p) ? `packages/${PACKAGE_NAMES[p]}/` : m,
    )
    const abs = join(ROOT, path)
    if (!existsSync(abs)) continue
    const text = readFileSync(abs, 'utf8')
    let fresh = text
    for (const old of packages) {
      const after = PACKAGE_NAMES[old] as string
      fresh = swapSnippet(fresh, `@broto/${old}`, `@broto/${after}`)
      fresh = swapSnippet(fresh, `packages/${old}`, `packages/${after}`)
    }
    if (fresh !== text) {
      writeFileSync(abs, fresh)
      n++
    }
  }
  console.log(`pacotes renomeados: ${packages.join(', ')}; ${n} arquivos atualizados`)
}

const renameDobles = (packages: string[]) => {
  const file = join(process.env.PROPOSTA_DIR ?? '/tmp', `proposta-${packages.join('-')}.json`)
  const data = JSON.parse(readFileSync(file, 'utf8')) as {
    aplicaveis: { antigo: string; novo: string; tipo: string; classePai?: string }[]
  }
  const byClass = new Map<string, Map<string, string>>()
  for (const a of data.aplicaveis) {
    if (a.tipo !== 'method' || !a.classePai) continue
    const m = byClass.get(a.classePai) ?? new Map<string, string>()
    m.set(a.antigo, a.novo)
    byClass.set(a.classePai, m)
  }
  const files = git(['ls-files'])
    .split('\n')
    .filter((f) => /\.test\.tsx?$/.test(f) || /\/(teste|test)\//.test(f))
    .filter((f) => /\.tsx?$/.test(f))
  let total = 0
  for (const rel of files) {
    const abs = join(ROOT, rel)
    if (!existsSync(abs)) continue
    const text = readFileSync(abs, 'utf8')
    const sf = ts.createSourceFile(abs, text, ts.ScriptTarget.ES2023, true)
    const edits: { inicio: number; fim: number; texto: string }[] = []
    const visit = (node: ts.Node): void => {
      if (
        ts.isAsExpression(node) &&
        ts.isTypeReferenceNode(node.type) &&
        ts.isIdentifier(node.type.typeName)
      ) {
        const map = byClass.get(node.type.typeName.text)
        let target: ts.Expression = node.expression
        while (ts.isAsExpression(target) || ts.isParenthesizedExpression(target)) target = target.expression
        if (map && ts.isObjectLiteralExpression(target)) {
          for (const p of target.properties) {
            if (
              (ts.isPropertyAssignment(p) || ts.isMethodDeclaration(p)) &&
              ts.isIdentifier(p.name) &&
              map.has(p.name.text)
            )
              edits.push({
                inicio: p.name.getStart(sf),
                fim: p.name.getEnd(),
                texto: map.get(p.name.text) as string,
              })
          }
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
    if (edits.length === 0) continue
    let fresh = text
    for (const e of edits.sort((a, b) => b.inicio - a.inicio))
      fresh = fresh.slice(0, e.inicio) + e.texto + fresh.slice(e.fim)
    writeFileSync(abs, fresh)
    total += edits.length
  }
  console.log(`chaves de dobles de teste renomeadas: ${total}`)
}

const kebabToCamel = (s: string) => s.replace(/-([a-zA-Z0-9])/g, (_, c: string) => c.toUpperCase())
const camelToKebab = (s: string, g: Glossario) =>
  splitTokens(s, g.unidades)
    .map((t) => t.toLowerCase())
    .join('-')

const translatePart = (part: string, g: Glossario): string => {
  const fixed = lookup(g.arquivos, part)
  if (fixed !== undefined) return fixed
  if (part.includes('-')) {
    const camel = kebabToCamel(part)
    const fresh = translateName(camel, g)
    return fresh ? camelToKebab(fresh, g) : part
  }
  return translateName(part, g) ?? part
}

export const translateSegment = (name: string, g: Glossario, isDir: boolean): string => {
  if (g.pastasFixas.includes(name)) return name
  const fixed = lookup(g.arquivos, name)
  if (fixed !== undefined) return fixed
  if (isDir) return translatePart(name, g)
  const parts = name.split('.')
  if (parts.length === 1) return name
  const ext = parts.pop() ?? ''
  return [...parts.map((p) => translatePart(p, g)), ext].join('.')
}

const git = (args: string[]) => {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 })
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`)
  return r.stdout
}

const RESOLVED_EXTENSIONS = ['', '.ts', '.tsx', '.mts', '.js', '.mjs', '.json', '.css']

const resolveEspecificador = (
  dirOf: string,
  especificador: string,
  existing: (p: string) => boolean,
): string | undefined => {
  const base = join(dirOf, especificador)
  for (const ext of RESOLVED_EXTENSIONS) {
    const c = base + ext
    if (existing(c) && !c.endsWith(sep)) return c
  }
  for (const idx of ['index.ts', 'index.tsx', 'index.js']) {
    const c = join(base, idx)
    if (existing(c)) return c
  }
  return undefined
}

const textPaths = (rel: string) => rel.split(sep).join('/')

const planMovements = (bundle: string, g: Glossario) => {
  const packageRoot = rootOf(bundle)
  const files = git(['ls-files', packageRoot]).split('\n').filter(Boolean)
  const fileMap = new Map<string, string>()
  const dirsMap = new Map<string, string>()
  for (const rel of files) {
    const parts = rel.split('/')
    const depth = bundle === 'scripts' ? 1 : 2
    const base = parts.slice(0, depth)
    const rest = parts.slice(depth)
    if (rest.length === 0) continue
    if (!inFilter(rel)) continue
    const novas: string[] = []
    rest.forEach((p, i) => {
      const isDir = i < rest.length - 1
      if (!isDir && ['package.json', 'tsconfig.json'].includes(p)) {
        novas.push(p)
        return
      }
      novas.push(translateSegment(p, g, isDir))
    })
    const novo = [...base, ...novas].join('/')
    if (novo !== rel) fileMap.set(rel, novo)
    for (let k = 1; k < rest.length; k++) {
      const oldDir = [...base, ...rest.slice(0, k)].join('/')
      const newDir = [...base, ...novas.slice(0, k)].join('/')
      if (oldDir !== newDir) dirsMap.set(oldDir, newDir)
    }
  }
  const destinations = new Map<string, string>()
  const conflicts: string[] = []
  for (const [a, b] of fileMap) {
    const other = destinations.get(b)
    if (other) conflicts.push(`${a} e ${other} -> ${b}`)
    destinations.set(b, a)
  }
  const existing = new Set(files)
  for (const [a, b] of fileMap)
    if (existing.has(b) && !fileMap.has(b)) conflicts.push(`${a} -> ${b} (ja existe)`)
  return { mapaArquivos: fileMap, mapaDirs: dirsMap, conflitos: conflicts }
}

const TEXT_FILES = /\.(ts|tsx|mts|js|mjs|json|md|css|html|yml|yaml|sh|toml|swift|txt)$/

const applyMovements = (bundle: string, g: Glossario, simulado: boolean) => {
  const { mapaArquivos, mapaDirs, conflitos } = planMovements(bundle, g)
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
    .filter((f) => f && !f.startsWith('docs/adr/') && TEXT_FILES.test(f) && f !== 'bun.lock')
  const existBefore = new Set(git(['ls-files']).split('\n').filter(Boolean))
  const newPath = (rel: string) => mapaArquivos.get(rel) ?? rel
  const reescritos = new Map<string, string>()
  for (const rel of rastreados) {
    if (!/\.(ts|tsx|mts|js|mjs)$/.test(rel)) continue
    const abs = join(ROOT, rel)
    const text = readFileSync(abs, 'utf8')
    const sf = ts.createSourceFile(abs, text, ts.ScriptTarget.ES2023, true)
    const edits: { inicio: number; fim: number; texto: string }[] = []
    const visit = (node: ts.Node) => {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        const v = node.text
        if (v.startsWith('./') || v.startsWith('../')) {
          const target = resolveEspecificador(dirname(rel), v, (p) => existBefore.has(textPaths(p)))
          if (target) {
            const relTarget = textPaths(target)
            const newTarget = newPath(relTarget)
            const newImporter = newPath(rel)
            let destination = relative(dirname(newImporter), newTarget)
            const extEspec = extname(v)
            const targetHasExt =
              RESOLVED_EXTENSIONS.includes(extEspec) && extEspec !== '' && relTarget.endsWith(extEspec)
            const viaIndex = !targetHasExt && /\/index\.(ts|tsx|js)$/.test(relTarget) && !v.endsWith('index')
            if (!targetHasExt) destination = destination.replace(/\.(ts|tsx|mts|js|mjs)$/, '')
            if (viaIndex) destination = destination.replace(/\/index$/, '').replace(/^index$/, '.')
            if (!destination.startsWith('.')) destination = `./${destination}`
            const finalBar = v.endsWith('/') ? '/' : ''
            const final = destination + finalBar
            if (final !== v)
              edits.push({ inicio: node.getStart(sf) + 1, fim: node.getEnd() - 1, texto: final })
          }
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
    if (edits.length > 0) {
      let fresh = text
      for (const e of edits.sort((a, b) => b.inicio - a.inicio))
        fresh = fresh.slice(0, e.inicio) + e.texto + fresh.slice(e.fim)
      reescritos.set(rel, fresh)
    }
  }
  for (const [rel, text] of reescritos) writeFileSync(join(ROOT, rel), text)
  console.log(`especificadores reescritos em ${reescritos.size} arquivos`)
  const sortedDirs = [...mapaDirs.keys()]
  for (const [a, b] of mapaArquivos) {
    spawnSync('mkdir', ['-p', dirname(join(ROOT, b))])
    git(['mv', a, b])
  }
  void sortedDirs
  const substituicoes: [string, string][] = [
    ...[...mapaArquivos].map(([a, b]) => [a, b] as [string, string]),
    ...[...mapaDirs].map(([a, b]) => [a, b] as [string, string]),
  ].sort((x, y) => y[0].length - x[0].length)
  const alterados: string[] = []
  const current = git(['ls-files'])
    .split('\n')
    .filter((f) => f && !f.startsWith('docs/adr/') && TEXT_FILES.test(f) && f !== 'bun.lock')
  for (const rel of current) {
    const abs = join(ROOT, rel)
    if (!existsSync(abs)) continue
    const text = readFileSync(abs, 'utf8')
    let fresh = text
    for (const [a, b] of substituicoes) fresh = swapSnippet(fresh, a, b)
    if (fresh !== text) {
      writeFileSync(abs, fresh)
      alterados.push(rel)
    }
  }
  console.log(`caminhos citados atualizados em ${alterados.length} arquivos`)
  const subcaminhos = updateExports(bundle, g, mapaArquivos)
  let n = 0
  for (const rel of current) {
    const abs = join(ROOT, rel)
    if (!existsSync(abs)) continue
    const text = readFileSync(abs, 'utf8')
    let fresh = text
    for (const [a, b] of subcaminhos)
      fresh = swapSnippet(fresh, `@broto/${bundle}/${a}`, `@broto/${bundle}/${b}`)
    if (fresh !== text) {
      writeFileSync(abs, fresh)
      n++
    }
  }
  console.log(`subcaminhos de pacote atualizados em ${n} arquivos`)
  const map = { arquivos: Object.fromEntries(mapaArquivos), pastas: Object.fromEntries(mapaDirs) }
  const folder = join(ROOT, 'docs/renames')
  spawnSync('mkdir', ['-p', folder])
  writeFileSync(join(folder, `arquivos-${bundle}.json`), `${JSON.stringify(map, null, 2)}\n`)
}

const updateExports = (bundle: string, g: Glossario, map: Map<string, string>): [string, string][] => {
  const path = join(ROOT, `${rootOf(bundle)}/package.json`)
  if (!existsSync(path)) return []
  const pkg = JSON.parse(readFileSync(path, 'utf8')) as { exports?: Record<string, string> }
  const swap: [string, string][] = []
  if (!pkg.exports) return swap
  const fresh: Record<string, string> = {}
  for (const [key, value] of Object.entries(pkg.exports)) {
    let newKey = key
    if (key !== '.' && !key.includes('.css')) {
      const sub = key.replace(/^\.\//, '')
      const translated = translateSegment(sub, g, true)
      if (translated !== sub) {
        newKey = `./${translated}`
        swap.push([sub, translated])
      }
    }
    const moved = map.get(`${rootOf(bundle)}/${value.replace(/^\.\//, '')}`)
    fresh[newKey] = moved ? `./${moved.slice(`${rootOf(bundle)}/`.length)}` : value
  }
  pkg.exports = fresh
  writeFileSync(path, `${JSON.stringify(pkg, null, 2)}\n`)
  return swap
}

if (import.meta.main) {
  const [command, ...rest] = process.argv.slice(2)
  if (command === 'inventario') {
    const dic = dictionary()
    const count = new Map<string, number>()
    const g = loadGlossary()
    const projects = buildProjects().filter((p) => rest.some((x) => p.nome === rootOf(x)))
    for (const project of projects) {
      const ign = new Map<string, string[]>()
      const raw = collectAllDeclarations(project.arquivos)
      for (const name of raw)
        for (const t of splitTokens(name)) {
          const k = t.toLowerCase()
          count.set(k, (count.get(k) ?? 0) + 1)
        }
      void ign
    }
    const not = [...count.entries()].filter(([t]) => !translateToken(t, g))
    const desconhecidos = not
      .filter(([t]) => !dic.has(t) && !g.manter.includes(t))
      .sort((a, b) => b[1] - a[1])
    console.log(desconhecidos.map(([t, n]) => `${t}:${n}`).join(' '))
  } else if (command === 'dobles') {
    renameDobles(rest)
  } else if (command === 'pacotes') {
    renamePackages(rest)
  } else if (command === 'textos') {
    updateTexts(rest)
  } else if (command === 'restos') {
    const file = join(process.env.PROPOSTA_DIR ?? '/tmp', `proposta-${rest.join('-')}.json`)
    const data = JSON.parse(readFileSync(file, 'utf8')) as {
      aplicaveis: { antigo: string; novo: string; global: boolean }[]
    }
    const names = [
      ...new Set(data.aplicaveis.filter((a) => a.global && a.antigo.length >= 5).map((a) => a.antigo)),
    ]
    const output = git([
      'grep',
      '-n',
      '-w',
      '-I',
      '-E',
      names.join('|'),
      '--',
      ':!docs/adr',
      ':!bun.lock',
      ':!docs/renames',
    ])
    const byName = new Map<string, string[]>()
    for (const line of output.split('\n')) {
      if (!line) continue
      for (const n of names) {
        if (containsWord(line, n)) {
          const l = byName.get(n) ?? []
          l.push(line.slice(0, 200))
          byName.set(n, l)
        }
      }
    }
    for (const [n, l] of byName) console.log(`${n} (${l.length})\n  ${l.slice(0, 3).join('\n  ')}`)
  } else if (command === 'arquivos' || command === 'arquivos-simulado') {
    applyMovements(rest[0] ?? '', loadGlossary(), command === 'arquivos-simulado')
  } else if (command === 'propor' || command === 'aplicar') {
    const keyOf = (p: Proposal) => `${relative(ROOT, p.simbolo.arquivo)}:${p.simbolo.posicao}`
    let { propostas, ignorados, topos } = computeProposals(rest, new Set(), new Set())
    resolveConflicts(propostas, topos)
    const repeat = new Set(
      propostas
        .filter((p) => p.motivoRecusa && /^(colide|outro simbolo|dois simbolos|membro)/.test(p.motivoRecusa))
        .map(keyOf),
    )
    const qualificar = new Set(
      propostas
        .filter((p) => p.motivoRecusa && /^(dois simbolos do pacote|ja existe)/.test(p.motivoRecusa))
        .map(keyOf),
    )
    if (repeat.size > 0 || qualificar.size > 0) {
      ;({ propostas, ignorados, topos } = computeProposals(rest, repeat, qualificar))
      resolveConflicts(propostas, topos)
    }
    const { aplicaveis, recusadas } = report(propostas, ignorados)
    const output = join(process.env.PROPOSTA_DIR ?? '/tmp', `proposta-${rest.join('-')}.json`)
    writeFileSync(
      output,
      JSON.stringify(
        {
          aplicaveis: aplicaveis.map((p) => ({
            ...p.simbolo,
            arquivo: relative(ROOT, p.simbolo.arquivo),
            locais: p.locais.length,
          })),
          recusadas: recusadas.map((p) => ({
            ...p.simbolo,
            arquivo: relative(ROOT, p.simbolo.arquivo),
            motivo: p.motivoRecusa,
          })),
          ignorados: Object.fromEntries([...ignorados].map(([k, v]) => [k, [...new Set(v)]])),
        },
        null,
        1,
      ),
    )
    console.log(`proposta em ${output}`)
    if (command === 'aplicar') {
      const n = applyEdits(aplicaveis)
      console.log(`aplicado: ${aplicaveis.length} simbolos em ${n} arquivos`)
      const exported: Record<string, string> = {}
      for (const p of aplicaveis) {
        if (p.simbolo.global)
          exported[`${relative(ROOT, p.simbolo.arquivo)}#${p.simbolo.antigo}`] = p.simbolo.novo
      }
      const byType: Record<string, number> = {}
      for (const p of aplicaveis) byType[p.simbolo.tipo] = (byType[p.simbolo.tipo] ?? 0) + 1
      const folder = join(ROOT, 'docs/renames')
      spawnSync('mkdir', ['-p', folder])
      writeFileSync(
        join(folder, `identifiers-${rest.join('-')}.json`),
        `${JSON.stringify({ total: aplicaveis.length, porTipo: byType, simbolosDeModulo: exported }, null, 2)}\n`,
      )
    }
  }
}

function collectAllDeclarations(files: string[]): string[] {
  const names: string[] = []
  for (const file of files) {
    if (file.endsWith('.d.ts')) continue
    const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.ES2023, true)
    const visit = (node: ts.Node) => {
      if (
        (ts.isFunctionDeclaration(node) ||
          ts.isClassDeclaration(node) ||
          ts.isInterfaceDeclaration(node) ||
          ts.isTypeAliasDeclaration(node) ||
          ts.isEnumDeclaration(node) ||
          ts.isVariableDeclaration(node) ||
          ts.isParameter(node) ||
          ts.isMethodDeclaration(node) ||
          ts.isTypeParameterDeclaration(node) ||
          ts.isBindingElement(node)) &&
        node.name &&
        ts.isIdentifier(node.name)
      )
        names.push(node.name.text)
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  return names
}
