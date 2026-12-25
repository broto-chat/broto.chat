import type { Order } from '@broto/types'
import {
  findFiles,
  type ResultFind,
  type SearchOptions,
  type SearchResult,
  searchInCode,
  showFind,
  showSearch,
  snippet,
  swapInText,
} from '@broto/types/code'
import { documentText } from '../documentProcess'
import { type Context, filesOf, inside, onAir, type Tool } from './common'

const READING_LIMIT = 20_000
const WAIT_FROM_MACHINE_MS = 60_000

const text = (v: unknown, defaultValue = '') => (typeof v === 'string' ? v : defaultValue)
const number = (v: unknown) => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined
}
const object = (props: Record<string, unknown>, required: string[]) => ({
  type: 'object',
  properties: props,
  required: required,
})
const str = (description: string) => ({ type: 'string', description: description })

function oldMachineWithoutSearch(error: unknown): never {
  const msg = (error as Error).message
  if (/desconhecida|base64|first argument/i.test(msg))
    throw new Error(
      'the program on your computer does not have this search yet (it updates when it restarts); for now, use rodar_comando with grep or find',
    )
  throw error
}

async function requestInMachine<T>(
  ctx: Context,
  order: { acao: 'buscar' | 'achar'; caminho: string } & Record<string, unknown>,
) {
  const m = ctx.maquina
  if (!m) throw new Error('no machine')
  await onAir(m, { sinal: ctx.sinal })
  inside(ctx.pasta, order.caminho)
  return m.central
    .request<T>(m.id, { tipo: 'arquivo', agente: ctx.agente.id, ...order } as Order, WAIT_FROM_MACHINE_MS)
    .catch(oldMachineWithoutSearch)
}

const folderSearch = (ctx: Context, path: string, options: SearchOptions) =>
  ctx.maquina
    ? requestInMachine<SearchResult>(ctx, { ...options, acao: 'buscar', caminho: path })
    : searchInCode(ctx.pasta, inside(ctx.pasta, path), options)

const findInFolder = (ctx: Context, path: string, defaultValue: string) =>
  ctx.maquina
    ? requestInMachine<ResultFind>(ctx, { acao: 'achar', caminho: path, padrao: defaultValue })
    : findFiles(ctx.pasta, inside(ctx.pasta, path), defaultValue)

export const CODE_ORDER = 13

export const codeTools: Tool[] = [
  {
    nome: 'ler_arquivo',
    grupo: 'arquivos',
    nivel: 'read',
    descricao:
      'Reads a file on your computer: text, or the text of a PDF, DOCX, XLSX or PPTX, and the list of what is in a ZIP. A large one comes in chunks: give de_linha and linhas (in text files, buscar_no_codigo finds the spot first).',
    parametros: object(
      {
        caminho: str('path relative to your folder'),
        de_linha: { type: 'number', description: 'the first line of the chunk (starts at 1)' },
        linhas: { type: 'number', description: 'how many lines to read, up to 2000' },
      },
      ['caminho'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.codigo.ler', { caminho: text(a.caminho) }),
    deFora: (a) => `file ${text(a.caminho)}`,
    async executa(ctx, a) {
      const path = text(a.caminho)
      const content = await documentText(path, await filesOf(ctx).ler(path))
      return snippet(content, READING_LIMIT, number(a.de_linha), number(a.linhas))
    },
  },
  {
    nome: 'buscar_no_codigo',
    grupo: 'arquivos',
    nivel: 'read',
    descricao:
      'Searches for text inside the files in your folder, like grep, and returns file, line and snippet. Use it before reading whole files. Skips hidden files, node_modules, build, binaries and files that look like keys or passwords.',
    parametros: object(
      {
        padrao: str('the text to search for, as written'),
        regex: { type: 'boolean', description: 'the pattern is a regular expression' },
        pasta: str('the folder or file to search in; your whole folder when omitted'),
        arquivos: str('only files with this name, like *.ts or src/**/*.tsx'),
        ignorar_maiusculas: { type: 'boolean' },
        contexto: { type: 'number', description: 'lines before and after each match, up to 5' },
        max: { type: 'number', description: 'how many matches, up to 200; default 100' },
      },
      ['padrao'],
    ),
    risco: () => 'low',
    titulo: (a, t) =>
      a.pasta
        ? t('titulo.codigo.buscarEm', { padrao: text(a.padrao), pasta: text(a.pasta) })
        : t('titulo.codigo.buscar', { padrao: text(a.padrao) }),
    deFora: (a) => `search for ${text(a.padrao)}`,
    async executa(ctx, a) {
      const defaultValue = text(a.padrao)
      const r = await folderSearch(ctx, text(a.pasta, '.'), {
        padrao: defaultValue,
        regex: a.regex === true,
        arquivos: text(a.arquivos) || undefined,
        ignorarMaiusculas: a.ignorar_maiusculas === true,
        contexto: number(a.contexto),
        max: number(a.max),
      })
      return showSearch(r, defaultValue)
    },
  },
  {
    nome: 'achar_arquivos',
    grupo: 'arquivos',
    nivel: 'read',
    descricao:
      'Finds files by name in all subfolders, like **/*.test.ts or src/**/Botao*. Cheaper than listing folder by folder.',
    parametros: object(
      {
        padrao: str('the name with * and **, like **/*.ts'),
        pasta: str('where to search; your whole folder when omitted'),
      },
      ['padrao'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.codigo.achar', { padrao: text(a.padrao) }),
    async executa(ctx, a) {
      return showFind(await findInFolder(ctx, text(a.pasta, '.'), text(a.padrao)))
    },
  },
  {
    nome: 'editar_arquivo',
    grupo: 'arquivos',
    nivel: 'write',
    descricao:
      'Replaces an exact snippet of a text file with another, without rewriting the rest. Use it to change part of a file; escrever_arquivo is for creating or replacing the whole file. The snippet must appear only once: include surrounding lines until it is unique.',
    parametros: object(
      {
        caminho: str('path relative to your folder'),
        trocar: str('the snippet as it is in the file, with spaces and line breaks'),
        por: str('the new snippet'),
        todas: { type: 'boolean', description: 'replaces every time the snippet appears' },
      },
      ['caminho', 'trocar', 'por'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.codigo.editar', { caminho: text(a.caminho) }),
    async executa(ctx, a) {
      const files = filesOf(ctx)
      const path = text(a.caminho)
      const current = (await files.ler(path)).toString('utf8')
      const r = swapInText(current, text(a.trocar), text(a.por), a.todas === true)
      await files.escrever(path, Buffer.from(r.texto, 'utf8'))
      return r.trocas === 1
        ? `Edited ${path} at line ${r.linhas[0]}.`
        : `Edited ${path}: ${r.trocas} replacements (lines ${r.linhas.slice(0, 10).join(', ')}).`
    },
  },
]
