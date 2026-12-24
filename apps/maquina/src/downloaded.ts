import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { t } from './i18n'

export const MAX_DOWNLOADED = 10 * 1024 * 1024

export const downloadedFolder = (agentFolder: string) => join(agentFolder, 'Downloads')

const halfway = (name: string) => /\.(crdownload|part|download|tmp)$/i.test(name)

export interface Downloaded {
  nome: string
  tamanho: number
  em: number
}

export function downloadedList(agentFolder: string): Downloaded[] {
  const dir = downloadedFolder(agentFolder)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((n) => !n.startsWith('.') && !halfway(n))
    .flatMap((name) => {
      try {
        const s = statSync(join(dir, name))
        return s.isFile() ? [{ nome: name, tamanho: s.size, em: Math.round(s.mtimeMs) }] : []
      } catch {
        return []
      }
    })
    .sort((a, b) => b.em - a.em)
    .slice(0, 50)
}

export function readDownloaded(agentFolder: string, name: string): Downloaded & { base64: string } {
  if (!name || basename(name) !== name || name.startsWith('.') || name.includes('\0'))
    throw new Error(t('downloads.invalidName'))
  if (halfway(name)) throw new Error(t('downloads.unfinished'))
  const path = join(downloadedFolder(agentFolder), name)
  let s: ReturnType<typeof statSync>
  try {
    s = statSync(path)
  } catch {
    throw new Error(t('downloads.notFound', { nome: name }))
  }
  if (!s.isFile()) throw new Error(t('downloads.notAFile', { nome: name }))
  if (s.size > MAX_DOWNLOADED)
    throw new Error(t('downloads.tooBig', { nome: name, mb: Math.round(s.size / 1024 / 1024) }))
  return {
    nome: name,
    tamanho: s.size,
    em: Math.round(s.mtimeMs),
    base64: readFileSync(path).toString('base64'),
  }
}

export function prepareDownloads(profile: string, agentFolder: string) {
  const dir = downloadedFolder(agentFolder)
  mkdirSync(dir, { recursive: true })
  const folder = join(profile, 'Default')
  mkdirSync(folder, { recursive: true })
  const file = join(folder, 'Preferences')
  let preferences: Record<string, unknown> = {}
  try {
    preferences = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  } catch {}
  const download = (preferences.download as Record<string, unknown> | undefined) ?? {}
  preferences.download = {
    ...download,
    default_directory: dir,
    prompt_for_download: false,
    directory_upgrade: true,
  }
  writeFileSync(file, JSON.stringify(preferences))
}
