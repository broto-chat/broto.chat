import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import { type ContractChange, compareRatchet, type Ratchet } from '../packages/types/src/contract'

export const PERMITIDO: Record<string, string[]> = {
  'packages/types': [],
  'packages/tokens': [],
  'packages/config': ['packages/types'],
  'packages/db': ['packages/types', 'packages/config'],
  'packages/engine': ['packages/types', 'packages/config', 'packages/db'],
  'apps/server': ['packages/types', 'packages/config', 'packages/db', 'packages/engine', 'packages/tokens'],
  'apps/web': ['packages/types', 'packages/tokens', 'packages/mascot'],
  'apps/mobile': ['packages/types', 'packages/tokens', 'packages/mascot'],
  'packages/mascot': ['packages/types'],
  'apps/desktop': ['packages/types', 'packages/config'],
  'apps/machine': ['packages/types', 'packages/config'],
  'apps/broto': ['apps/machine', 'packages/types', 'packages/config'],
}

export const SO_IMPORTA: { arquivos: RegExp; pode: string[]; quem: string }[] = [
  {
    arquivos: /^apps\/desktop\/src\/preload\/[^/]+\.ts$/,
    pode: ['electron', '@broto/types'],
    quem: 'desktop app preload',
  },
]

const restricaoDe = (arquivo: string) =>
  arquivo.endsWith('.test.ts') ? undefined : SO_IMPORTA.find((r) => r.arquivos.test(arquivo))

const podeImportar = (pode: string[], especificador: string) =>
  pode.some((p) => especificador === p || especificador.startsWith(`${p}/`))

export interface Excecao {
  de: string
  para: string
  motivo: string
  ate: string
}

export const EXCECOES: Excecao[] = [
  {
    de: 'apps/server/src/machines.test.ts',
    para: 'apps/machine/src/',
    motivo: 'end-to-end server test with the real machine client',
    ate: '2027-06-30',
  },
]

const dataIso = (s: string) => {
  const t = Date.parse(`${s}T00:00:00Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(t) && new Date(t).toISOString().startsWith(s)
}

export function excecoesVencidas(excecoes: Excecao[], hoje: string): string[] {
  return excecoes.flatMap((e) => {
    const qual = `${e.de} imports ${e.para} (${e.motivo})`
    if (!dataIso(e.ate)) return [`Exception without a valid ISO date (YYYY-MM-DD): ${qual}, ate "${e.ate}".`]
    if (e.ate < hoje)
      return [
        `Exception expired on ${e.ate}: ${qual}. Resolve the import or, with a reason in the issue, renew the date in EXCECOES.`,
      ]
    return []
  })
}

const casaPastaOuArquivo = (alvo: string, para: string) =>
  para.endsWith('/') ? alvo.startsWith(para) : alvo === para

const NOMES: Record<string, string> = {
  '@broto/types': 'packages/types',
  '@broto/tokens': 'packages/tokens',
  '@broto/config': 'packages/config',
  '@broto/db': 'packages/db',
  '@broto/engine': 'packages/engine',
  '@broto/server': 'apps/server',
  '@broto/web': 'apps/web',
  '@broto/mobile': 'apps/mobile',
  '@broto/mascot': 'packages/mascot',
  '@broto/desktop': 'apps/desktop',
  '@broto/machine': 'apps/machine',
  '@broto/cli': 'apps/broto',
}

export type Violacao = { arquivo: string; linha: number; importa: string; destino: string }

export const workspaceDe = (arquivo: string): string | undefined => {
  const m = /^(apps|packages)\/[^/]+/.exec(arquivo)
  return m ? m[0] : undefined
}

const LINHA_DE_IMPORT =
  /^\s*(?:import|export|\})[^'"]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]/

export function destinoDe(arquivo: string, especificador: string): string | undefined {
  if (especificador.startsWith('@broto/')) {
    const nome = especificador.split('/').slice(0, 2).join('/')
    return NOMES[nome] ?? nome
  }
  if (!especificador.startsWith('.')) return undefined
  return normalize(join(dirname(arquivo), especificador))
}

export function verificar(arquivo: string, texto: string): Violacao[] {
  const origem = workspaceDe(arquivo)
  if (!origem) return []
  const permitidos = PERMITIDO[origem]
  const restricao = restricaoDe(arquivo)
  const violacoes: Violacao[] = []
  texto.split('\n').forEach((linha, i) => {
    const m = LINHA_DE_IMPORT.exec(linha)
    const especificador = m?.[1] ?? m?.[2] ?? m?.[3]
    if (!especificador) return
    if (restricao) {
      if (!podeImportar(restricao.pode, especificador))
        violacoes.push({
          arquivo,
          linha: i + 1,
          importa: especificador,
          destino: `${restricao.quem} only imports ${restricao.pode.join(' and ')}`,
        })
      return
    }
    const caminho = destinoDe(arquivo, especificador)
    if (!caminho) return
    const lePackageJson = caminho.endsWith('package.json')
    if (lePackageJson) return
    const destino = workspaceDe(caminho) ?? (especificador.startsWith('@broto/') ? caminho : undefined)
    if (!destino || destino === origem) return
    if (permitidos?.includes(destino)) return
    const alvo = caminho.replace(/\.tsx?$/, '')
    if (EXCECOES.some((e) => arquivo.startsWith(e.de) && casaPastaOuArquivo(alvo, e.para))) return
    violacoes.push({ arquivo, linha: i + 1, importa: especificador, destino })
  })
  return violacoes
}

export interface RegraDePasta {
  id: string
  de: string
  naoImporta: string[]
  mensagem: string
}

export const REGRAS_DE_PASTA: RegraDePasta[] = [
  {
    id: 'function-does-not-import-function',
    de: 'apps/web/src/functions/*/',
    naoImporta: ['apps/web/src/functions/*/', 'apps/web/src/shell/'],
    mensagem:
      'A function does not import another one or the shell. What both use goes to client/ (data), primitives/ (screen piece), hooks/ or common/ (piece with data that more than one function uses).',
  },
  {
    id: 'primitive-does-not-import-client-or-function',
    de: 'apps/web/src/primitives/',
    naoImporta: [
      'apps/web/src/client/',
      'apps/web/src/functions/',
      'apps/web/src/common/',
      'apps/web/src/shell/',
    ],
    mensagem:
      'A primitive is a screen piece without app data: it receives everything by props. The function that uses it fetches the data.',
  },
  {
    id: 'client-does-not-import-screen',
    de: 'apps/web/src/client/',
    naoImporta: [
      'apps/web/src/functions/',
      'apps/web/src/primitives/',
      'apps/web/src/hooks/',
      'apps/web/src/common/',
      'apps/web/src/shell/',
    ],
    mensagem:
      'The client (api, store, route, events) knows neither screens nor React. The screen reads the client.',
  },
  {
    id: 'hook-does-not-import-screen',
    de: 'apps/web/src/hooks/',
    naoImporta: [
      'apps/web/src/functions/',
      'apps/web/src/primitives/',
      'apps/web/src/common/',
      'apps/web/src/shell/',
    ],
    mensagem: 'A hook serves any screen and knows none. What belongs to one function stays in its folder.',
  },
  {
    id: 'common-does-not-import-function',
    de: 'apps/web/src/common/',
    naoImporta: ['apps/web/src/functions/', 'apps/web/src/shell/'],
    mensagem:
      'common/ is what more than one function uses and it knows none. What belongs to a single function stays in its folder; what it needs from the screen arrives by props.',
  },
  {
    id: 'shell-does-not-import-function',
    de: 'apps/web/src/shell/',
    naoImporta: ['apps/web/src/functions/*/'],
    mensagem:
      'The shell finds the functions through the generated list (functions/index.ts, bun run funcoes). What a function puts in the shell goes in its route.tsx (bands, background, useNaCasca); what the shell and a function use goes to common/.',
  },
  {
    id: 'function-does-not-import-function-on-mobile',
    de: 'apps/mobile/src/functions/*/',
    naoImporta: ['apps/mobile/src/functions/*/', 'apps/mobile/src/shell/', 'apps/mobile/src/app/'],
    mensagem:
      'On mobile, a function does not import another one, nor the shell, nor the app/ routes. What both use goes to client/, primitives/, hooks/ or common/.',
  },
  {
    id: 'primitive-does-not-import-client-or-function-on-mobile',
    de: 'apps/mobile/src/primitives/',
    naoImporta: [
      'apps/mobile/src/client/',
      'apps/mobile/src/functions/',
      'apps/mobile/src/common/',
      'apps/mobile/src/shell/',
      'apps/mobile/src/app/',
    ],
    mensagem:
      'On mobile, a primitive is a screen piece without app data: it receives everything by props or by a context that the shell fills.',
  },
  {
    id: 'client-does-not-import-screen-on-mobile',
    de: 'apps/mobile/src/client/',
    naoImporta: [
      'apps/mobile/src/functions/',
      'apps/mobile/src/primitives/',
      'apps/mobile/src/hooks/',
      'apps/mobile/src/common/',
      'apps/mobile/src/shell/',
      'apps/mobile/src/app/',
    ],
    mensagem:
      'On mobile, the client (api, state, session, notices) does not know screens. The screen reads the client; what the client tells the screen goes through a wiring function, like enableReactions.',
  },
  {
    id: 'hook-does-not-import-screen-on-mobile',
    de: 'apps/mobile/src/hooks/',
    naoImporta: [
      'apps/mobile/src/functions/',
      'apps/mobile/src/primitives/',
      'apps/mobile/src/common/',
      'apps/mobile/src/shell/',
      'apps/mobile/src/app/',
    ],
    mensagem:
      'On mobile, a hook serves any screen and knows none. What comes from a piece (the mascot reactor, the hat search) arrives by parameter.',
  },
  {
    id: 'common-does-not-import-function-on-mobile',
    de: 'apps/mobile/src/common/',
    naoImporta: ['apps/mobile/src/functions/', 'apps/mobile/src/shell/', 'apps/mobile/src/app/'],
    mensagem:
      'On mobile, common/ is the piece with data that more than one function uses and it knows none. What belongs to a single function stays in its folder.',
  },
  {
    id: 'shell-does-not-import-function-on-mobile',
    de: 'apps/mobile/src/shell/',
    naoImporta: ['apps/mobile/src/functions/*/', 'apps/mobile/src/app/'],
    mensagem:
      'On mobile, expo-router finds the screens through the files in app/; the shell does not import functions. What the shell and a function use goes to common/.',
  },
  {
    id: 'route-only-imports-function-and-shell',
    de: 'apps/mobile/src/app/',
    naoImporta: [
      'apps/mobile/src/client/',
      'apps/mobile/src/primitives/',
      'apps/mobile/src/common/',
      'apps/mobile/src/hooks/',
    ],
    mensagem:
      'A route in app/ is thin: it only re-exports the screen of its function (functions/<function>/) or the shell root. The screen, the data and the hooks live in the function.',
  },
  {
    id: 'main-does-not-import-preload',
    de: 'apps/desktop/src/main/',
    naoImporta: ['apps/desktop/src/preload/'],
    mensagem: 'The main process and the preload only talk over IPC and only share types, from @broto/types.',
  },
  {
    id: 'domain-does-not-import-index',
    de: 'packages/types/src/',
    naoImporta: ['packages/types/src/index'],
    mensagem:
      'A types domain file imports the file of the other domain, never index.ts, which only re-exports. Is the type missing from its own file? Take it out of index.ts.',
  },
]

const ARQUIVO_CATRACA_DE_PASTAS = 'broto.fronteiras.json'

export const ATALHOS_DE_IMPORT: Record<string, string> = { 'apps/mobile/': 'apps/mobile/src/' }

export function caminhoDoImport(arquivo: string, especificador: string): string | undefined {
  if (especificador.startsWith('.')) return normalize(join(dirname(arquivo), especificador))
  if (!especificador.startsWith('@/')) return undefined
  const app = Object.keys(ATALHOS_DE_IMPORT).find((a) => arquivo.startsWith(a))
  return app ? normalize(`${ATALHOS_DE_IMPORT[app]}${especificador.slice(2)}`) : undefined
}

const padraoDePasta = (p: string) =>
  new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]+')}`)

const comecoDe = (padrao: string, caminho: string) => padraoDePasta(padrao).exec(caminho)?.[0]

function quebraDePasta(r: RegraDePasta, origem: string, alvo: string, ehArquivo: boolean): boolean {
  return r.naoImporta.some((p) => {
    if (!p.endsWith('/')) return alvo === p || `${alvo}/index` === p
    const destino = comecoDe(p, ehArquivo ? alvo : `${alvo}/`)
    return destino !== undefined && destino !== origem
  })
}

export type ViolacaoDePasta = { regra: string; arquivo: string; linha: number; importa: string }

export function verificarPastas(
  arquivo: string,
  texto: string,
  regras = REGRAS_DE_PASTA,
  modulos?: Set<string>,
): ViolacaoDePasta[] {
  if (/\.test\.tsx?$/.test(arquivo)) return []
  const aplicaveis = regras.flatMap((r) => {
    const origem = comecoDe(r.de, arquivo)
    return origem ? [{ r, origem }] : []
  })
  if (!aplicaveis.length) return []
  const violacoes: ViolacaoDePasta[] = []
  texto.split('\n').forEach((linha, i) => {
    const m = LINHA_DE_IMPORT.exec(linha)
    const especificador = m?.[1] ?? m?.[2] ?? m?.[3]
    const caminho = especificador ? caminhoDoImport(arquivo, especificador) : undefined
    if (!caminho) return
    const alvo = caminho.replace(/\.(tsx?|m?js)$/, '')
    const ehArquivo = modulos?.has(alvo) ?? false
    for (const { r, origem } of aplicaveis)
      if (quebraDePasta(r, origem, alvo, ehArquivo))
        violacoes.push({ regra: r.id, arquivo, linha: i + 1, importa: especificador })
  })
  return violacoes
}

export function contaPastas(regras: RegraDePasta[], violacoes: ViolacaoDePasta[]): Ratchet {
  const c: Ratchet = Object.fromEntries(regras.map((r) => [r.id, {}]))
  for (const v of violacoes) {
    const porArquivo = c[v.regra] ?? {}
    porArquivo[v.arquivo] = (porArquivo[v.arquivo] ?? 0) + 1
    c[v.regra] = porArquivo
  }
  return c
}

export function desceCatracaDePastas(guardada: Ratchet, atual: Ratchet, regras: RegraDePasta[]): Ratchet {
  return Object.fromEntries(
    regras.map(({ id }) => {
      const g = guardada[id] ?? {}
      const a = atual[id] ?? {}
      const fica = Object.keys(g)
        .sort()
        .flatMap((arq) => {
          const n = Math.min(g[arq] ?? 0, a[arq] ?? 0)
          return n > 0 ? [[arq, n] as const] : []
        })
      return [id, Object.fromEntries(fica)]
    }),
  )
}

const ordenada = (c: Ratchet): Ratchet =>
  Object.fromEntries(
    Object.keys(c)
      .sort()
      .map((id) => [
        id,
        Object.fromEntries(Object.entries(c[id] ?? {}).sort(([x], [y]) => x.localeCompare(y))),
      ]),
  )

const descreve = (m: ContractChange) => `${m.arquivo}: ${m.antes} in the ratchet, ${m.agora} now (${m.regra})`

if (import.meta.main) {
  const argumentos = process.argv.slice(2)
  const lista = Bun.spawnSync(['git', 'ls-files', '-z', 'apps', 'packages'])
    .stdout.toString()
    .split('\0')
    .filter((f) => /\.(ts|tsx|mts|js|mjs)$/.test(f) && existsSync(f))
  const modulos = new Set(lista.map((f) => f.replace(/\.(tsx?|mts|m?js)$/, '')))
  const desconhecidos = new Set<string>()
  const violacoes: Violacao[] = []
  const dePasta: ViolacaoDePasta[] = []
  for (const f of lista) {
    const ws = workspaceDe(f)
    if (ws && !(ws in PERMITIDO)) desconhecidos.add(ws)
    const texto = readFileSync(f, 'utf8')
    violacoes.push(...verificar(f, texto))
    dePasta.push(...verificarPastas(f, texto, REGRAS_DE_PASTA, modulos))
  }
  const caminhoDaCatraca = join(import.meta.dir, '..', ARQUIVO_CATRACA_DE_PASTAS)
  const guardada: Ratchet = existsSync(caminhoDaCatraca)
    ? JSON.parse(readFileSync(caminhoDaCatraca, 'utf8'))
    : {}
  const atual = contaPastas(REGRAS_DE_PASTA, dePasta)
  const adotar = argumentos.includes('--adotar') ? argumentos[argumentos.indexOf('--adotar') + 1] : undefined
  if (adotar !== undefined) {
    if (!REGRAS_DE_PASTA.some((r) => r.id === adotar)) {
      console.error(`There is no folder rule "${adotar}" in scripts/fronteiras.ts.`)
      process.exit(2)
    }
    const nova = desceCatracaDePastas({ ...guardada, [adotar]: atual[adotar] ?? {} }, atual, REGRAS_DE_PASTA)
    writeFileSync(caminhoDaCatraca, `${JSON.stringify(ordenada(nova), null, 2)}\n`)
    console.log(
      `Folder rule ${adotar} adopted with ${Object.keys(nova[adotar] ?? {}).length} file(s) in the ratchet.`,
    )
    process.exit(0)
  }
  let comp = compareRatchet(guardada, atual)
  if (argumentos.includes('--descer') && !comp.piorou.length) {
    const nova = desceCatracaDePastas(guardada, atual, REGRAS_DE_PASTA)
    writeFileSync(caminhoDaCatraca, `${JSON.stringify(ordenada(nova), null, 2)}\n`)
    comp = compareRatchet(nova, atual)
  }
  const vencidas = excecoesVencidas(EXCECOES, new Date().toISOString().slice(0, 10))
  for (const ws of desconhecidos) console.error(`${ws}: new package outside the boundaries table`)
  for (const v of vencidas) console.error(v)
  for (const v of violacoes) console.error(`${v.arquivo}:${v.linha} imports ${v.importa} (${v.destino})`)
  for (const r of REGRAS_DE_PASTA) {
    const piores = comp.piorou.filter((m) => m.regra === r.id)
    if (!piores.length) continue
    for (const m of piores) {
      for (const v of dePasta.filter((x) => x.regra === r.id && x.arquivo === m.arquivo))
        console.error(`${v.arquivo}:${v.linha} imports ${v.importa} (${r.id})`)
      console.error(`  ${descreve(m)}`)
    }
    console.error(`  ${r.mensagem}`)
  }
  if (comp.melhorou.length)
    console.error(
      `The folder ratchet is above the code:\n${comp.melhorou.map((m) => `  ${descreve(m)}`).join('\n')}\nRun "bun scripts/fronteiras.ts --descer" and include ${ARQUIVO_CATRACA_DE_PASTAS}.`,
    )
  if (
    violacoes.length ||
    desconhecidos.size ||
    vencidas.length ||
    comp.piorou.length ||
    comp.melhorou.length
  ) {
    console.error(
      '\nOutside the boundaries rule (AGENTS.md). Fix the import or the table in scripts/fronteiras.ts.',
    )
    process.exit(1)
  }
  console.log(
    `Boundaries ok in ${lista.length} files, ${dePasta.length} old folder import(s) in the ratchet.`,
  )
}
