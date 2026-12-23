export interface AnexoDaHabilidade {
  caminho: string
  conteudo: string
}

export const LIMITES_ANEXOS = { arquivos: 30, bytes: 100_000, total: 400_000, caminho: 200 }

const EXTENSOES_DE_TEXTO = new Set([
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

export function anexoAceito(caminho: string): boolean {
  if (!caminho || caminho.length > LIMITES_ANEXOS.caminho) return false
  if (caminho.startsWith('/') || caminho.includes('\\')) return false
  const partes = caminho.split('/')
  if (partes.some((p) => !p || p === '.' || p === '..' || p.startsWith('.'))) return false
  const nome = (partes[partes.length - 1] ?? '').toLowerCase()
  if (nome === 'skill.md') return false
  const ponto = nome.lastIndexOf('.')
  return ponto > 0 && EXTENSOES_DE_TEXTO.has(nome.slice(ponto + 1))
}

export function filtraAnexos(lista: AnexoDaHabilidade[]): {
  aceitos: AnexoDaHabilidade[]
  fora: { caminho: string; motivo: string }[]
} {
  const aceitos: AnexoDaHabilidade[] = []
  const fora: { caminho: string; motivo: string }[] = []
  const vistos = new Set<string>()
  const bytes = new TextEncoder()
  let total = 0
  for (const a of [...lista].sort((x, y) => x.caminho.localeCompare(y.caminho))) {
    const tamanho = bytes.encode(a.conteudo).length
    const motivo = !anexoAceito(a.caminho)
      ? 'only text files, on a path inside the skill folder'
      : vistos.has(a.caminho)
        ? 'duplicate'
        : a.conteudo.includes('\u0000')
          ? 'not text'
          : tamanho > LIMITES_ANEXOS.bytes
            ? `over ${LIMITES_ANEXOS.bytes / 1000} KB`
            : aceitos.length >= LIMITES_ANEXOS.arquivos
              ? `the skill already has ${LIMITES_ANEXOS.arquivos} files`
              : total + tamanho > LIMITES_ANEXOS.total
                ? `the files together are over ${LIMITES_ANEXOS.total / 1000} KB`
                : ''
    if (motivo) {
      fora.push({ caminho: a.caminho, motivo })
      continue
    }
    vistos.add(a.caminho)
    total += tamanho
    aceitos.push(a)
  }
  return { aceitos, fora }
}

export const pastaDaHabilidade = (nome: string) => `.habilidades/${nome}`
