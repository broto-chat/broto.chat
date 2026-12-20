import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

export const MAX_BAIXADO = 10 * 1024 * 1024

export const pastaBaixados = (pastaAgente: string) => join(pastaAgente, 'Downloads')

const pelaMetade = (nome: string) => /\.(crdownload|part|download|tmp)$/i.test(nome)

export interface Baixado {
  nome: string
  tamanho: number
  em: number
}

export function listaBaixados(pastaAgente: string): Baixado[] {
  const dir = pastaBaixados(pastaAgente)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((n) => !n.startsWith('.') && !pelaMetade(n))
    .flatMap((nome) => {
      try {
        const s = statSync(join(dir, nome))
        return s.isFile() ? [{ nome, tamanho: s.size, em: Math.round(s.mtimeMs) }] : []
      } catch {
        return []
      }
    })
    .sort((a, b) => b.em - a.em)
    .slice(0, 50)
}

export function leBaixado(pastaAgente: string, nome: string): Baixado & { base64: string } {
  if (!nome || basename(nome) !== nome || nome.startsWith('.') || nome.includes('\0'))
    throw new Error('nome de arquivo inválido: use o nome que aparece em navegador_baixados')
  if (pelaMetade(nome)) throw new Error('esse download ainda não terminou')
  const caminho = join(pastaBaixados(pastaAgente), nome)
  let s: ReturnType<typeof statSync>
  try {
    s = statSync(caminho)
  } catch {
    throw new Error(`não achei "${nome}" nos downloads`)
  }
  if (!s.isFile()) throw new Error(`"${nome}" não é um arquivo`)
  if (s.size > MAX_BAIXADO)
    throw new Error(`"${nome}" tem ${Math.round(s.size / 1024 / 1024)} MB; o limite para entregar é 10 MB`)
  return {
    nome,
    tamanho: s.size,
    em: Math.round(s.mtimeMs),
    base64: readFileSync(caminho).toString('base64'),
  }
}

export function preparaDownloads(perfil: string, pastaAgente: string) {
  const dir = pastaBaixados(pastaAgente)
  mkdirSync(dir, { recursive: true })
  const pasta = join(perfil, 'Default')
  mkdirSync(pasta, { recursive: true })
  const arq = join(pasta, 'Preferences')
  let prefs: Record<string, unknown> = {}
  try {
    prefs = JSON.parse(readFileSync(arq, 'utf8')) as Record<string, unknown>
  } catch {}
  const download = (prefs.download as Record<string, unknown> | undefined) ?? {}
  prefs.download = {
    ...download,
    default_directory: dir,
    prompt_for_download: false,
    directory_upgrade: true,
  }
  writeFileSync(arq, JSON.stringify(prefs))
}
