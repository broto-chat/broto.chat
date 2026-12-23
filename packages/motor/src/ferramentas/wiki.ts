import type { Banco } from '@broto/db'
import {
  type Agente,
  achaSecao,
  completaSecoes,
  confereSensivel,
  cortaNoOrcamento,
  linksDe,
  type PaginaWiki,
  secoesDe,
  tipoDe,
} from '@broto/tipos'
import { type Ferramenta, obj, str, texto } from './comum'

export const nomeDeSlug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)

export function slugLivre(db: Banco, ws: string, base: string) {
  let s = base
  for (let i = 2; db.paginaPorSlug(ws, s); i++) s = `${base}-${i}`
  return s
}

const visivel = (n: PaginaWiki, a: Agente) => !n.setorId || n.setorId === a.setorId

export const ORDEM = 9

export const ferramentas: Ferramenta[] = [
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
    risco: () => 'baixo',
    titulo: (a) => `Search "${texto(a.consulta)}" in the brain`,
    async executa(ctx, a) {
      const ws = ctx.db.workspace(ctx.agente.workspaceId)
      if (!ws) throw new Error('workspace is gone')
      const tipo = texto(a.tipo).trim()
      const achados = ctx.db
        .buscaCerebro(ws.id, texto(a.consulta), { ...(tipo ? { tipo } : {}), limite: 12 })
        .filter((x) => visivel(x.nota, ctx.agente))
        .slice(0, 6)
      if (!achados.length)
        return 'Nothing in the brain about that. If you find out and it is worth sharing with the team, record it with escrever_nota.'
      const linhas = achados.map(({ nota: n, trecho }) => {
        const t = tipoDe(ws.ajustes.cerebro, n.tipo)
        return `- ${n.slug} [${t.id}] ${n.titulo}${n.resumo ? ` — ${n.resumo}` : ''}${trecho ? `\n  ${trecho}` : ''}`
      })
      const { texto: saida, cortou } = cortaNoOrcamento(
        linhas.join('\n'),
        Math.min(2400, ws.ajustes.cerebro.orcamento),
      )
      return `${saida}${cortou ? '\n(more results cut off; refine the search)' : ''}\nRead one with ler_nota (preferably only the section you need).`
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
    risco: () => 'baixo',
    titulo: (a) => `Ler ${texto(a.nota)}${texto(a.secao) ? ` › ${texto(a.secao)}` : ''}`,
    async executa(ctx, a) {
      const ws = ctx.db.workspace(ctx.agente.workspaceId)
      if (!ws) throw new Error('workspace is gone')
      const n = ctx.db.paginaPorSlug(ws.id, nomeDeSlug(texto(a.nota)))
      if (!n || n.estado === 'archived' || !visivel(n, ctx.agente))
        throw new Error(`note ${texto(a.nota)} does not exist`)
      const t = tipoDe(ws.ajustes.cerebro, n.tipo)
      const cab = `# ${n.titulo} [${t.nome}]${n.estado === 'suggested' ? ' (suggestion, not approved yet)' : ''}${n.resumo ? `\n${n.resumo}` : ''}`
      const orc = ws.ajustes.cerebro.orcamento
      const pedida = texto(a.secao).trim()
      if (pedida) {
        const s = achaSecao(n.corpo, pedida)
        if (!s)
          return `${cab}\nThere is no section "${pedida}". Sections: ${secoesDe(n.corpo)
            .map((x) => x.titulo)
            .join(' · ')}`
        const { texto: c, cortou } = cortaNoOrcamento(s.texto || '(empty)', orc)
        return `${cab}\n\n## ${s.titulo}\n${c}${cortou ? '\n(cut off at the limit)' : ''}`
      }
      const ligacoes = linksDe(n.corpo)
      const { texto: c, cortou } = cortaNoOrcamento(n.corpo, orc)
      const sumario = cortou
        ? `\n(cut off at the limit; ask for a section: ${secoesDe(n.corpo)
            .map((x) => x.titulo)
            .join(' · ')})`
        : ''
      return `${cab}\n\n${c}${sumario}${ligacoes.length ? `\n\nLinks: ${ligacoes.join(', ')}` : ''}`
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
    risco: () => 'baixo',
    titulo: (a) => `Record "${texto(a.titulo)}" in the brain`,
    async executa(ctx, a) {
      const ws = ctx.db.workspace(ctx.agente.workspaceId)
      if (!ws) throw new Error('workspace is gone')
      const regras = ws.ajustes.cerebro
      const titulo = texto(a.titulo).trim().slice(0, 120)
      const resumo = texto(a.resumo).trim().replace(/\s+/g, ' ').slice(0, 200)
      if (!titulo || !resumo) throw new Error('missing the title or the summary')
      const existe = texto(a.nota) ? ctx.db.paginaPorSlug(ws.id, nomeDeSlug(texto(a.nota))) : null
      if (texto(a.nota) && !existe)
        throw new Error(`note ${texto(a.nota)} does not exist; leave nota empty to create`)
      const t = regras.tipos.find((x) => x.id === (texto(a.tipo).trim() || existe?.tipo))
      if (!t)
        throw new Error(
          `there is no type ${texto(a.tipo)}; the types are: ${regras.tipos.map((x) => x.id).join(', ')}`,
        )
      if (t.escrita === 'pessoas')
        throw new Error(
          `only people write notes of type ${t.nome}; suggest in the conversation what to change`,
        )
      const corpo = completaSecoes(texto(a.corpo).slice(0, 40_000), t)
      const sensivel = confereSensivel(`${titulo}\n${resumo}\n${corpo}`, regras.nuncaGuardar)
      if (sensivel.length)
        throw new Error(
          `not saved: ${sensivel.join('; ')}. Remove that part and try again, or do not record it.`,
        )
      const motivo = texto(a.motivo).trim().slice(0, 300)
      const revisa = t.escrita === 'revisao' || Boolean(existe?.sempre)
      let n: PaginaWiki | null
      if (existe) {
        n =
          revisa && existe.estado === 'active'
            ? ctx.db.atualizaPagina(existe.id, {
                proposta: { titulo, resumo, corpo, motivo, agenteId: ctx.agente.id, em: Date.now() },
                editorTipo: existe.editorTipo,
                editorId: existe.editorId,
                revisadaEm: existe.revisadaEm,
              })
            : ctx.db.atualizaPagina(existe.id, {
                titulo,
                resumo,
                corpo,
                tipo: t.id,
                editorTipo: 'agente',
                editorId: ctx.agente.id,
              })
      } else {
        n = ctx.db.criaPagina({
          workspaceId: ws.id,
          slug: slugLivre(ctx.db, ws.id, nomeDeSlug(titulo) || 'nota'),
          titulo,
          resumo,
          corpo,
          tipo: t.id,
          setorId: ctx.agente.setorId,
          estado: revisa ? 'suggested' : 'active',
          autorTipo: 'agente',
          autorId: ctx.agente.id,
        })
      }
      if (!n) throw new Error('could not save')
      ctx.db.registra({
        workspaceId: ws.id,
        tipo: revisa ? 'cerebro.sugerido' : existe ? 'cerebro.alterado' : 'cerebro.criado',
        atorTipo: 'agente',
        atorId: ctx.agente.id,
        resumo: `${revisa ? 'Suggested' : existe ? 'Updated' : 'Recorded'} "${titulo}" in the brain`,
        dados: { paginaId: n.id, motivo },
      })
      ctx.avisa({ tipo: 'pagina', pagina: n })
      ctx.partes.push({ tipo: 'pagina', paginaId: n.id, titulo: n.titulo, nova: !existe })
      return revisa
        ? `Suggestion recorded in ${n.slug}; a person on the team reviews it before it counts.`
        : `Note ${n.slug} ${existe ? 'updated' : 'created'}.`
    },
  },
]
