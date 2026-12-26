import { subagentAccesses } from './claudeCodeSubagent'
import { acceptedAttachment, filterAttachments } from './skillAttachments'
import { TEAM_FORMAT, type TeamPackage } from './teamPackage'

export * from './claudeCodeSubagent'

export interface ProjectFile {
  caminho: string
  conteudo: string
}

export const MAX_PATH = 300

export function claudeCodePath(c: string): boolean {
  if (c.length > MAX_PATH) return false
  const sec = c.split('/')
  const last = (sec[sec.length - 1] ?? '').toLowerCase()
  if (sec.length === 1 && last === 'claude.md') return true
  if (sec.length === 1 && last === '.mcp.json') return true
  for (let i = 0; i < sec.length - 1; i++) {
    if (sec[i]?.toLowerCase() !== '.claude') continue
    const type = sec[i + 1]?.toLowerCase()
    const rest = sec.length - i - 2
    if (type === 'agents' && rest === 1 && last.length > 3 && last.endsWith('.md')) return true
    if (type === 'skills' && rest >= 2 && sec[i + 2])
      return last === 'skill.md' ? rest === 2 : acceptedAttachment(sec.slice(i + 3).join('/'))
    if (type === 'commands' && rest >= 1 && last.length > 3 && last.endsWith('.md')) return true
    if (type === 'settings.json' && rest === 0) return true
  }
  return false
}

const MAX_FILE = 60_000

export function frontmatter(text: string): { campos: Record<string, string>; corpo: string } {
  const t = text.replace(/^﻿/, '').replace(/\r\n/g, '\n')
  const m = t.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/)
  if (!m) return { campos: {}, corpo: t.trim() }
  const fields: Record<string, string> = {}
  for (const line of (m[1] ?? '').split('\n')) {
    const c = line.match(/^([A-Za-z_-]+):\s*(.*)$/)
    if (!c?.[1]) continue
    let v = (c[2] ?? '').trim()
    if (/^".*"$/.test(v)) v = v.slice(1, -1).replace(/\\"/g, '"')
    else if (/^'.*'$/.test(v)) v = v.slice(1, -1).replace(/''/g, "'")
    fields[c[1].toLowerCase()] = v
  }
  return { campos: fields, corpo: (m[2] ?? '').trim() }
}

const singleLine = (t: string) => t.replace(/\s+/g, ' ').trim()
const base = (c: string) => (c.split('/').pop() ?? c).replace(/\.md$/i, '')

export function agentName(n: string) {
  const clean = n.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  return (clean.charAt(0).toUpperCase() + clean.slice(1)).slice(0, 60) || 'Agente'
}

const quotes = (t: string) => `"${t.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

export function claudeCodePackage(files: ProjectFile[], origin: { ref: string; nome: string }): TeamPackage {
  const bundle: TeamPackage = {
    formato: TEAM_FORMAT,
    versao: 1,
    origem: { app: 'claude-code', ref: origin.ref.slice(0, 500), nome: origin.nome.slice(0, 200) },
    agentes: [],
    habilidades: [],
    canais: [],
    rotinas: [],
    memorias: [],
    deFora: [],
  }
  const sorted = [...files]
    .map((a) => ({ caminho: a.caminho.replace(/\\/g, '/').replace(/^\.?\//, ''), conteudo: a.conteudo }))
    .filter((a) => claudeCodePath(a.caminho))
    .sort((a, b) => a.caminho.localeCompare(b.caminho))
  const tools = new Set<string>()
  const apps = new Set<string>()
  const models = new Set<string>()
  for (const a of sorted) {
    const text = a.conteudo.slice(0, MAX_FILE)
    if (/\.claude\/agents\//i.test(a.caminho)) {
      const { campos, corpo } = frontmatter(text)
      if (!corpo) continue
      const name = agentName(campos.name || base(a.caminho))
      const translated = subagentAccesses(campos.tools)
      for (const f of translated.semEquivalente) tools.add(`${name} (${f})`)
      for (const x of translated.apps) apps.add(x)
      const model = campos.model && campos.model !== 'inherit' ? campos.model : null
      if (model) models.add(`${name} (${model})`)
      bundle.agentes.push({
        chave: a.caminho,
        nome: name,
        acessos: translated.acessos,
        ...(model ? { modelo: model } : {}),
        funcao: singleLine(campos.description ?? '').slice(0, 200),
        instrucoes: corpo,
        habilidades: [],
      })
    } else if (/SKILL\.md$/i.test(a.caminho)) {
      if (!frontmatter(text).corpo) continue
      const folder = a.caminho.slice(0, -'SKILL.md'.length)
      const { aceitos } = filterAttachments(
        sorted
          .filter((x) => x.caminho.startsWith(folder) && x.caminho !== a.caminho)
          .map((x) => ({ caminho: x.caminho.slice(folder.length), conteudo: x.conteudo })),
      )
      bundle.habilidades.push({
        chave: a.caminho,
        markdown: text,
        ...(aceitos.length ? { anexos: aceitos } : {}),
      })
    } else if (/\.claude\/commands\//i.test(a.caminho)) {
      const { campos, corpo } = frontmatter(text)
      if (!corpo) continue
      const name = a.caminho
        .replace(/^.*\.claude\/commands\//i, '')
        .replace(/\.md$/i, '')
        .replace(/\//g, '-')
      const description = singleLine(campos.description ?? corpo.split('\n')[0] ?? '').slice(0, 300)
      bundle.habilidades.push({
        chave: a.caminho,
        markdown: `---\nname: ${name}\ndescription: ${quotes(description)}\n---\n\n${corpo.replace(/\$ARGUMENTS/g, '(o que a pessoa pediu)')}\n`,
      })
    } else if (/^CLAUDE\.md$/i.test(a.caminho)) {
      if (text.trim())
        bundle.memorias.push({
          chave: a.caminho,
          agente: null,
          titulo: `Projeto ${origin.nome || ''}`.trim(),
          texto: text,
          sempre: true,
        })
    } else if (/\.mcp\.json$/i.test(a.caminho)) {
      let names: string[] = []
      try {
        const j = JSON.parse(text) as { mcpServers?: Record<string, unknown> }
        names = Object.keys(j.mcpServers ?? {})
      } catch {}
      if (names.length)
        bundle.deFora.push({
          tipo: 'app',
          rotulo: names.slice(0, 10).join(', '),
          motivo: 'teamExport.cc.mcpServers',
        })
    } else if (/settings\.json$/i.test(a.caminho)) {
      bundle.deFora.push({
        tipo: 'ajuste',
        rotulo: 'teamExport.cc.settingsLabel',
        motivo: 'teamExport.cc.settings',
      })
    }
  }
  if (tools.size)
    bundle.deFora.push({
      tipo: 'ferramentas',
      rotulo: [...tools].slice(0, 10).join(', '),
      motivo: 'teamExport.cc.tools',
    })
  if (apps.size)
    bundle.deFora.push({
      tipo: 'app',
      rotulo: [...apps].slice(0, 10).join(', '),
      motivo: 'teamExport.cc.apps',
    })
  if (models.size)
    bundle.deFora.push({
      tipo: 'modelo',
      rotulo: [...models].slice(0, 10).join(', '),
      motivo: 'teamExport.cc.models',
    })
  return bundle
}
