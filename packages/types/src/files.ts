import type { Id } from './id'

export interface Attachment {
  id: Id
  workspaceId: Id
  conversaId: Id
  pessoaId: Id
  mensagemId: Id | null
  nome: string
  mime: string
  tamanho: number
  criadoEm: number
}

export const receivedPath = (a: { id: Id; nome: string }) => `recebidos/${a.id.slice(-6)}-${a.nome}`

export const receivedDeliveryPath = (e: { entregaId: Id; titulo: string; formato: string }) => {
  const clean = e.titulo
    .slice(0, 200)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w.-]+/g, '-')
  let ini = 0
  let end = clean.length
  while (ini < end && clean[ini] === '-') ini++
  while (end > ini && clean[end - 1] === '-') end--
  const name = clean.slice(ini, end).slice(0, 60) || 'entrega'
  const format = e.formato.replace(/[^\w]/g, '').slice(0, 10) || 'bin'
  return `recebidos/${e.entregaId.slice(-6)}-${name}${name.toLowerCase().endsWith(`.${format.toLowerCase()}`) ? '' : `.${format}`}`
}

export function readableSize(b: number, language: 'en' | 'pt-BR' = 'pt-BR') {
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`
  const megabytes = (b / 1024 / 1024).toFixed(1)
  return `${language === 'en' ? megabytes : megabytes.replace('.', ',')} MB`
}

export const BINARY_FORMATS = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'bmp',
  'ico',
  'heic',
  'avif',
  'tif',
  'tiff',
  'webm',
  'mp4',
  'mov',
  'm4v',
  'mkv',
  'avi',
  'mp3',
  'wav',
  'ogg',
  'oga',
  'm4a',
  'flac',
  'opus',
  'zip',
  'gz',
  'tgz',
  'tar',
  'bz2',
  'xz',
  '7z',
  'rar',
  'zst',
  'pdf',
  'xlsx',
  'xls',
  'docx',
  'doc',
  'pptx',
  'ppt',
  'odt',
  'ods',
  'odp',
  'epub',
  'bin',
  'exe',
  'dmg',
  'pkg',
  'deb',
  'rpm',
  'apk',
  'ipa',
  'so',
  'dylib',
  'dll',
  'wasm',
  'class',
  'jar',
  'sqlite',
  'db',
  'woff',
  'woff2',
  'ttf',
  'otf',
  'psd',
  'sketch',
  'fig',
])

export function looksLikeText(bytes: Uint8Array) {
  const sample = bytes.subarray(0, 4096)
  if (sample.includes(0)) return false
  let control = 0
  for (const b of sample) if (b < 32 && b !== 9 && b !== 10 && b !== 13 && b !== 12) control++
  if (control > sample.length * 0.05) return false
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(sample.subarray(0, Math.max(0, sample.length - 3)))
    return true
  } catch {
    return false
  }
}

export function brokenSummary(t: string) {
  for (const ch of t) {
    const c = ch.codePointAt(0) ?? 0
    if (c === 0xfffd || (c < 32 && c !== 9 && c !== 10 && c !== 13) || (c >= 0x7f && c <= 0x9f)) return true
  }
  return false
}

export function fileSummary(format: string, bytes: Uint8Array, size: number) {
  if (BINARY_FORMATS.has(format.toLowerCase()) || !looksLikeText(bytes)) return readableSize(size)
  return new TextDecoder().decode(bytes.subarray(0, 2048)).replace(/\s+/g, ' ').trim().slice(0, 140)
}
