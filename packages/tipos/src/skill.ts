import type { Skill } from './memory'

export * from './skillAttachments'

export const skillName = (n: string) =>
  n
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/^\/+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64)

const singleLine = (t: string) => t.replace(/\s+/g, ' ').trim()
const quotes = (t: string) => `"${t.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

export function forSkillMd(h: Pick<Skill, 'nome' | 'titulo' | 'descricao' | 'instrucao'>) {
  const description = singleLine(h.descricao || h.titulo).slice(0, 1024)
  return [
    '---',
    `name: ${skillName(h.nome)}`,
    `description: ${quotes(description)}`,
    '---',
    '',
    `# ${singleLine(h.titulo)}`,
    '',
    h.instrucao.trim(),
    '',
  ].join('\n')
}

export interface ReadSkill {
  nome: string
  titulo: string
  descricao: string
  instrucao: string
}

export function ofSkillMd(text: string): ReadSkill {
  const t = text.replace(/^﻿/, '').replace(/\r\n/g, '\n')
  const m = t.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/)
  const fields: Record<string, string> = {}
  let body = t
  if (m) {
    body = m[2] ?? ''
    for (const line of (m[1] ?? '').split('\n')) {
      const c = line.match(/^([A-Za-z_-]+):\s*(.*)$/)
      if (!c?.[1]) continue
      let v = (c[2] ?? '').trim()
      if (/^".*"$/.test(v)) v = v.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\')
      else if (/^'.*'$/.test(v)) v = v.slice(1, -1).replace(/''/g, "'")
      fields[c[1].toLowerCase()] = v
    }
  }
  body = body.trim()
  const h1 = body.match(/^#\s+(.+)\n?/)
  const title = singleLine(h1?.[1] ?? fields.name ?? 'Imported skill').slice(0, 120)
  const instruction = (h1 ? body.slice(h1[0].length) : body).trim()
  const name = skillName(fields.name ?? title)
  if (!name) throw new Error('the skill has no name')
  if (!instruction) throw new Error('the skill has no instructions')
  return {
    nome: name.slice(0, 60),
    titulo: title,
    descricao: singleLine(fields.description ?? '').slice(0, 300),
    instrucao: instruction.slice(0, 20_000),
  }
}
