import type { Id } from './id'

export interface Anexo {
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

export const caminhoRecebido = (a: { id: Id; nome: string }) => `recebidos/${a.id.slice(-6)}-${a.nome}`

export const caminhoEntregaRecebida = (e: { entregaId: Id; titulo: string; formato: string }) => {
  const limpo = e.titulo
    .slice(0, 200)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w.-]+/g, '-')
  let ini = 0
  let fim = limpo.length
  while (ini < fim && limpo[ini] === '-') ini++
  while (fim > ini && limpo[fim - 1] === '-') fim--
  const nome = limpo.slice(ini, fim).slice(0, 60) || 'entrega'
  const formato = e.formato.replace(/[^\w]/g, '').slice(0, 10) || 'bin'
  return `recebidos/${e.entregaId.slice(-6)}-${nome}${nome.toLowerCase().endsWith(`.${formato.toLowerCase()}`) ? '' : `.${formato}`}`
}

export function tamanhoLegivel(b: number) {
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`
  return `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}

export const FORMATOS_BINARIOS = new Set([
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

export function pareceTexto(bytes: Uint8Array) {
  const amostra = bytes.subarray(0, 4096)
  if (amostra.includes(0)) return false
  let controle = 0
  for (const b of amostra) if (b < 32 && b !== 9 && b !== 10 && b !== 13 && b !== 12) controle++
  if (controle > amostra.length * 0.05) return false
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(amostra.subarray(0, Math.max(0, amostra.length - 3)))
    return true
  } catch {
    return false
  }
}

export function resumoEstragado(t: string) {
  for (const ch of t) {
    const c = ch.codePointAt(0) ?? 0
    if (c === 0xfffd || (c < 32 && c !== 9 && c !== 10 && c !== 13) || (c >= 0x7f && c <= 0x9f)) return true
  }
  return false
}

export function resumoDeArquivo(formato: string, bytes: Uint8Array, tamanho: number) {
  if (FORMATOS_BINARIOS.has(formato.toLowerCase()) || !pareceTexto(bytes)) return tamanhoLegivel(tamanho)
  return new TextDecoder().decode(bytes.subarray(0, 2048)).replace(/\s+/g, ' ').trim().slice(0, 140)
}
