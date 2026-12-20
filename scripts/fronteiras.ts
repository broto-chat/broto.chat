import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import { type Catraca, comparaCatraca, type Mudanca } from '../packages/tipos/src/contrato'

export const PERMITIDO: Record<string, string[]> = {
  'packages/tipos': [],
  'packages/tokens': [],
  'packages/config': ['packages/tipos'],
  'packages/db': ['packages/tipos', 'packages/config'],
  'packages/motor': ['packages/tipos', 'packages/config', 'packages/db'],
  'apps/server': ['packages/tipos', 'packages/config', 'packages/db', 'packages/motor', 'packages/tokens'],
  'apps/web': ['packages/tipos', 'packages/tokens', 'packages/mascote'],
  'apps/mobile': ['packages/tipos', 'packages/tokens', 'packages/mascote'],
  'packages/mascote': ['packages/tipos'],
  'apps/desktop': ['packages/tipos', 'packages/config'],
  'apps/maquina': ['packages/tipos', 'packages/config'],
  'apps/broto': ['apps/maquina', 'packages/tipos', 'packages/config'],
}

export const SO_IMPORTA: { arquivos: RegExp; pode: string[]; quem: string }[] = [
  {
    arquivos: /^apps\/desktop\/src\/preload\/[^/]+\.ts$/,
    pode: ['electron', '@broto/tipos'],
    quem: 'preload do app de computador',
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
    de: 'apps/server/src/maquinas.test.ts',
    para: 'apps/maquina/src/',
    motivo: 'teste de ponta a ponta do servidor com o cliente da máquina de verdade',
    ate: '2027-06-30',
  },
]

const dataIso = (s: string) => {
  const t = Date.parse(`${s}T00:00:00Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(t) && new Date(t).toISOString().startsWith(s)
}

export function excecoesVencidas(excecoes: Excecao[], hoje: string): string[] {
  return excecoes.flatMap((e) => {
    const qual = `${e.de} importa ${e.para} (${e.motivo})`
    if (!dataIso(e.ate)) return [`Exceção sem validade em data ISO (AAAA-MM-DD): ${qual}, ate "${e.ate}".`]
    if (e.ate < hoje)
      return [
        `Exceção vencida em ${e.ate}: ${qual}. Resolva o import ou, com motivo na issue, renove a data em EXCECOES.`,
      ]
    return []
  })
}

const casaPastaOuArquivo = (alvo: string, para: string) =>
  para.endsWith('/') ? alvo.startsWith(para) : alvo === para

const NOMES: Record<string, string> = {
  '@broto/tipos': 'packages/tipos',
  '@broto/tokens': 'packages/tokens',
  '@broto/config': 'packages/config',
  '@broto/db': 'packages/db',
  '@broto/motor': 'packages/motor',
  '@broto/server': 'apps/server',
  '@broto/web': 'apps/web',
  '@broto/mobile': 'apps/mobile',
  '@broto/mascote': 'packages/mascote',
  '@broto/desktop': 'apps/desktop',
  '@broto/maquina': 'apps/maquina',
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
          destino: `${restricao.quem} só importa ${restricao.pode.join(' e ')}`,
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
    id: 'funcao-nao-importa-funcao',
    de: 'apps/web/src/funcoes/*/',
    naoImporta: ['apps/web/src/funcoes/*/', 'apps/web/src/casca/'],
    mensagem:
      'Uma função não importa outra nem a casca. O que as duas usam vai para cliente/ (dado), primitivas/ (peça de tela), ganchos/ ou comum/ (peça com dado que mais de uma função usa).',
  },
  {
    id: 'primitiva-nao-importa-cliente-nem-funcao',
    de: 'apps/web/src/primitivas/',
    naoImporta: [
      'apps/web/src/cliente/',
      'apps/web/src/funcoes/',
      'apps/web/src/comum/',
      'apps/web/src/casca/',
    ],
    mensagem:
      'Primitiva é peça de tela sem dado do app: recebe tudo por props. Quem busca o dado é a função que a usa.',
  },
  {
    id: 'cliente-nao-importa-tela',
    de: 'apps/web/src/cliente/',
    naoImporta: [
      'apps/web/src/funcoes/',
      'apps/web/src/primitivas/',
      'apps/web/src/ganchos/',
      'apps/web/src/comum/',
      'apps/web/src/casca/',
    ],
    mensagem: 'O cliente (api, store, rota, eventos) não conhece tela nem React. A tela é que lê o cliente.',
  },
  {
    id: 'gancho-nao-importa-tela',
    de: 'apps/web/src/ganchos/',
    naoImporta: [
      'apps/web/src/funcoes/',
      'apps/web/src/primitivas/',
      'apps/web/src/comum/',
      'apps/web/src/casca/',
    ],
    mensagem: 'Gancho serve a qualquer tela e não conhece nenhuma. O que é de uma função fica na pasta dela.',
  },
  {
    id: 'comum-nao-importa-funcao',
    de: 'apps/web/src/comum/',
    naoImporta: ['apps/web/src/funcoes/', 'apps/web/src/casca/'],
    mensagem:
      'comum/ é o que mais de uma função usa e não conhece nenhuma. O que é de uma função só fica na pasta dela; o que ela precisa da tela chega por props.',
  },
  {
    id: 'casca-nao-importa-funcao',
    de: 'apps/web/src/casca/',
    naoImporta: ['apps/web/src/funcoes/*/'],
    mensagem:
      'A casca acha as funções pela lista gerada (funcoes/indice.ts, bun run funcoes). O que a função põe na casca vai no rota.tsx dela (faixas, fundo, useNaCasca); o que a casca e uma função usam vai para comum/.',
  },
  {
    id: 'funcao-nao-importa-funcao-no-celular',
    de: 'apps/mobile/src/funcoes/*/',
    naoImporta: ['apps/mobile/src/funcoes/*/', 'apps/mobile/src/casca/', 'apps/mobile/src/app/'],
    mensagem:
      'No celular, uma função não importa outra, nem a casca, nem as rotas de app/. O que as duas usam vai para cliente/, primitivas/, ganchos/ ou comum/.',
  },
  {
    id: 'primitiva-nao-importa-cliente-nem-funcao-no-celular',
    de: 'apps/mobile/src/primitivas/',
    naoImporta: [
      'apps/mobile/src/cliente/',
      'apps/mobile/src/funcoes/',
      'apps/mobile/src/comum/',
      'apps/mobile/src/casca/',
      'apps/mobile/src/app/',
    ],
    mensagem:
      'No celular, primitiva é peça de tela sem dado do app: recebe tudo por props ou por um contexto que a casca preenche.',
  },
  {
    id: 'cliente-nao-importa-tela-no-celular',
    de: 'apps/mobile/src/cliente/',
    naoImporta: [
      'apps/mobile/src/funcoes/',
      'apps/mobile/src/primitivas/',
      'apps/mobile/src/ganchos/',
      'apps/mobile/src/comum/',
      'apps/mobile/src/casca/',
      'apps/mobile/src/app/',
    ],
    mensagem:
      'No celular, o cliente (api, estado, sessão, avisos) não conhece tela. A tela é que lê o cliente; o que o cliente avisa à tela sai por uma função de ligar, como ligaReacoes.',
  },
  {
    id: 'gancho-nao-importa-tela-no-celular',
    de: 'apps/mobile/src/ganchos/',
    naoImporta: [
      'apps/mobile/src/funcoes/',
      'apps/mobile/src/primitivas/',
      'apps/mobile/src/comum/',
      'apps/mobile/src/casca/',
      'apps/mobile/src/app/',
    ],
    mensagem:
      'No celular, gancho serve a qualquer tela e não conhece nenhuma. O que vem de uma peça (o reator do mascote, a busca do chapéu) chega por parâmetro.',
  },
  {
    id: 'comum-nao-importa-funcao-no-celular',
    de: 'apps/mobile/src/comum/',
    naoImporta: ['apps/mobile/src/funcoes/', 'apps/mobile/src/casca/', 'apps/mobile/src/app/'],
    mensagem:
      'No celular, comum/ é a peça com dado que mais de uma função usa e não conhece nenhuma. O que é de uma função só fica na pasta dela.',
  },
  {
    id: 'casca-nao-importa-funcao-no-celular',
    de: 'apps/mobile/src/casca/',
    naoImporta: ['apps/mobile/src/funcoes/*/', 'apps/mobile/src/app/'],
    mensagem:
      'No celular, o expo-router acha as telas pelos arquivos de app/; a casca não importa função. O que a casca e uma função usam vai para comum/.',
  },
  {
    id: 'rota-so-importa-funcao-e-casca',
    de: 'apps/mobile/src/app/',
    naoImporta: [
      'apps/mobile/src/cliente/',
      'apps/mobile/src/primitivas/',
      'apps/mobile/src/comum/',
      'apps/mobile/src/ganchos/',
    ],
    mensagem:
      'Rota em app/ é fina: só reexporta a tela da sua função (funcoes/<funcao>/) ou a raiz da casca. A tela, o dado e os ganchos moram na função.',
  },
  {
    id: 'principal-nao-importa-preload',
    de: 'apps/desktop/src/principal/',
    naoImporta: ['apps/desktop/src/preload/'],
    mensagem: 'O processo principal e o preload só conversam por IPC e só dividem tipos, de @broto/tipos.',
  },
  {
    id: 'dominio-nao-importa-index',
    de: 'packages/tipos/src/',
    naoImporta: ['packages/tipos/src/index'],
    mensagem:
      'Arquivo de domínio dos tipos importa o arquivo do outro domínio, nunca o index.ts, que só reexporta. Falta o tipo num arquivo próprio? Tire-o do index.ts.',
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

export function contaPastas(regras: RegraDePasta[], violacoes: ViolacaoDePasta[]): Catraca {
  const c: Catraca = Object.fromEntries(regras.map((r) => [r.id, {}]))
  for (const v of violacoes) {
    const porArquivo = c[v.regra] ?? {}
    porArquivo[v.arquivo] = (porArquivo[v.arquivo] ?? 0) + 1
    c[v.regra] = porArquivo
  }
  return c
}

export function desceCatracaDePastas(guardada: Catraca, atual: Catraca, regras: RegraDePasta[]): Catraca {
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

const ordenada = (c: Catraca): Catraca =>
  Object.fromEntries(
    Object.keys(c)
      .sort()
      .map((id) => [
        id,
        Object.fromEntries(Object.entries(c[id] ?? {}).sort(([x], [y]) => x.localeCompare(y))),
      ]),
  )

const descreve = (m: Mudanca) => `${m.arquivo}: ${m.antes} na catraca, ${m.agora} agora (${m.regra})`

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
  const guardada: Catraca = existsSync(caminhoDaCatraca)
    ? JSON.parse(readFileSync(caminhoDaCatraca, 'utf8'))
    : {}
  const atual = contaPastas(REGRAS_DE_PASTA, dePasta)
  const adotar = argumentos.includes('--adotar') ? argumentos[argumentos.indexOf('--adotar') + 1] : undefined
  if (adotar !== undefined) {
    if (!REGRAS_DE_PASTA.some((r) => r.id === adotar)) {
      console.error(`Não há regra de pasta "${adotar}" em scripts/fronteiras.ts.`)
      process.exit(2)
    }
    const nova = desceCatracaDePastas({ ...guardada, [adotar]: atual[adotar] ?? {} }, atual, REGRAS_DE_PASTA)
    writeFileSync(caminhoDaCatraca, `${JSON.stringify(ordenada(nova), null, 2)}\n`)
    console.log(
      `Regra de pasta ${adotar} adotada com ${Object.keys(nova[adotar] ?? {}).length} arquivo(s) na catraca.`,
    )
    process.exit(0)
  }
  let comp = comparaCatraca(guardada, atual)
  if (argumentos.includes('--descer') && !comp.piorou.length) {
    const nova = desceCatracaDePastas(guardada, atual, REGRAS_DE_PASTA)
    writeFileSync(caminhoDaCatraca, `${JSON.stringify(ordenada(nova), null, 2)}\n`)
    comp = comparaCatraca(nova, atual)
  }
  const vencidas = excecoesVencidas(EXCECOES, new Date().toISOString().slice(0, 10))
  for (const ws of desconhecidos) console.error(`${ws}: pacote novo fora da tabela de fronteiras`)
  for (const v of vencidas) console.error(v)
  for (const v of violacoes) console.error(`${v.arquivo}:${v.linha} importa ${v.importa} (${v.destino})`)
  for (const r of REGRAS_DE_PASTA) {
    const piores = comp.piorou.filter((m) => m.regra === r.id)
    if (!piores.length) continue
    for (const m of piores) {
      for (const v of dePasta.filter((x) => x.regra === r.id && x.arquivo === m.arquivo))
        console.error(`${v.arquivo}:${v.linha} importa ${v.importa} (${r.id})`)
      console.error(`  ${descreve(m)}`)
    }
    console.error(`  ${r.mensagem}`)
  }
  if (comp.melhorou.length)
    console.error(
      `A catraca das pastas está acima do código:\n${comp.melhorou.map((m) => `  ${descreve(m)}`).join('\n')}\nRode "bun scripts/fronteiras.ts --descer" e mande o ${ARQUIVO_CATRACA_DE_PASTAS} junto.`,
    )
  if (
    violacoes.length ||
    desconhecidos.size ||
    vencidas.length ||
    comp.piorou.length ||
    comp.melhorou.length
  ) {
    console.error(
      '\nFora da regra de fronteiras (AGENTS.md). Ajuste o import ou a tabela em scripts/fronteiras.ts.',
    )
    process.exit(1)
  }
  console.log(
    `Fronteiras ok em ${lista.length} arquivos, ${dePasta.length} import(s) de pasta antigos na catraca.`,
  )
}
