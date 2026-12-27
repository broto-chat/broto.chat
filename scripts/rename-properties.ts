import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { buildProjects, loadGlossary, translateName } from './rename-identifiers'

const ROOT = join(import.meta.dir, '..')
const TABLE = join(import.meta.dir, 'glossary-properties.json')

interface PropertyTable {
  overrides: Record<string, string>
  skip: string[]
  callbacks: Record<string, string>
}

const loadTable = (): PropertyTable => JSON.parse(readFileSync(TABLE, 'utf8')) as PropertyTable

const SCOPES: Record<string, string[]> = {
  ui: ['apps/web', 'apps/mobile'],
}

const isFunctionType = (t: ts.TypeNode | undefined): boolean => {
  if (!t) return false
  if (ts.isFunctionTypeNode(t)) return true
  if (ts.isParenthesizedTypeNode(t)) return isFunctionType(t.type)
  if (ts.isUnionTypeNode(t)) return t.types.some((x) => isFunctionType(x))
  return false
}

export const propertyName = (
  old: string,
  callback: boolean,
  table: PropertyTable,
  rel: string,
): string | undefined => {
  if (table.skip.includes(old)) return undefined
  if (callback) {
    const given = Object.hasOwn(table.callbacks, old) ? table.callbacks[old] : undefined
    if (given !== undefined) return given
  }
  const fixed = Object.hasOwn(table.overrides, old) ? table.overrides[old] : undefined
  if (fixed !== undefined) return fixed === old ? undefined : fixed
  return translateName(old, loadGlossary(), false, rel)
}

const hasJsx = (n: ts.Node): boolean => {
  let found = false
  const visit = (x: ts.Node) => {
    if (found) return
    if (ts.isJsxElement(x) || ts.isJsxSelfClosingElement(x) || ts.isJsxFragment(x)) {
      found = true
      return
    }
    ts.forEachChild(x, visit)
  }
  visit(n)
  return found
}

const isComponent = (n: ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression): boolean => {
  const name = ts.isFunctionDeclaration(n)
    ? n.name
    : ts.isVariableDeclaration(n.parent) && ts.isIdentifier(n.parent.name)
      ? n.parent.name
      : undefined
  return name !== undefined && /^[A-Z]/.test(name.text)
}

interface Candidate {
  file: string
  position: number
  old: string
  fresh: string
  owner: ts.Node
}

const collectComponentProps = (
  sf: ts.SourceFile,
  table: PropertyTable,
  rel: string,
): { candidates: Candidate[]; skipped: string[] } => {
  const candidates: Candidate[] = []
  const skipped: string[] = []
  const seen = new Set<number>()
  const note = (m: ts.TypeElement, owner: ts.Node) => {
    if (!ts.isPropertySignature(m) && !ts.isMethodSignature(m)) return
    if (!ts.isIdentifier(m.name)) return
    const start = m.name.getStart(sf)
    if (seen.has(start)) return
    seen.add(start)
    const callback = ts.isMethodSignature(m) || (ts.isPropertySignature(m) && isFunctionType(m.type))
    const fresh = propertyName(m.name.text, callback, table, rel)
    if (!fresh) {
      if (translateName(m.name.text, loadGlossary(), false, rel)) skipped.push(m.name.text)
      return
    }
    candidates.push({ file: sf.fileName, position: start, old: m.name.text, fresh, owner })
  }
  const fromType = (t: ts.TypeNode | undefined) => {
    if (!t) return
    if (ts.isTypeLiteralNode(t)) {
      for (const m of t.members) note(m, t)
      return
    }
    if (ts.isTypeReferenceNode(t) && ts.isIdentifier(t.typeName)) {
      const name = t.typeName.text
      for (const s of sf.statements) {
        if (ts.isInterfaceDeclaration(s) && s.name.text === name) for (const m of s.members) note(m, s)
        if (ts.isTypeAliasDeclaration(s) && s.name.text === name && ts.isTypeLiteralNode(s.type))
          for (const m of s.type.members) note(m, s)
      }
    }
  }
  const visit = (n: ts.Node) => {
    if (
      (ts.isFunctionDeclaration(n) || ts.isArrowFunction(n) || ts.isFunctionExpression(n)) &&
      n.parameters[0] &&
      isComponent(n) &&
      hasJsx(n)
    )
      fromType(n.parameters[0].type)
    ts.forEachChild(n, visit)
  }
  visit(sf)
  return { candidates, skipped }
}

const memberNames = (owner: ts.Node): string[] => {
  const members = ts.isInterfaceDeclaration(owner) || ts.isTypeLiteralNode(owner) ? owner.members : []
  return members.flatMap((m) => (m.name && ts.isIdentifier(m.name) ? [m.name.text] : []))
}

const createService = (dir: string, files: string[], options: ts.CompilerOptions) => {
  const cache = new Map<string, string | undefined>()
  const read = (f: string) => {
    if (!cache.has(f)) cache.set(f, ts.sys.readFile(f))
    return cache.get(f)
  }
  const host: ts.LanguageServiceHost = {
    getScriptFileNames: () => files,
    getScriptVersion: () => '1',
    getScriptSnapshot: (f) => {
      const t = read(f)
      return t === undefined ? undefined : ts.ScriptSnapshot.fromString(t)
    },
    getCurrentDirectory: () => dir,
    getCompilationSettings: () => options,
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

interface Edit {
  file: string
  start: number
  length: number
  text: string
}

const applyEdits = (edits: Edit[]): number => {
  const byFile = new Map<string, Edit[]>()
  for (const e of edits) byFile.set(e.file, [...(byFile.get(e.file) ?? []), e])
  for (const [file, list] of byFile) {
    let text = readFileSync(file, 'utf8')
    for (const e of list.sort((a, b) => b.start - a.start))
      text = text.slice(0, e.start) + e.text + text.slice(e.start + e.length)
    writeFileSync(file, text)
  }
  return byFile.size
}

const inUi = (file: string, project: string): boolean =>
  file.startsWith(join(ROOT, project, 'src')) && /\.(ts|tsx)$/.test(file)

interface Plan {
  edits: Edit[]
  renamed: Map<string, string>
  refused: { name: string; reason: string }[]
  skipped: Set<string>
}

const plan = (projects: string[]): Plan => {
  const table = loadTable()
  const result: Plan = { edits: [], renamed: new Map(), refused: [], skipped: new Set() }
  const spans = new Map<string, string>()
  for (const project of buildProjects().filter((p) => projects.includes(p.nome))) {
    const service = createService(project.dir, project.arquivos, project.opcoes)
    const program = service.getProgram()
    if (!program) continue
    for (const file of project.arquivos) {
      if (!file.endsWith('.tsx') || /\.test\.tsx$/.test(file)) continue
      const sf = program.getSourceFile(file)
      if (!sf) continue
      const rel = relative(ROOT, file)
      const { candidates, skipped } = collectComponentProps(sf, table, rel)
      for (const s of skipped) result.skipped.add(s)
      const byOwner = new Map<ts.Node, Map<string, string>>()
      for (const c of candidates) {
        const m = byOwner.get(c.owner) ?? new Map<string, string>()
        m.set(c.old, c.fresh)
        byOwner.set(c.owner, m)
      }
      for (const c of candidates) {
        const taken = memberNames(c.owner).filter((n) => !byOwner.get(c.owner)?.has(n))
        const duplicate = [...(byOwner.get(c.owner)?.entries() ?? [])].filter(
          ([o, n]) => n === c.fresh && o !== c.old,
        )
        if (taken.includes(c.fresh) || duplicate.length > 0) {
          result.refused.push({ name: c.old, reason: `collision with ${c.fresh} in ${rel}` })
          continue
        }
        const locations = service.findRenameLocations(c.file, c.position, false, false, {
          providePrefixAndSuffixTextForRename: true,
        })
        if (!locations) continue
        if (!locations.every((l) => inUi(l.fileName, project.nome))) {
          result.refused.push({ name: c.old, reason: `leaves ${project.nome}: ${rel}` })
          continue
        }
        const local: Edit[] = []
        for (const l of locations) {
          const key = `${l.fileName}:${l.textSpan.start}`
          const text = `${l.prefixText ?? ''}${c.fresh}${l.suffixText ?? ''}`
          const previous = spans.get(key)
          if (previous !== undefined && previous !== text) {
            result.refused.push({ name: c.old, reason: `overlap at ${relative(ROOT, l.fileName)}` })
            local.length = 0
            break
          }
          if (previous === undefined) {
            spans.set(key, text)
            local.push({ file: l.fileName, start: l.textSpan.start, length: l.textSpan.length, text })
          }
        }
        result.edits.push(...local)
        if (local.length > 0 || locations.length > 0) result.renamed.set(c.old, c.fresh)
      }
    }
    service.dispose()
  }
  return result
}

const bindingLocals = (projects: string[], renamed: Map<string, string>): number => {
  let total = 0
  for (const project of buildProjects().filter((p) => projects.includes(p.nome))) {
    const service = createService(project.dir, project.arquivos, project.opcoes)
    const program = service.getProgram()
    if (!program) continue
    const checker = program.getTypeChecker()
    const edits: Edit[] = []
    const spans = new Set<string>()
    for (const file of project.arquivos) {
      const sf = program.getSourceFile(file)
      if (!sf) continue
      const visit = (n: ts.Node) => {
        if (
          ts.isBindingElement(n) &&
          ts.isObjectBindingPattern(n.parent) &&
          n.propertyName &&
          ts.isIdentifier(n.propertyName) &&
          ts.isIdentifier(n.name) &&
          n.name.text !== n.propertyName.text &&
          renamed.get(n.name.text) === n.propertyName.text
        ) {
          const fresh = n.propertyName.text
          const visible = checker.getSymbolsInScope(
            n,
            ts.SymbolFlags.Value | ts.SymbolFlags.Type | ts.SymbolFlags.Namespace | ts.SymbolFlags.Alias,
          )
          const self = checker.getSymbolAtLocation(n.name)
          const clash = visible.some((v) => v.escapedName === fresh && v !== self)
          const locations = clash
            ? undefined
            : service.findRenameLocations(file, n.name.getStart(sf), false, false, {
                providePrefixAndSuffixTextForRename: true,
              })
          if (locations?.every((l) => inUi(l.fileName, project.nome))) {
            const clashes = locations.some((l) => {
              const target = program.getSourceFile(l.fileName)
              if (!target) return true
              let at: ts.Node | undefined
              const find = (x: ts.Node) => {
                if (l.textSpan.start < x.getStart(target) || l.textSpan.start >= x.getEnd()) return
                at = x
                ts.forEachChild(x, find)
              }
              find(target)
              if (!at) return true
              return checker
                .getSymbolsInScope(at, ts.SymbolFlags.Value)
                .some((v) => v.escapedName === fresh && v !== self)
            })
            if (!clashes)
              for (const l of locations) {
                const key = `${l.fileName}:${l.textSpan.start}`
                if (spans.has(key)) continue
                spans.add(key)
                edits.push({
                  file: l.fileName,
                  start: l.textSpan.start,
                  length: l.textSpan.length,
                  text: `${l.prefixText ?? ''}${fresh}${l.suffixText ?? ''}`,
                })
              }
          }
        }
        ts.forEachChild(n, visit)
      }
      visit(sf)
    }
    service.dispose()
    if (edits.length > 0) applyEdits(edits)
    total += edits.length
  }
  return total
}

const simplifyPairs = (files: Set<string>): number => {
  let total = 0
  for (const file of files) {
    if (!existsSync(file) || !/\.(ts|tsx)$/.test(file)) continue
    const text = readFileSync(file, 'utf8')
    const sf = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.ES2023,
      true,
      file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    )
    const edits: { start: number; end: number; text: string }[] = []
    const visit = (n: ts.Node) => {
      if (
        ts.isBindingElement(n) &&
        n.propertyName &&
        ts.isIdentifier(n.propertyName) &&
        ts.isIdentifier(n.name) &&
        n.propertyName.text === n.name.text
      )
        edits.push({ start: n.propertyName.getStart(sf), end: n.name.getStart(sf), text: '' })
      else if (
        ts.isPropertyAssignment(n) &&
        ts.isIdentifier(n.name) &&
        ts.isIdentifier(n.initializer) &&
        n.name.text === n.initializer.text &&
        ts.isObjectLiteralExpression(n.parent)
      )
        edits.push({ start: n.getStart(sf), end: n.getEnd(), text: n.name.text })
      ts.forEachChild(n, visit)
    }
    visit(sf)
    if (edits.length === 0) continue
    let fresh = text
    for (const e of edits.sort((a, b) => b.start - a.start))
      fresh = fresh.slice(0, e.start) + e.text + fresh.slice(e.end)
    writeFileSync(file, fresh)
    total += edits.length
  }
  return total
}

if (import.meta.main) {
  const [command, scope] = process.argv.slice(2)
  const projects = SCOPES[scope ?? '']
  if (!projects || (command !== 'propose' && command !== 'apply')) {
    console.error('usage: rename-properties.ts <propose|apply> <ui>')
    process.exit(1)
  }
  const result = plan(projects)
  console.log(
    `properties: ${result.renamed.size}; edits: ${result.edits.length}; refused: ${result.refused.length}; skipped: ${result.skipped.size}`,
  )
  for (const r of result.refused) console.log(`refused ${r.name}: ${r.reason}`)
  console.log(`skipped (no safe English name): ${[...result.skipped].sort().join(' ')}`)
  console.log(
    [...result.renamed]
      .sort()
      .map(([o, n]) => `${o}->${n}`)
      .join(' '),
  )
  if (command === 'apply') {
    const files = new Set(result.edits.map((e) => e.file))
    console.log(`files: ${applyEdits(result.edits)}`)
    console.log(`binding locals: ${bindingLocals(projects, result.renamed)}`)
    console.log(`simplified pairs: ${simplifyPairs(files)}`)
  }
}
