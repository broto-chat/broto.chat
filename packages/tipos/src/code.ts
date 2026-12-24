import type { Dirent } from 'node:fs'
import { open, readdir, stat } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { pareceTexto } from './arquivos'

const PASTAS_FORA = new Set(['node_modules', '__pycache__', 'dist', 'coverage', 'target', 'venv'])
const NOME_DE_SEGREDO =
  /^\.env|\.(pem|key|p12|pfx|keystore|jks)$|^id_(rsa|dsa|ecdsa|ed25519)|(^|[._-])(secrets?|segredos?|credentials?|credenciais)([._-]|$)/i

export const LIMITES_CODIGO = {
  achados: 100,
  achadosMax: 200,
  caminhos: 200,
  contexto: 5,
  linha: 300,
  arquivoBytes: 1024 * 1024,
  arquivos: 20_000,
  ms: 10_000,
  trechoLinhas: 2_000,
} as const

export const nomeDeSegredo = (nome: string) => NOME_DE_SEGREDO.test(nome)

const MAX_ALTERNATIVAS = 64

function expandeChaves(glob: string): string[] {
  const abre = glob.indexOf('{')
  if (abre < 0) return [glob]
  let nivel = 0
  const cortes: number[] = []
  let fecha = -1
  for (let i = abre; i < glob.length; i++) {
    if (glob[i] === '{') nivel++
    else if (glob[i] === '}' && --nivel === 0) {
      fecha = i
      break
    } else if (glob[i] === ',' && nivel === 1) cortes.push(i)
  }
  if (fecha < 0) return [glob]
  const partes: string[] = []
  let de = abre + 1
  for (const c of [...cortes, fecha]) {
    partes.push(glob.slice(de, c))
    de = c + 1
  }
  const saida: string[] = []
  for (const parte of partes)
    for (const resto of expandeChaves(glob.slice(0, abre) + parte + glob.slice(fecha + 1))) {
      saida.push(resto)
      if (saida.length > MAX_ALTERNATIVAS) throw new Error('pattern has too many alternatives')
    }
  return saida
}

function casaNome(padrao: string, nome: string): boolean {
  let atual = new Array<boolean>(nome.length + 1).fill(false)
  atual[0] = true
  for (let p = 0; p < padrao.length; p++) {
    const c = padrao[p]
    const prox = new Array<boolean>(nome.length + 1).fill(false)
    if (c === '*') {
      let algum = false
      for (let n = 0; n <= nome.length; n++) {
        algum = algum || (atual[n] as boolean)
        prox[n] = algum
      }
    } else {
      let classe: ((x: string) => boolean) | null = null
      if (c === '[') {
        const fim = padrao.indexOf(']', p + 2)
        if (fim > 0) {
          const dentro = padrao.slice(p + 1, fim)
          const nega = dentro.startsWith('!') || dentro.startsWith('^')
          const corpo = nega ? dentro.slice(1) : dentro
          classe = (x) => {
            let tem = false
            for (let k = 0; k < corpo.length; k++) {
              if (corpo[k + 1] === '-' && k + 2 < corpo.length) {
                if (x >= (corpo[k] as string) && x <= (corpo[k + 2] as string)) tem = true
                k += 2
              } else if (corpo[k] === x) tem = true
            }
            return tem !== nega
          }
          p = fim
        }
      }
      for (let n = 0; n < nome.length; n++) {
        if (!atual[n]) continue
        const x = nome[n] as string
        if (classe ? classe(x) : c === '?' || c === x) prox[n + 1] = true
      }
    }
    atual = prox
  }
  return atual[nome.length] as boolean
}

function casaSegmentos(glob: string[], caminho: string[]): boolean {
  const memo = new Map<number, boolean>()
  const casa = (g: number, c: number): boolean => {
    const chave = g * (caminho.length + 1) + c
    const visto = memo.get(chave)
    if (visto !== undefined) return visto
    let r: boolean
    if (g === glob.length) r = c === caminho.length
    else if (glob[g] === '**') r = casa(g + 1, c) || (c < caminho.length && casa(g, c + 1))
    else r = c < caminho.length && casaNome(glob[g] as string, caminho[c] as string) && casa(g + 1, c + 1)
    memo.set(chave, r)
    return r
  }
  return casa(0, 0)
}

export function casadorDeGlob(glob: string): (caminho: string) => boolean {
  if (glob.length > 300) throw new Error('name pattern is too long')
  const alternativas = expandeChaves(glob).map((g) => {
    const segs = g.split('/').filter((x, i, todos) => x !== '' && !(x === '**' && todos[i - 1] === '**'))
    return g.includes('/') ? segs : ['**', ...segs]
  })
  return (caminho) => {
    const partes = caminho.split('/')
    return alternativas.some((segs) => casaSegmentos(segs, partes))
  }
}

interface Caminhada {
  arquivos: AsyncGenerator<{ rel: string; abs: string }>
  parou: () => string | null
}

function caminha(pasta: string, inicio: string, ocultos: boolean): Caminhada {
  const comeco = Date.now()
  let vistos = 0
  let motivo: string | null = null
  async function* desce(dir: string): AsyncGenerator<{ rel: string; abs: string }> {
    let itens: Dirent[]
    try {
      itens = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    itens.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    for (const i of itens) {
      if (motivo) return
      if (i.name.startsWith('.') && !ocultos) continue
      const abs = join(dir, i.name)
      if (i.isDirectory()) {
        if (PASTAS_FORA.has(i.name)) continue
        yield* desce(abs)
      } else if (i.isFile()) {
        if (++vistos > LIMITES_CODIGO.arquivos) motivo = `looked at ${LIMITES_CODIGO.arquivos} files`
        else if (Date.now() - comeco > LIMITES_CODIGO.ms) motivo = `over ${LIMITES_CODIGO.ms / 1000} s`
        if (motivo) return
        yield { rel: relative(pasta, abs).split(sep).join('/'), abs }
      }
    }
  }
  async function* todos() {
    const info = await stat(inicio)
    if (info.isFile()) {
      yield { rel: relative(pasta, inicio).split(sep).join('/'), abs: inicio }
      return
    }
    yield* desce(inicio)
  }
  return { arquivos: todos(), parou: () => motivo }
}

function relativoAoInicio(pasta: string, inicio: string) {
  const base = relative(pasta, inicio).split(sep).join('/')
  return (rel: string) => (base && rel.startsWith(`${base}/`) ? rel.slice(base.length + 1) : rel)
}

export interface OpcoesBusca {
  padrao: string
  regex?: boolean
  arquivos?: string
  ignorarMaiusculas?: boolean
  contexto?: number
  max?: number
}

export interface Achado {
  caminho: string
  linha: number
  texto: string
  antes?: string[]
  depois?: string[]
}

export interface ResultadoBusca {
  achados: Achado[]
  cortado: boolean
  parou: string | null
}

const corta = (linha: string, em: number) => {
  const max = LIMITES_CODIGO.linha
  if (linha.length <= max) return linha
  const de = Math.max(0, Math.min(em - max / 2, linha.length - max))
  return `${de > 0 ? '…' : ''}${linha.slice(de, de + max)}${de + max < linha.length ? '…' : ''}`
}

const inteiro = (v: number | undefined, padrao: number, max: number) =>
  Math.max(0, Math.min(Math.floor(Number.isFinite(v) ? (v as number) : padrao), max))

export async function buscarNoCodigo(pasta: string, inicio: string, o: OpcoesBusca): Promise<ResultadoBusca> {
  if (!o.padrao) throw new Error('say what to look for')
  const procura = o.regex ? await procuraPorRegex(o.padrao, o.ignorarMaiusculas === true) : procuraPorTexto(o)
  try {
    return await busca(pasta, inicio, o, procura.acha)
  } finally {
    procura.fecha()
  }
}

type Acha = (linhas: string[], limite: number, caminho: string) => Promise<[number, number][]>

function procuraPorTexto(o: OpcoesBusca): { acha: Acha; fecha: () => void } {
  const alvo = o.ignorarMaiusculas ? o.padrao.toLowerCase() : o.padrao
  const em = o.ignorarMaiusculas
    ? (l: string) => l.toLowerCase().indexOf(alvo)
    : (l: string) => l.indexOf(alvo)
  return {
    acha: async (linhas, limite) => {
      const saida: [number, number][] = []
      for (let n = 0; n < linhas.length && saida.length < limite; n++) {
        const c = em(linhas[n] as string)
        if (c >= 0) saida.push([n, c])
      }
      return saida
    },
    fecha: () => {},
  }
}

export const REGEX_MS_POR_ARQUIVO = 2_000

const CODIGO_DO_WORKER = `let re
self.onmessage = (e) => {
  const d = e.data
  if (d.padrao !== undefined) {
    try { re = new RegExp(d.padrao, d.flags); postMessage({ ok: true }) } catch (x) { postMessage({ erro: String(x && x.message) }) }
    return
  }
  const saida = []
  for (let n = 0; n < d.linhas.length && saida.length < d.limite; n++) {
    const c = d.linhas[n].search(re)
    if (c >= 0) saida.push([n, c])
  }
  postMessage({ achados: saida })
}`

async function procuraPorRegex(
  padrao: string,
  ignorarMaiusculas: boolean,
): Promise<{ acha: Acha; fecha: () => void }> {
  if (typeof Worker === 'undefined')
    throw new Error('regular expression search is unavailable here: use the exact text')
  const url = URL.createObjectURL(new Blob([CODIGO_DO_WORKER], { type: 'application/javascript' }))
  const worker = new Worker(url)
  const fecha = () => {
    worker.terminate()
    URL.revokeObjectURL(url)
  }
  const pede = <T>(msg: unknown, onde: string) =>
    new Promise<T>((ok, falha) => {
      const tempo = setTimeout(() => {
        fecha()
        falha(
          new Error(
            `the regular expression took more than ${REGEX_MS_POR_ARQUIVO / 1000} s ${onde}: simplify it or use the exact text`,
          ),
        )
      }, REGEX_MS_POR_ARQUIVO)
      worker.onmessage = (e: MessageEvent) => {
        clearTimeout(tempo)
        ok(e.data as T)
      }
      worker.postMessage(msg)
    })
  try {
    const pronto = await pede<{ ok?: true; erro?: string }>(
      { padrao, flags: ignorarMaiusculas ? 'i' : '' },
      'to start',
    )
    if (pronto.erro) throw new Error(`invalid regular expression: ${pronto.erro}`)
  } catch (erro) {
    fecha()
    throw erro
  }
  return {
    acha: async (linhas, limite, caminho) =>
      (await pede<{ achados: [number, number][] }>({ linhas, limite }, `in ${caminho}`)).achados,
    fecha,
  }
}

async function busca(pasta: string, inicio: string, o: OpcoesBusca, acha: Acha): Promise<ResultadoBusca> {
  const filtro = o.arquivos ? casadorDeGlob(o.arquivos) : null
  const max = inteiro(o.max, LIMITES_CODIGO.achados, LIMITES_CODIGO.achadosMax) || 1
  const contexto = inteiro(o.contexto, 0, LIMITES_CODIGO.contexto)
  const achados: Achado[] = []
  const c = caminha(pasta, inicio, false)
  const doInicio = relativoAoInicio(pasta, inicio)
  for await (const { rel, abs } of c.arquivos) {
    const nome = rel.slice(rel.lastIndexOf('/') + 1)
    if (nomeDeSegredo(nome)) continue
    if (filtro && !filtro(doInicio(rel))) continue
    const texto = await textoDe(abs)
    if (texto === null) continue
    const linhas = texto.split(/\r?\n/)
    for (const [n, em] of await acha(linhas, max + 1 - achados.length, rel)) {
      if (achados.length === max) return { achados, cortado: true, parou: null }
      const achado: Achado = { caminho: rel, linha: n + 1, texto: corta(linhas[n] as string, em) }
      if (contexto) {
        achado.antes = linhas.slice(Math.max(0, n - contexto), n).map((l) => corta(l, 0))
        achado.depois = linhas.slice(n + 1, n + 1 + contexto).map((l) => corta(l, 0))
      }
      achados.push(achado)
    }
  }
  return { achados, cortado: false, parou: c.parou() }
}

async function textoDe(abs: string): Promise<string | null> {
  const f = await open(abs, 'r').catch(() => null)
  if (!f) return null
  try {
    const { size } = await f.stat()
    if (size > LIMITES_CODIGO.arquivoBytes) return null
    const dados = Buffer.alloc(size)
    await f.read(dados, 0, size, 0)
    return pareceTexto(dados) ? dados.toString('utf8') : null
  } finally {
    await f.close()
  }
}

export interface ResultadoAchar {
  caminhos: string[]
  cortado: boolean
  parou: string | null
}

export async function acharArquivos(pasta: string, inicio: string, glob: string): Promise<ResultadoAchar> {
  if (!glob) throw new Error('say the name pattern, like **/*.ts')
  const casa = casadorDeGlob(glob)
  const ocultos = /(^|\/)\./.test(glob)
  const caminhos: string[] = []
  const c = caminha(pasta, inicio, ocultos)
  const doInicio = relativoAoInicio(pasta, inicio)
  for await (const { rel } of c.arquivos) {
    if (!casa(doInicio(rel))) continue
    if (caminhos.length === LIMITES_CODIGO.caminhos) return { caminhos, cortado: true, parou: null }
    caminhos.push(rel)
  }
  return { caminhos, cortado: false, parou: c.parou() }
}

export function mostraBusca(r: ResultadoBusca, padrao: string): string {
  if (!r.achados.length)
    return r.parou
      ? `Nothing found, but the search stopped before the end (${r.parou}): name a folder.`
      : 'Nothing found.'
  const linhas: string[] = []
  let atual = ''
  for (const a of r.achados) {
    if (a.caminho !== atual) {
      if (atual) linhas.push('')
      linhas.push(a.caminho)
      atual = a.caminho
    }
    a.antes?.forEach((t, i) => {
      linhas.push(`  ${a.linha - (a.antes?.length ?? 0) + i}- ${t}`)
    })
    linhas.push(`  ${a.linha}: ${a.texto}`)
    a.depois?.forEach((t, i) => {
      linhas.push(`  ${a.linha + 1 + i}- ${t}`)
    })
  }
  if (r.cortado)
    linhas.push(
      '',
      `Showing the first ${r.achados.length} matches of "${padrao}". Narrow it with a folder, files (like *.ts) or a more exact pattern.`,
    )
  else if (r.parou)
    linhas.push('', `The search stopped before the end (${r.parou}): name a folder to look at the rest.`)
  return linhas.join('\n')
}

export function mostraAchar(r: ResultadoAchar): string {
  if (!r.caminhos.length)
    return r.parou
      ? `No files, but the search stopped before the end (${r.parou}): name a folder.`
      : 'No files.'
  const fim = r.cortado
    ? `\n\nShowing the first ${r.caminhos.length}. Narrow the pattern or name a folder.`
    : r.parou
      ? `\n\nThe search stopped before the end (${r.parou}): name a folder to look at the rest.`
      : ''
  return r.caminhos.join('\n') + fim
}

export function trecho(texto: string, maxChars: number, deLinha?: number, quantas?: number): string {
  const pediuTrecho = deLinha !== undefined || quantas !== undefined
  if (!pediuTrecho && texto.length <= maxChars) return texto
  const linhas = texto.split('\n')
  const total = linhas.length
  const de = Math.max(1, Math.floor(deLinha ?? 1))
  if (de > total) return `The file has ${total} lines; there is no line ${de}.`
  const ate = Math.min(
    total,
    de -
      1 +
      Math.max(1, Math.min(Math.floor(quantas ?? LIMITES_CODIGO.trechoLinhas), LIMITES_CODIGO.trechoLinhas)),
  )
  const saida: string[] = []
  let usados = 0
  let ultima = de - 1
  for (let n = de; n <= ate; n++) {
    const linha = linhas[n - 1] as string
    if (usados + linha.length + 1 > maxChars) {
      if (n === de) {
        saida.push(`${linha.slice(0, maxChars)}…`)
        ultima = n
      }
      break
    }
    saida.push(linha)
    usados += linha.length + 1
    ultima = n
  }
  const cabeca = `[lines ${de} to ${ultima} of ${total}]`
  const continua = ultima < total ? `\n[continues: ler_arquivo with de_linha ${ultima + 1}]` : ''
  return `${cabeca}\n${saida.join('\n')}${continua}`
}

function linhasDe(texto: string, alvo: string): number[] {
  const linhas: number[] = []
  let de = texto.indexOf(alvo)
  while (de >= 0) {
    linhas.push(texto.slice(0, de).split('\n').length)
    de = texto.indexOf(alvo, de + Math.max(1, alvo.length))
  }
  return linhas
}

export function trocaNoTexto(texto: string, trocar: string, por: string, todas = false) {
  if (!trocar) throw new Error('say the snippet to replace, as it is in the file')
  if (trocar === por) throw new Error('the new snippet is the same as the old one')
  let antigo = trocar
  let novo = por
  if (!texto.includes(antigo) && texto.includes('\r\n')) {
    antigo = trocar.replace(/\r?\n/g, '\r\n')
    novo = por.replace(/\r?\n/g, '\r\n')
  }
  const onde = linhasDe(texto, antigo)
  if (!onde.length)
    throw new Error(
      'the snippet is not in the file: copy it exactly as it is (spaces and line breaks), reading the file with ler_arquivo or finding it with buscar_no_codigo',
    )
  if (onde.length > 1 && !todas)
    throw new Error(
      `the snippet appears ${onde.length} times (lines ${onde.slice(0, 10).join(', ')}): include more surrounding lines to make it unique, or use todas to replace all`,
    )
  return {
    texto: todas ? texto.split(antigo).join(novo) : texto.replace(antigo, () => novo),
    trocas: onde.length,
    linhas: onde,
  }
}
