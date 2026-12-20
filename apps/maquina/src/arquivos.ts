import { existsSync, lstatSync, mkdirSync, symlinkSync } from 'node:fs'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { acharArquivos, buscarNoCodigo, type OpcoesBusca } from '@broto/tipos/codigo'

export const MAX_ARQUIVO = 10 * 1024 * 1024
export const COMPARTILHADA = 'compartilhada'

export function dentroDaPasta(pasta: string, caminho: string) {
  const alvo = resolve(pasta, caminho || '.')
  const rel = relative(pasta, alvo)
  if (rel.startsWith('..') || resolve(pasta, rel) !== alvo) throw new Error('caminho fora da pasta do agente')
  return alvo
}

export function ligaCompartilhada(raiz: string, pastaDoAgente: string) {
  const comum = join(raiz, COMPARTILHADA)
  mkdirSync(comum, { recursive: true })
  const link = join(pastaDoAgente, COMPARTILHADA)
  try {
    lstatSync(link)
    return
  } catch {}
  try {
    symlinkSync(comum, link, process.platform === 'win32' ? 'junction' : 'dir')
  } catch {}
}

export type OrdemArquivo =
  | { acao: 'listar'; caminho: string }
  | { acao: 'ler'; caminho: string }
  | { acao: 'escrever'; caminho: string; base64: string }
  | { acao: 'existe'; caminho: string }
  | ({ acao: 'buscar'; caminho: string } & OpcoesBusca)
  | { acao: 'achar'; caminho: string; padrao: string }

export async function arquivo(pasta: string, o: OrdemArquivo) {
  const alvo = dentroDaPasta(pasta, o.caminho)
  if (o.acao === 'existe') return { existe: existsSync(alvo) }
  if (o.acao === 'listar') {
    await mkdir(alvo, { recursive: true })
    const itens = await readdir(alvo, { withFileTypes: true })
    return {
      itens: itens.slice(0, 1000).map((i) => ({
        nome: i.name,
        pasta: i.isDirectory() || (i.isSymbolicLink() && existsSync(join(alvo, i.name, '.'))),
      })),
      total: itens.length,
    }
  }
  if (o.acao === 'ler') {
    const info = await stat(alvo)
    if (!info.isFile()) throw new Error('não é um arquivo')
    if (info.size > MAX_ARQUIVO) throw new Error('arquivo maior que 10 MB')
    return { base64: (await readFile(alvo)).toString('base64'), tamanho: info.size }
  }
  if (o.acao === 'buscar') {
    const { acao: _, caminho: __, ...opcoes } = o
    return buscarNoCodigo(pasta, alvo, opcoes)
  }
  if (o.acao === 'achar') return acharArquivos(pasta, alvo, o.padrao)
  if (o.acao !== 'escrever') throw new Error(`ordem de arquivo desconhecida: ${(o as { acao: string }).acao}`)
  const dados = Buffer.from(o.base64, 'base64')
  if (dados.length > MAX_ARQUIVO) throw new Error('arquivo maior que 10 MB')
  await mkdir(dirname(alvo), { recursive: true })
  await writeFile(alvo, dados)
  return { tamanho: dados.length }
}
