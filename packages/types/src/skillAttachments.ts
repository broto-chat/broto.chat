export interface SkillAttachment {
  caminho: string
  conteudo: string
}

export const ATTACHMENT_LIMITS = { arquivos: 30, bytes: 100_000, total: 400_000, caminho: 200 }

const TEXT_EXTENSIONS = new Set([
  'md',
  'txt',
  'sh',
  'bash',
  'py',
  'js',
  'mjs',
  'cjs',
  'ts',
  'json',
  'yaml',
  'yml',
  'toml',
  'sql',
  'rb',
  'go',
  'rs',
  'html',
  'css',
  'csv',
  'xml',
  'tpl',
  'j2',
])

export function acceptedAttachment(path: string): boolean {
  if (!path || path.length > ATTACHMENT_LIMITS.caminho) return false
  if (path.startsWith('/') || path.includes('\\')) return false
  const parts = path.split('/')
  if (parts.some((p) => !p || p === '.' || p === '..' || p.startsWith('.'))) return false
  const name = (parts[parts.length - 1] ?? '').toLowerCase()
  if (name === 'skill.md') return false
  const point = name.lastIndexOf('.')
  return point > 0 && TEXT_EXTENSIONS.has(name.slice(point + 1))
}

export function filterAttachments(list: SkillAttachment[]): {
  aceitos: SkillAttachment[]
  fora: { caminho: string; motivo: string }[]
} {
  const accepted: SkillAttachment[] = []
  const outside: { caminho: string; motivo: string }[] = []
  const seen = new Set<string>()
  const bytes = new TextEncoder()
  let total = 0
  for (const a of [...list].sort((x, y) => x.caminho.localeCompare(y.caminho))) {
    const size = bytes.encode(a.conteudo).length
    const reason = !acceptedAttachment(a.caminho)
      ? 'only text files, on a path inside the skill folder'
      : seen.has(a.caminho)
        ? 'duplicate'
        : a.conteudo.includes('\u0000')
          ? 'not text'
          : size > ATTACHMENT_LIMITS.bytes
            ? `over ${ATTACHMENT_LIMITS.bytes / 1000} KB`
            : accepted.length >= ATTACHMENT_LIMITS.arquivos
              ? `the skill already has ${ATTACHMENT_LIMITS.arquivos} files`
              : total + size > ATTACHMENT_LIMITS.total
                ? `the files together are over ${ATTACHMENT_LIMITS.total / 1000} KB`
                : ''
    if (reason) {
      outside.push({ caminho: a.caminho, motivo: reason })
      continue
    }
    seen.add(a.caminho)
    total += size
    accepted.push(a)
  }
  return { aceitos: accepted, fora: outside }
}

export const skillFolder = (name: string) => `.habilidades/${name}`
