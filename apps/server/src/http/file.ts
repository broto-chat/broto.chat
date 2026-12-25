import { looksLikeText } from '@broto/types'

export function attachmentName(raw: string) {
  const base = raw.split(/[\\/]/).pop() ?? ''
  const clean = [...base]
    .filter((ch) => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) !== 127 && !'<>:"|?*'.includes(ch))
    .join('')
    .replace(/^\.+/, '')
    .trim()
  if (!clean) return ''
  if (clean.length <= 120) return clean
  const ext = clean.match(/\.[a-z0-9]{1,8}$/i)?.[0] ?? ''
  return clean.slice(0, 120 - ext.length) + ext
}

export function attachmentType(spoken: string, name: string) {
  const t = spoken.trim().toLowerCase()
  if (/^[a-z]+\/[a-z0-9.+-]+$/.test(t)) return t
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  const byExt: Record<string, string> = {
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
  return byExt[ext] ?? 'application/octet-stream'
}

const FILE_TYPES: Record<string, string> = {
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

export function fileHeaders(path: string, content: Uint8Array, title?: string) {
  const base = path.split(/[\\/]/).pop() ?? 'arquivo'
  const ext = base.includes('.') ? (base.split('.').pop()?.toLowerCase() ?? '') : ''
  const type =
    FILE_TYPES[ext] ?? (looksLikeText(content) ? 'text/plain; charset=utf-8' : 'application/octet-stream')
  const data = title ? attachmentName(title) : ''
  const name = !data ? base : ext && !data.toLowerCase().endsWith(`.${ext}`) ? `${data}.${ext}` : data
  const doOpen =
    /^(text|image|video|audio)\//.test(type) || type === 'application/pdf' || type === 'application/json'
  return {
    'content-type': type,
    'content-disposition': `${doOpen ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
    'x-content-type-options': 'nosniff',
  }
}
