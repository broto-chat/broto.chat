import type { Db } from '@broto/db'
import {
  type Agent,
  checkSensitive,
  completeSections,
  cutInBudget,
  findSection,
  linksOf,
  sectionsOf,
  typeOf,
  type WikiPage,
} from '@broto/types'
import { obj, str, type Tool, text } from './common'

export const slugName = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)

export function freeSlug(db: Db, ws: string, base: string) {
  let s = base
  for (let i = 2; db.pageBySlug(ws, s); i++) s = `${base}-${i}`
  return s
}

const visible = (n: WikiPage, a: Agent) => !n.setorId || n.setorId === a.setorId

export const WIKI_ORDER = 9

export const wikiTools: Tool[] = [
  {
    nome: 'buscar_cerebro',
    grupo: 'wiki',
    nivel: 'ler',
    descricao:
      'Searches the team brain (rules, processes, decisions, how-tos). Returns the most relevant notes with the summary and a snippet. Search before asking something the team may have recorded.',
    parametros: obj(
      {
        consulta: str('words about the subject, like "order approval" or "production deploy"'),
        tipo: str('optional: only one note type (the id shown in the index)'),
      },
      ['consulta'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.wiki.buscar', { consulta: text(a.consulta) }),
    async executa(ctx, a) {
      const ws = ctx.db.workspace(ctx.agente.workspaceId)
      if (!ws) throw new Error('workspace is gone')
      const type = text(a.tipo).trim()
      const findings = ctx.db
        .brainSearch(ws.id, text(a.consulta), { ...(type ? { tipo: type } : {}), limite: 12 })
        .filter((x) => visible(x.nota, ctx.agente))
        .slice(0, 6)
      if (!findings.length)
        return 'Nothing in the brain about that. If you find out and it is worth sharing with the team, record it with escrever_nota.'
      const lines = findings.map(({ nota: n, trecho }) => {
        const t = typeOf(ws.ajustes.cerebro, n.tipo)
        return `- ${n.slug} [${t.id}] ${n.titulo}${n.resumo ? ` — ${n.resumo}` : ''}${trecho ? `\n  ${trecho}` : ''}`
      })
      const { texto: output, cortou } = cutInBudget(
        lines.join('\n'),
        Math.min(2400, ws.ajustes.cerebro.orcamento),
      )
      return `${output}${cortou ? '\n(more results cut off; refine the search)' : ''}\nRead one with ler_nota (preferably only the section you need).`
    },
  },
  {
    nome: 'ler_nota',
    grupo: 'wiki',
    nivel: 'ler',
    descricao:
      'Reads a brain note. With secao, returns only that part (cheaper). A long note comes with the section outline so you can ask for the one you need.',
    parametros: obj(
      {
        nota: str('note address (slug), as shown in the search or the index'),
        secao: str('optional: the title (or part of it) of a section, like "Step by step"'),
      },
      ['nota'],
    ),
    risco: () => 'low',
    titulo: (a, t) =>
      t('titulo.wiki.ler', { nota: `${text(a.nota)}${text(a.secao) ? ` › ${text(a.secao)}` : ''}` }),
    async executa(ctx, a) {
      const ws = ctx.db.workspace(ctx.agente.workspaceId)
      if (!ws) throw new Error('workspace is gone')
      const n = ctx.db.pageBySlug(ws.id, slugName(text(a.nota)))
      if (!n || n.estado === 'archived' || !visible(n, ctx.agente))
        throw new Error(`note ${text(a.nota)} does not exist`)
      const t = typeOf(ws.ajustes.cerebro, n.tipo)
      const cab = `# ${n.titulo} [${t.nome}]${n.estado === 'suggested' ? ' (suggestion, not approved yet)' : ''}${n.resumo ? `\n${n.resumo}` : ''}`
      const orc = ws.ajustes.cerebro.orcamento
      const requested = text(a.secao).trim()
      if (requested) {
        const s = findSection(n.corpo, requested)
        if (!s)
          return `${cab}\nThere is no section "${requested}". Sections: ${sectionsOf(n.corpo)
            .map((x) => x.titulo)
            .join(' · ')}`
        const { texto: c, cortou } = cutInBudget(s.texto || '(empty)', orc)
        return `${cab}\n\n## ${s.titulo}\n${c}${cortou ? '\n(cut off at the limit)' : ''}`
      }
      const links = linksOf(n.corpo)
      const { texto: c, cortou } = cutInBudget(n.corpo, orc)
      const summary = cortou
        ? `\n(cut off at the limit; ask for a section: ${sectionsOf(n.corpo)
            .map((x) => x.titulo)
            .join(' · ')})`
        : ''
      return `${cab}\n\n${c}${summary}${links.length ? `\n\nLinks: ${links.join(', ')}` : ''}`
    },
  },
  {
    nome: 'escrever_nota',
    grupo: 'wiki',
    nivel: 'escrever',
    descricao:
      'Records in the brain something worth sharing with the team: a rule, a process, a decision, a solved problem. Use the right type and its sections; the summary is one line. To change a note, read it first and send the whole new body. Never write passwords, keys, documents or personal data.',
    parametros: obj(
      {
        tipo: str('note type id, as shown in the brain index'),
        titulo: str('short title'),
        resumo: str('one line: what the note says, for whoever only reads the search'),
        corpo: str(
          'the text in markdown, with the type sections as ## headings; link other notes with [[address]]',
        ),
        nota: str('optional: address of an existing note, to update it'),
        motivo: str('why to record it (shown to the reviewer)'),
      },
      ['tipo', 'titulo', 'resumo', 'corpo'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.wiki.anotar', { titulo: text(a.titulo) }),
    async executa(ctx, a) {
      const ws = ctx.db.workspace(ctx.agente.workspaceId)
      if (!ws) throw new Error('workspace is gone')
      const rules = ws.ajustes.cerebro
      const title = text(a.titulo).trim().slice(0, 120)
      const summary = text(a.resumo).trim().replace(/\s+/g, ' ').slice(0, 200)
      if (!title || !summary) throw new Error('missing the title or the summary')
      const exist = text(a.nota) ? ctx.db.pageBySlug(ws.id, slugName(text(a.nota))) : null
      if (text(a.nota) && !exist)
        throw new Error(`note ${text(a.nota)} does not exist; leave nota empty to create`)
      const t = rules.tipos.find((x) => x.id === (text(a.tipo).trim() || exist?.tipo))
      if (!t)
        throw new Error(
          `there is no type ${text(a.tipo)}; the types are: ${rules.tipos.map((x) => x.id).join(', ')}`,
        )
      if (t.escrita === 'pessoas')
        throw new Error(
          `only people write notes of type ${t.nome}; suggest in the conversation what to change`,
        )
      const body = completeSections(text(a.corpo).slice(0, 40_000), t)
      const sensitive = checkSensitive(`${title}\n${summary}\n${body}`, rules.nuncaGuardar)
      if (sensitive.length)
        throw new Error(
          `not saved: ${sensitive.join('; ')}. Remove that part and try again, or do not record it.`,
        )
      const reason = text(a.motivo).trim().slice(0, 300)
      const review = t.escrita === 'revisao' || Boolean(exist?.sempre)
      let n: WikiPage | null
      if (exist) {
        n =
          review && exist.estado === 'active'
            ? ctx.db.updatePage(exist.id, {
                proposta: {
                  titulo: title,
                  resumo: summary,
                  corpo: body,
                  motivo: reason,
                  agenteId: ctx.agente.id,
                  em: Date.now(),
                },
                editorTipo: exist.editorTipo,
                editorId: exist.editorId,
                revisadaEm: exist.revisadaEm,
              })
            : ctx.db.updatePage(exist.id, {
                titulo: title,
                resumo: summary,
                corpo: body,
                tipo: t.id,
                editorTipo: 'agent',
                editorId: ctx.agente.id,
              })
      } else {
        n = ctx.db.createPage({
          workspaceId: ws.id,
          slug: freeSlug(ctx.db, ws.id, slugName(title) || 'nota'),
          titulo: title,
          resumo: summary,
          corpo: body,
          tipo: t.id,
          setorId: ctx.agente.setorId,
          estado: review ? 'suggested' : 'active',
          autorTipo: 'agent',
          autorId: ctx.agente.id,
        })
      }
      if (!n) throw new Error('could not save')
      ctx.db.register({
        workspaceId: ws.id,
        tipo: review ? 'cerebro.sugerido' : exist ? 'cerebro.alterado' : 'cerebro.criado',
        atorTipo: 'agent',
        atorId: ctx.agente.id,
        resumo: `${review ? 'Suggested' : exist ? 'Updated' : 'Recorded'} "${title}" in the brain`,
        dados: { paginaId: n.id, motivo: reason },
      })
      ctx.avisa({ tipo: 'pagina', pagina: n })
      ctx.partes.push({ tipo: 'page', paginaId: n.id, titulo: n.titulo, nova: !exist })
      return review
        ? `Suggestion recorded in ${n.slug}; a person on the team reviews it before it counts.`
        : `Note ${n.slug} ${exist ? 'updated' : 'created'}.`
    },
  },
]
