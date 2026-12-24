import { sameMemory } from '@broto/tipos'
import { searchTerms, thatMemoriesMatch } from '../combinaThatMemory'
import { folderAttachments } from '../folderAttachments'
import { filesOf, obj, str, type Tool, text } from './common'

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

export const memoryTools: Tool[] = [
  {
    nome: 'memorizar',
    grupo: 'memoria',
    nivel: 'escrever',
    descricao:
      'Saves something to remember in future conversations: a preference, a fact about the work or a way of doing things. Use it when the person asks you to remember, or when they correct you in a way that holds forever. One short sentence. ' +
      'A code correction that can always be checked (in a repository with a project contract) goes to adicionar_regra, not to memory.',
    parametros: obj({ texto: str('what to remember, in one sentence') }, ['texto']),
    risco: () => 'low',
    titulo: () => 'Save to memory',
    async executa(ctx, a) {
      const t = text(a.texto).trim().slice(0, 500)
      if (!t) throw new Error('nothing to save')
      const already = ctx.db.memories(ctx.agente.id).find((m) => sameMemory(m.texto, t))
      if (already) {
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
      ctx.partes.push({ tipo: 'memory', memoriaId: m.id, texto: m.texto })
      return 'Saved.'
    },
  },
  {
    nome: 'buscar_memoria',
    grupo: 'memoria',
    nivel: 'ler',
    descricao:
      'Searches your memory for memories that are not at the top (the oldest ones). Use it before acting on a subject where you may have a rule saved.',
    parametros: obj({ busca: str('words about the subject') }, ['busca']),
    risco: () => 'low',
    titulo: (a) => `Search memory: ${text(a.busca)}`,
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
    nome: 'usar_habilidade',
    grupo: 'memoria',
    nivel: 'ler',
    descricao: 'Reads the steps of a saved team skill, to follow to the letter.',
    parametros: obj({ nome: str('skill name, without the slash') }, ['nome']),
    risco: () => 'low',
    titulo: (a) => `Follow /${skillName(text(a.nome))}`,
    async executa(ctx, a) {
      const h = ctx.db.skillByName(ctx.agente.workspaceId, skillName(text(a.nome)))
      if (!h || (h.agenteId && h.agenteId !== ctx.agente.id)) throw new Error('skill not found')
      ctx.db.useSkill(h.id)
      const files = await folderAttachments(ctx.db, h, (c, d) => filesOf(ctx).escrever(c, d))
      return `${h.titulo}\n\n${h.instrucao}${files}`
    },
  },
  {
    nome: 'salvar_habilidade',
    grupo: 'memoria',
    nivel: 'escrever',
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
    titulo: (a) => `Save the skill /${skillName(text(a.nome))}`,
    async executa(ctx, a) {
      const name = skillName(text(a.nome))
      if (!name) throw new Error('invalid name')
      const exist = ctx.db.skillByName(ctx.agente.workspaceId, name, true)
      const h = exist
        ? ctx.db.updateSkill(exist.id, { titulo: text(a.titulo), instrucao: text(a.instrucao) })
        : ctx.db.createSkill({
            workspaceId: ctx.agente.workspaceId,
            nome: name,
            titulo: text(a.titulo, name),
            instrucao: text(a.instrucao),
            descricao: `Taught to ${ctx.agente.nome}`,
          })
      if (h) ctx.avisa({ tipo: 'habilidade', habilidade: h })
      return `Skill /${name} ${exist ? 'updated' : 'saved'}.`
    },
  },
]
