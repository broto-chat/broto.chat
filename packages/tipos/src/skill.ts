import type { Habilidade } from './memoria'

export * from './anexosDaHabilidade'

export const nomeDeSkill = (n: string) =>
  n
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/^\/+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64)

const umaLinha = (t: string) => t.replace(/\s+/g, ' ').trim()
const aspas = (t: string) => `"${t.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

export function paraSkillMd(h: Pick<Habilidade, 'nome' | 'titulo' | 'descricao' | 'instrucao'>) {
  const descricao = umaLinha(h.descricao || h.titulo).slice(0, 1024)
  return [
    '---',
    `name: ${nomeDeSkill(h.nome)}`,
    `description: ${aspas(descricao)}`,
    '---',
    '',
    `# ${umaLinha(h.titulo)}`,
    '',
    h.instrucao.trim(),
    '',
  ].join('\n')
}

export interface SkillLida {
  nome: string
  titulo: string
  descricao: string
  instrucao: string
}

export function deSkillMd(texto: string): SkillLida {
  const t = texto.replace(/^﻿/, '').replace(/\r\n/g, '\n')
  const m = t.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/)
  const campos: Record<string, string> = {}
  let corpo = t
  if (m) {
    corpo = m[2] ?? ''
    for (const linha of (m[1] ?? '').split('\n')) {
      const c = linha.match(/^([A-Za-z_-]+):\s*(.*)$/)
      if (!c?.[1]) continue
      let v = (c[2] ?? '').trim()
      if (/^".*"$/.test(v)) v = v.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\')
      else if (/^'.*'$/.test(v)) v = v.slice(1, -1).replace(/''/g, "'")
      campos[c[1].toLowerCase()] = v
    }
  }
  corpo = corpo.trim()
  const h1 = corpo.match(/^#\s+(.+)\n?/)
  const titulo = umaLinha(h1?.[1] ?? campos.name ?? 'Habilidade importada').slice(0, 120)
  const instrucao = (h1 ? corpo.slice(h1[0].length) : corpo).trim()
  const nome = nomeDeSkill(campos.name ?? titulo)
  if (!nome) throw new Error('a skill não tem nome')
  if (!instrucao) throw new Error('a skill não tem instruções')
  return {
    nome: nome.slice(0, 60),
    titulo,
    descricao: umaLinha(campos.description ?? '').slice(0, 300),
    instrucao: instrucao.slice(0, 20_000),
  }
}
