import type { Ordem } from '@broto/tipos'
import {
  acharArquivos,
  buscarNoCodigo,
  mostraAchar,
  mostraBusca,
  type OpcoesBusca,
  type ResultadoAchar,
  type ResultadoBusca,
  trecho,
  trocaNoTexto,
} from '@broto/tipos/codigo'
import { arquivosDe, type Contexto, dentro, type Ferramenta } from './comum'

const LIMITE_DE_LEITURA = 20_000
const ESPERA_DA_MAQUINA_MS = 60_000

const texto = (v: unknown, padrao = '') => (typeof v === 'string' ? v : padrao)
const numero = (v: unknown) => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined
}
const objeto = (props: Record<string, unknown>, obrigatorios: string[]) => ({
  type: 'object',
  properties: props,
  required: obrigatorios,
})
const str = (descricao: string) => ({ type: 'string', description: descricao })

function semBuscaNaMaquinaAntiga(erro: unknown): never {
  const msg = (erro as Error).message
  if (/desconhecida|base64|first argument/i.test(msg))
    throw new Error(
      'the program on your computer does not have this search yet (it updates when it restarts); for now, use rodar_comando with grep or find',
    )
  throw erro
}

function pedeNaMaquina<T>(
  ctx: Contexto,
  ordem: { acao: 'buscar' | 'achar'; caminho: string } & Record<string, unknown>,
) {
  const m = ctx.maquina
  if (!m) throw new Error('no machine')
  if (!m.central.ligada(m.id)) throw new Error('your machine is off right now')
  dentro(ctx.pasta, ordem.caminho)
  return m.central
    .pede<T>(m.id, { tipo: 'arquivo', agente: ctx.agente.id, ...ordem } as Ordem, ESPERA_DA_MAQUINA_MS)
    .catch(semBuscaNaMaquinaAntiga)
}

const buscaNaPasta = (ctx: Contexto, caminho: string, opcoes: OpcoesBusca) =>
  ctx.maquina
    ? pedeNaMaquina<ResultadoBusca>(ctx, { ...opcoes, acao: 'buscar', caminho })
    : buscarNoCodigo(ctx.pasta, dentro(ctx.pasta, caminho), opcoes)

const achaNaPasta = (ctx: Contexto, caminho: string, padrao: string) =>
  ctx.maquina
    ? pedeNaMaquina<ResultadoAchar>(ctx, { acao: 'achar', caminho, padrao })
    : acharArquivos(ctx.pasta, dentro(ctx.pasta, caminho), padrao)

export const ORDEM = 13

export const ferramentas: Ferramenta[] = [
  {
    nome: 'ler_arquivo',
    grupo: 'arquivos',
    nivel: 'ler',
    descricao:
      'Reads a text file on your computer. A large file comes in chunks: give de_linha and linhas, or find the spot first with buscar_no_codigo.',
    parametros: objeto(
      {
        caminho: str('path relative to your folder'),
        de_linha: { type: 'number', description: 'the first line of the chunk (starts at 1)' },
        linhas: { type: 'number', description: 'how many lines to read, up to 2000' },
      },
      ['caminho'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Read ${texto(a.caminho)}`,
    deFora: (a) => `file ${texto(a.caminho)}`,
    async executa(ctx, a) {
      const conteudo = (await arquivosDe(ctx).ler(texto(a.caminho))).toString('utf8')
      return trecho(conteudo, LIMITE_DE_LEITURA, numero(a.de_linha), numero(a.linhas))
    },
  },
  {
    nome: 'buscar_no_codigo',
    grupo: 'arquivos',
    nivel: 'ler',
    descricao:
      'Searches for text inside the files in your folder, like grep, and returns file, line and snippet. Use it before reading whole files. Skips hidden files, node_modules, build, binaries and files that look like keys or passwords.',
    parametros: objeto(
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
    risco: () => 'baixo',
    titulo: (a) => `Search "${texto(a.padrao)}"${a.pasta ? ` in ${texto(a.pasta)}` : ''}`,
    deFora: (a) => `search for ${texto(a.padrao)}`,
    async executa(ctx, a) {
      const padrao = texto(a.padrao)
      const r = await buscaNaPasta(ctx, texto(a.pasta, '.'), {
        padrao,
        regex: a.regex === true,
        arquivos: texto(a.arquivos) || undefined,
        ignorarMaiusculas: a.ignorar_maiusculas === true,
        contexto: numero(a.contexto),
        max: numero(a.max),
      })
      return mostraBusca(r, padrao)
    },
  },
  {
    nome: 'achar_arquivos',
    grupo: 'arquivos',
    nivel: 'ler',
    descricao:
      'Finds files by name in all subfolders, like **/*.test.ts or src/**/Botao*. Cheaper than listing folder by folder.',
    parametros: objeto(
      {
        padrao: str('the name with * and **, like **/*.ts'),
        pasta: str('where to search; your whole folder when omitted'),
      },
      ['padrao'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Find ${texto(a.padrao)}`,
    async executa(ctx, a) {
      return mostraAchar(await achaNaPasta(ctx, texto(a.pasta, '.'), texto(a.padrao)))
    },
  },
  {
    nome: 'editar_arquivo',
    grupo: 'arquivos',
    nivel: 'escrever',
    descricao:
      'Replaces an exact snippet of a text file with another, without rewriting the rest. Use it to change part of a file; escrever_arquivo is for creating or replacing the whole file. The snippet must appear only once: include surrounding lines until it is unique.',
    parametros: objeto(
      {
        caminho: str('path relative to your folder'),
        trocar: str('the snippet as it is in the file, with spaces and line breaks'),
        por: str('the new snippet'),
        todas: { type: 'boolean', description: 'replaces every time the snippet appears' },
      },
      ['caminho', 'trocar', 'por'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `Edit ${texto(a.caminho)}`,
    async executa(ctx, a) {
      const arquivos = arquivosDe(ctx)
      const caminho = texto(a.caminho)
      const atual = (await arquivos.ler(caminho)).toString('utf8')
      const r = trocaNoTexto(atual, texto(a.trocar), texto(a.por), a.todas === true)
      await arquivos.escrever(caminho, Buffer.from(r.texto, 'utf8'))
      return r.trocas === 1
        ? `Edited ${caminho} at line ${r.linhas[0]}.`
        : `Edited ${caminho}: ${r.trocas} replacements (lines ${r.linhas.slice(0, 10).join(', ')}).`
    },
  },
]
