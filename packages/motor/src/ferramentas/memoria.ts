import { mesmaLembranca } from '@broto/tipos'
import { anexosNaPasta } from '../anexosNaPasta'
import { arquivosDe, type Ferramenta, obj, str, texto } from './comum'

export const nomeDeHabilidade = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^\/+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)

const normaliza = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export const ORDEM = 8

export const ferramentas: Ferramenta[] = [
  {
    nome: 'memorizar',
    grupo: 'memoria',
    nivel: 'escrever',
    descricao:
      'Saves something to remember in future conversations: a preference, a fact about the work or a way of doing things. Use it when the person asks you to remember, or when they correct you in a way that holds forever. One short sentence. ' +
      'A code correction that can always be checked (in a repository with a project contract) goes to adicionar_regra, not to memory.',
    parametros: obj({ texto: str('what to remember, in one sentence') }, ['texto']),
    risco: () => 'baixo',
    titulo: () => 'Save to memory',
    async executa(ctx, a) {
      const t = texto(a.texto).trim().slice(0, 500)
      if (!t) throw new Error('nothing to save')
      const ja = ctx.db.memorias(ctx.agente.id).find((m) => mesmaLembranca(m.texto, t))
      if (ja) {
        if (t.length > ja.texto.length) {
          const m = ctx.db.atualizaMemoria(ja.id, { texto: t })
          if (m) ctx.avisa({ tipo: 'memoria', memoria: m })
          return 'I already knew that; updated it with the new text.'
        }
        return 'Already saved.'
      }
      const m = ctx.db.criaMemoria({
        workspaceId: ctx.agente.workspaceId,
        agenteId: ctx.agente.id,
        texto: t,
        origem: 'agente',
      })
      ctx.avisa({ tipo: 'memoria', memoria: m })
      ctx.partes.push({ tipo: 'memoria', memoriaId: m.id, texto: m.texto })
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
    risco: () => 'baixo',
    titulo: (a) => `Search memory: ${texto(a.busca)}`,
    async executa(ctx, a) {
      const termos = normaliza(texto(a.busca))
        .split(' ')
        .filter((x) => x.length > 2)
      if (!termos.length) throw new Error('say what to search for')
      const todas = ctx.db.memorias(ctx.agente.id, 'active')
      const ids = (await ctx.buscaSimilar?.(todas, texto(a.busca))) ?? null
      if (ids?.length) {
        const porId = new Map(todas.map((m) => [m.id, m]))
        return ids.map((id) => `- ${porId.get(id)?.texto}`).join('\n')
      }
      const achadas = todas
        .map((m) => ({ m, n: termos.filter((t) => normaliza(m.texto).includes(t)).length }))
        .filter((x) => x.n > 0)
        .sort((x, y) => y.n - x.n)
        .slice(0, 12)
      if (!achadas.length) return 'Nothing in memory about that.'
      return achadas.map((x) => `- ${x.m.texto}`).join('\n')
    },
  },
  {
    nome: 'usar_habilidade',
    grupo: 'memoria',
    nivel: 'ler',
    descricao: 'Reads the steps of a saved team skill, to follow to the letter.',
    parametros: obj({ nome: str('skill name, without the slash') }, ['nome']),
    risco: () => 'baixo',
    titulo: (a) => `Follow /${nomeDeHabilidade(texto(a.nome))}`,
    async executa(ctx, a) {
      const h = ctx.db.habilidadePorNome(ctx.agente.workspaceId, nomeDeHabilidade(texto(a.nome)))
      if (!h || (h.agenteId && h.agenteId !== ctx.agente.id)) throw new Error('skill not found')
      ctx.db.usaHabilidade(h.id)
      const arquivos = await anexosNaPasta(ctx.db, h, (c, d) => arquivosDe(ctx).escrever(c, d))
      return `${h.titulo}\n\n${h.instrucao}${arquivos}`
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
    risco: () => 'baixo',
    titulo: (a) => `Save the skill /${nomeDeHabilidade(texto(a.nome))}`,
    async executa(ctx, a) {
      const nome = nomeDeHabilidade(texto(a.nome))
      if (!nome) throw new Error('invalid name')
      const existe = ctx.db.habilidadePorNome(ctx.agente.workspaceId, nome, true)
      const h = existe
        ? ctx.db.atualizaHabilidade(existe.id, { titulo: texto(a.titulo), instrucao: texto(a.instrucao) })
        : ctx.db.criaHabilidade({
            workspaceId: ctx.agente.workspaceId,
            nome,
            titulo: texto(a.titulo, nome),
            instrucao: texto(a.instrucao),
            descricao: `Taught to ${ctx.agente.nome}`,
          })
      if (h) ctx.avisa({ tipo: 'habilidade', habilidade: h })
      return `Skill /${nome} ${existe ? 'updated' : 'saved'}.`
    },
  },
]
