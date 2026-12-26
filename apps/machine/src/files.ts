import { existsSync, lstatSync, mkdirSync, symlinkSync } from 'node:fs'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { findFiles, type SearchOptions, searchInCode } from '@broto/types/code'
import { t } from './i18n'

export const MAX_FILE = 10 * 1024 * 1024
export const SHARED = 'compartilhada'

export function folderInside(folder: string, path: string) {
  const target = resolve(folder, path || '.')
  const rel = relative(folder, target)
  if (rel.startsWith('..') || resolve(folder, rel) !== target) throw new Error(t('files.outside'))
  return target
}

export function enableShared(root: string, agentFolder: string) {
  const common = join(root, SHARED)
  mkdirSync(common, { recursive: true })
  const link = join(agentFolder, SHARED)
  try {
    lstatSync(link)
    return
  } catch {}
  try {
    symlinkSync(common, link, process.platform === 'win32' ? 'junction' : 'dir')
  } catch {}
}

export type FileOrder =
  | { acao: 'listar'; caminho: string }
  | { acao: 'ler'; caminho: string }
  | { acao: 'escrever'; caminho: string; base64: string }
  | { acao: 'existe'; caminho: string }
  | ({ acao: 'buscar'; caminho: string } & SearchOptions)
  | { acao: 'achar'; caminho: string; padrao: string }

export async function file(folder: string, o: FileOrder) {
  const target = folderInside(folder, o.caminho)
  if (o.acao === 'existe') return { existe: existsSync(target) }
  if (o.acao === 'listar') {
    await mkdir(target, { recursive: true })
    const items = await readdir(target, { withFileTypes: true })
    return {
      itens: items.slice(0, 1000).map((i) => ({
        nome: i.name,
        pasta: i.isDirectory() || (i.isSymbolicLink() && existsSync(join(target, i.name, '.'))),
      })),
      total: items.length,
    }
  }
  if (o.acao === 'ler') {
    const info = await stat(target)
    if (!info.isFile()) throw new Error(t('files.notAFile'))
    if (info.size > MAX_FILE) throw new Error(t('files.tooBig'))
    const content = await readFile(target)
    return { base64: content.toString('base64'), tamanho: info.size }
  }
  if (o.acao === 'buscar') {
    const { acao: _, caminho: __, ...opcoes } = o
    return searchInCode(folder, target, opcoes)
  }
  if (o.acao === 'achar') return findFiles(folder, target, o.padrao)
  if (o.acao !== 'escrever') throw new Error(t('files.unknownOrder', { acao: (o as { acao: string }).acao }))
  const data = Buffer.from(o.base64, 'base64')
  if (data.length > MAX_FILE) throw new Error(t('files.tooBig'))
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, data)
  return { tamanho: data.length }
}
