import { looksLikeText } from '@broto/tipos'

export function nomeDeAnexo(bruto: string) {
  const base = bruto.split(/[\\/]/).pop() ?? ''
  const limpo = [...base]
    .filter((ch) => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) !== 127 && !'<>:"|?*'.includes(ch))
    .join('')
    .replace(/^\.+/, '')
    .trim()
  if (!limpo) return ''
  if (limpo.length <= 120) return limpo
  const ext = limpo.match(/\.[a-z0-9]{1,8}$/i)?.[0] ?? ''
  return limpo.slice(0, 120 - ext.length) + ext
}

export function tipoDeAnexo(dito: string, nome: string) {
  const t = dito.trim().toLowerCase()
  if (/^[a-z]+\/[a-z0-9.+-]+$/.test(t)) return t
  const ext = nome.split('.').pop()?.toLowerCase() ?? ''
  const porExt: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    pdf: 'application/pdf',
    txt: 'text/plain',
    md: 'text/markdown',
    csv: 'text/csv',
    json: 'application/json',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }
  return porExt[ext] ?? 'application/octet-stream'
}

const TIPOS_DE_ARQUIVO: Record<string, string> = {
  md: 'text/markdown; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  log: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  json: 'application/json',
  html: 'text/plain; charset=utf-8',
  svg: 'text/plain; charset=utf-8',
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  webm: 'video/webm',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  zip: 'application/zip',
  gz: 'application/gzip',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}

export function cabecalhosDeArquivo(caminho: string, conteudo: Uint8Array, titulo?: string) {
  const base = caminho.split(/[\\/]/).pop() ?? 'arquivo'
  const ext = base.includes('.') ? (base.split('.').pop()?.toLowerCase() ?? '') : ''
  const tipo =
    TIPOS_DE_ARQUIVO[ext] ??
    (looksLikeText(conteudo) ? 'text/plain; charset=utf-8' : 'application/octet-stream')
  const dado = titulo ? nomeDeAnexo(titulo) : ''
  const nome = !dado ? base : ext && !dado.toLowerCase().endsWith(`.${ext}`) ? `${dado}.${ext}` : dado
  const abre =
    /^(text|image|video|audio)\//.test(tipo) || tipo === 'application/pdf' || tipo === 'application/json'
  return {
    'content-type': tipo,
    'content-disposition': `${abre ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(nome)}`,
    'x-content-type-options': 'nosniff',
  }
}
