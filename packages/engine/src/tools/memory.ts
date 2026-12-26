import { maintainsItem, sameMemory } from '@broto/types'
import { searchTerms, thatMemoriesMatch } from '../combinaThatMemory'
import { folderAttachments } from '../folderAttachments'
import { mayTeach, personPermissions } from '../management/check'
import { type Context, filesOf, obj, str, type Tool, text } from './common'
import { inNameOf, wsOf } from './commonManagement'

export const skillName = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^\/+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)

export const MEMORY_ORDER = 8

const teaches = (ctx: Context, agentId: string | null) => mayTeach(ctx.db, wsOf(ctx), agentId, inNameOf(ctx))

export const NEEDS_SETTINGS =
  'the person this is for cannot change the team settings, and this would change what an agent with management access reads or runs; ask someone who can'

export const memoryTools: Tool[] = [
  {
    nome: 'memorize',
    grupo: 'memory',
    nivel: 'write',
    descricao:
      'Saves something to remember in future conversations: a preference, a fact about the work or a way of doing things. Use it when the person asks you to remember, or when they correct you in a way that holds forever. One short sentence. ' +
      'A code correction that can always be checked (in a repository with a project contract) goes to add_rule, not to memory.',
    parametros: obj({ texto: str('what to remember, in one sentence') }, ['texto']),
    risco: () => 'low',
    titulo: (_, t) => t('titulo.memoria.guardar'),
    async executa(ctx, a) {
      const t = text(a.texto).trim().slice(0, 500)
      if (!t) throw new Error('nothing to save')
      if (!teaches(ctx, ctx.agente.id)) throw new Error(NEEDS_SETTINGS)
      const already = ctx.db.memories(ctx.agente.id).find((m) => sameMemory(m.texto, t))
      if (already) {
        const personId = inNameOf(ctx)
        const own =
          !!personId &&
          maintainsItem(personId, already, ctx.agente, personPermissions(ctx.db, wsOf(ctx), personId))
        if (!own)
          return 'Already saved. Only whoever created it or looks after this agent can change that memory.'
        if (t.length > already.texto.length) {
          const m = ctx.db.updateMemory(already.id, { texto: t })
          if (m) ctx.avisa({ tipo: 'memoria', memoria: m })
          return 'I already knew that; updated it with the new text.'
        }
        return 'Already saved.'
      }
      const m = ctx.db.createMemory({
        workspaceId: ctx.agente.workspaceId,
        agenteId: ctx.agente.id,
        texto: t,
        origem: 'agent',
      })
      ctx.avisa({ tipo: 'memoria', memoria: m })
      ctx.partes.push({
        tipo: 'memory',
        memoriaId: m.id,
        texto: m.texto,
        ...(m.createdBy ? { createdBy: m.createdBy } : {}),
      })
      return 'Saved.'
    },
  },
  {
    nome: 'search_memory',
    grupo: 'memory',
    nivel: 'read',
    descricao:
      'Searches your memory for memories that are not at the top (the oldest ones). Use it before acting on a subject where you may have a rule saved.',
    parametros: obj({ busca: str('words about the subject') }, ['busca']),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.memoria.buscar', { busca: text(a.busca) }),
    async executa(ctx, a) {
      if (!searchTerms(text(a.busca)).length) throw new Error('say what to search for')
      const all = ctx.db.memories(ctx.agente.id, 'active')
      const ids = (await ctx.buscaSimilar?.(all, text(a.busca))) ?? null
      if (ids?.length) {
        const byId = new Map(all.map((m) => [m.id, m]))
        return ids.map((id) => `- ${byId.get(id)?.texto}`).join('\n')
      }
      const found = thatMemoriesMatch(
        all.map((m) => m.texto),
        text(a.busca),
        { limite: 12 },
      )
      if (!found.length) return 'Nothing in memory about that.'
      return found.map((t) => `- ${t}`).join('\n')
    },
  },
  {
    nome: 'use_skill',
    grupo: 'memory',
    nivel: 'read',
    descricao: 'Reads the steps of a saved team skill, to follow to the letter.',
    parametros: obj({ nome: str('skill name, without the slash') }, ['nome']),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.habilidade.seguir', { nome: skillName(text(a.nome)) }),
    async executa(ctx, a) {
      const h = ctx.db.skillByName(ctx.agente.workspaceId, skillName(text(a.nome)))
      if (!h || (h.agenteId && h.agenteId !== ctx.agente.id)) throw new Error('skill not found')
      ctx.db.useSkill(h.id)
      const files = await folderAttachments(ctx.db, h, (c, d) => filesOf(ctx).escrever(c, d))
      return `${h.titulo}\n\n${h.instrucao}${files}`
    },
  },
  {
    nome: 'save_skill',
    grupo: 'memory',
    nivel: 'write',
    descricao:
      'Saves a way of doing things as a team skill, to repeat later with /name or in a routine. Use it when the person teaches a step by step and asks you to save it.',
    parametros: obj(
      {
        nome: str('short name, becomes /name'),
        titulo: str('readable title'),
        instrucao: str('the steps, clear enough for another agent to follow'),
      },
      ['nome', 'titulo', 'instrucao'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.habilidade.salvar', { nome: skillName(text(a.nome)) }),
    async executa(ctx, a) {
      const name = skillName(text(a.nome))
      if (!name) throw new Error('invalid name')
      const exist = ctx.db.skillByName(ctx.agente.workspaceId, name, true)
      const allowed = teaches(ctx, exist?.agenteId ?? null)
      if (!allowed && exist && exist.estado !== 'proposed') throw new Error(NEEDS_SETTINGS)
      const fresh = {
        workspaceId: ctx.agente.workspaceId,
        nome: name,
        titulo: text(a.titulo, name),
        instrucao: text(a.instrucao),
        descricao: `Taught to ${ctx.agente.nome}`,
      }
      const h = exist
        ? ctx.db.updateSkill(exist.id, { titulo: text(a.titulo), instrucao: text(a.instrucao) })
        : allowed
          ? ctx.db.createSkill(fresh)
          : ctx.db.proposeSkill(fresh)
      if (h) ctx.avisa({ tipo: 'habilidade', habilidade: h })
      if (h?.estado === 'proposed')
        return `Skill /${name} saved as a proposal: it only works after someone who can change the team settings turns it on.`
      return `Skill /${name} ${exist ? 'updated' : 'saved'}.`
    },
  },
]
