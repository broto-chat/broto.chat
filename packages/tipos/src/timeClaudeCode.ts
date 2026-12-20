import { anexoAceito, filtraAnexos } from './anexosDaHabilidade'
import { acessosDoSubagente } from './subagenteDoClaudeCode'
import { FORMATO_TIME, type PacoteDeTime } from './time'

export * from './subagenteDoClaudeCode'

export interface ArquivoDoProjeto {
  caminho: string
  conteudo: string
}

export const MAX_CAMINHO = 300

export function caminhoDoClaudeCode(c: string): boolean {
  if (c.length > MAX_CAMINHO) return false
  const seg = c.split('/')
  const ultimo = (seg[seg.length - 1] ?? '').toLowerCase()
  if (seg.length === 1 && ultimo === 'claude.md') return true
  if (seg.length === 1 && ultimo === '.mcp.json') return true
  for (let i = 0; i < seg.length - 1; i++) {
    if (seg[i]?.toLowerCase() !== '.claude') continue
    const tipo = seg[i + 1]?.toLowerCase()
    const resto = seg.length - i - 2
    if (tipo === 'agents' && resto === 1 && ultimo.length > 3 && ultimo.endsWith('.md')) return true
    if (tipo === 'skills' && resto >= 2 && seg[i + 2])
      return ultimo === 'skill.md' ? resto === 2 : anexoAceito(seg.slice(i + 3).join('/'))
    if (tipo === 'commands' && resto >= 1 && ultimo.length > 3 && ultimo.endsWith('.md')) return true
    if (tipo === 'settings.json' && resto === 0) return true
  }
  return false
}

const MAX_ARQUIVO = 60_000

export function frontmatter(texto: string): { campos: Record<string, string>; corpo: string } {
  const t = texto.replace(/^﻿/, '').replace(/\r\n/g, '\n')
  const m = t.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/)
  if (!m) return { campos: {}, corpo: t.trim() }
  const campos: Record<string, string> = {}
  for (const linha of (m[1] ?? '').split('\n')) {
    const c = linha.match(/^([A-Za-z_-]+):\s*(.*)$/)
    if (!c?.[1]) continue
    let v = (c[2] ?? '').trim()
    if (/^".*"$/.test(v)) v = v.slice(1, -1).replace(/\\"/g, '"')
    else if (/^'.*'$/.test(v)) v = v.slice(1, -1).replace(/''/g, "'")
    campos[c[1].toLowerCase()] = v
  }
  return { campos, corpo: (m[2] ?? '').trim() }
}

const umaLinha = (t: string) => t.replace(/\s+/g, ' ').trim()
const base = (c: string) => (c.split('/').pop() ?? c).replace(/\.md$/i, '')

export function nomeDoAgente(n: string) {
  const limpo = n.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  return (limpo.charAt(0).toUpperCase() + limpo.slice(1)).slice(0, 60) || 'Agente'
}

const aspas = (t: string) => `"${t.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

export function pacoteDoClaudeCode(
  arquivos: ArquivoDoProjeto[],
  origem: { ref: string; nome: string },
): PacoteDeTime {
  const pacote: PacoteDeTime = {
    formato: FORMATO_TIME,
    versao: 1,
    origem: { app: 'claude-code', ref: origem.ref.slice(0, 500), nome: origem.nome.slice(0, 200) },
    agentes: [],
    habilidades: [],
    canais: [],
    rotinas: [],
    memorias: [],
    deFora: [],
  }
  const ordenados = [...arquivos]
    .map((a) => ({ caminho: a.caminho.replace(/\\/g, '/').replace(/^\.?\//, ''), conteudo: a.conteudo }))
    .filter((a) => caminhoDoClaudeCode(a.caminho))
    .sort((a, b) => a.caminho.localeCompare(b.caminho))
  const ferramentas = new Set<string>()
  const apps = new Set<string>()
  const modelos = new Set<string>()
  for (const a of ordenados) {
    const texto = a.conteudo.slice(0, MAX_ARQUIVO)
    if (/\.claude\/agents\//i.test(a.caminho)) {
      const { campos, corpo } = frontmatter(texto)
      if (!corpo) continue
      const nome = nomeDoAgente(campos.name || base(a.caminho))
      const traduzido = acessosDoSubagente(campos.tools)
      for (const f of traduzido.semEquivalente) ferramentas.add(`${nome} (${f})`)
      for (const x of traduzido.apps) apps.add(x)
      const modelo = campos.model && campos.model !== 'inherit' ? campos.model : null
      if (modelo) modelos.add(`${nome} (${modelo})`)
      pacote.agentes.push({
        chave: a.caminho,
        nome,
        acessos: traduzido.acessos,
        ...(modelo ? { modelo } : {}),
        funcao: umaLinha(campos.description ?? '').slice(0, 200),
        instrucoes: corpo,
        habilidades: [],
      })
    } else if (/SKILL\.md$/i.test(a.caminho)) {
      if (!frontmatter(texto).corpo) continue
      const pasta = a.caminho.slice(0, -'SKILL.md'.length)
      const { aceitos } = filtraAnexos(
        ordenados
          .filter((x) => x.caminho.startsWith(pasta) && x.caminho !== a.caminho)
          .map((x) => ({ caminho: x.caminho.slice(pasta.length), conteudo: x.conteudo })),
      )
      pacote.habilidades.push({
        chave: a.caminho,
        markdown: texto,
        ...(aceitos.length ? { anexos: aceitos } : {}),
      })
    } else if (/\.claude\/commands\//i.test(a.caminho)) {
      const { campos, corpo } = frontmatter(texto)
      if (!corpo) continue
      const nome = a.caminho
        .replace(/^.*\.claude\/commands\//i, '')
        .replace(/\.md$/i, '')
        .replace(/\//g, '-')
      const descricao = umaLinha(campos.description ?? corpo.split('\n')[0] ?? '').slice(0, 300)
      pacote.habilidades.push({
        chave: a.caminho,
        markdown: `---\nname: ${nome}\ndescription: ${aspas(descricao)}\n---\n\n${corpo.replace(/\$ARGUMENTS/g, '(o que a pessoa pediu)')}\n`,
      })
    } else if (/^CLAUDE\.md$/i.test(a.caminho)) {
      if (texto.trim())
        pacote.memorias.push({
          chave: a.caminho,
          agente: null,
          titulo: `Projeto ${origem.nome || ''}`.trim(),
          texto,
          sempre: true,
        })
    } else if (/\.mcp\.json$/i.test(a.caminho)) {
      let nomes: string[] = []
      try {
        const j = JSON.parse(texto) as { mcpServers?: Record<string, unknown> }
        nomes = Object.keys(j.mcpServers ?? {})
      } catch {}
      if (nomes.length)
        pacote.deFora.push({
          tipo: 'app',
          rotulo: nomes.slice(0, 10).join(', '),
          motivo: 'servidores MCP do projeto: conecte em Configurações › Apps',
        })
    } else if (/settings\.json$/i.test(a.caminho)) {
      pacote.deFora.push({
        tipo: 'ajuste',
        rotulo: 'permissões e ganchos do Claude Code',
        motivo: 'aqui quem decide o que cada agente faz é o Acesso e a Autonomia de cada um',
      })
    }
  }
  if (ferramentas.size)
    pacote.deFora.push({
      tipo: 'ferramentas',
      rotulo: [...ferramentas].slice(0, 10).join(', '),
      motivo:
        'ferramentas sem equivalente aqui; o terminal, os arquivos e a internet já vêm no Acesso de cada agente',
    })
  if (apps.size)
    pacote.deFora.push({
      tipo: 'app',
      rotulo: [...apps].slice(0, 10).join(', '),
      motivo:
        'apps que os subagentes usam: conecte em Configurações › Apps e libere no Acesso de cada agente',
    })
  if (modelos.size)
    pacote.deFora.push({
      tipo: 'modelo',
      rotulo: [...modelos].slice(0, 10).join(', '),
      motivo:
        'o modelo de cada um vem quando o cérebro da importação é Claude Code ou Anthropic; com outro, vale o escolhido',
    })
  return pacote
}
