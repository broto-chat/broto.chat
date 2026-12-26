import type { Db } from '@broto/db'
import { coreTranslator } from '@broto/engine'
import { inLanguage, LANGUAGES, type Person, READY_SKILLS, type WorkspaceLanguage } from '@broto/types'
import { translateInLanguage } from './http/language'

const SUPPORTED = Object.keys(LANGUAGES) as WorkspaceLanguage[]

function inNewLanguage(value: string, to: WorkspaceLanguage, text: (l: WorkspaceLanguage) => string) {
  return SUPPORTED.some((l) => text(l) === value) ? text(to) : value
}

const serverText = (key: string) => (l: WorkspaceLanguage) => translateInLanguage(l, key)

const skillText = (name: string) => (l: WorkspaceLanguage) =>
  inLanguage(l, () => {
    const h = READY_SKILLS.find((s) => s.nome === name)
    return { titulo: h?.titulo ?? '', descricao: h?.descricao ?? '', instrucao: h?.instrucao ?? '' }
  })

const AGENT_TEXTS = {
  funcao: [serverText('Right hand'), (l: WorkspaceLanguage) => coreTranslator(l).t('housekeeping.role')],
  instrucoes: [
    serverText(
      'Help with whatever is needed. When a request belongs to another area, call the right colleague.',
    ),
    (l: WorkspaceLanguage) => coreTranslator(l).t('housekeeping.instructions'),
  ],
}

export function switchTeamLanguage(db: Db, person: Person, to: WorkspaceLanguage) {
  for (const w of db.workspacesOf(person.id)) {
    for (const agent of db.agents(w.id)) {
      if (agent.responsavelId !== person.id) continue
      const next = { funcao: agent.funcao, instrucoes: agent.instrucoes }
      for (const field of ['funcao', 'instrucoes'] as const)
        for (const text of AGENT_TEXTS[field]) next[field] = inNewLanguage(next[field], to, text)
      if (next.funcao !== agent.funcao || next.instrucoes !== agent.instrucoes) db.updateAgent(agent.id, next)
    }
    if (w.cargo !== 'owner') continue
    for (const channel of db.channels(w.id)) {
      if (channel.nome !== 'geral' && channel.nome !== 'general') continue
      const description = inNewLanguage(channel.descricao ?? '', to, serverText('Everyone on the team'))
      if (description !== channel.descricao) db.updateConversation(channel.id, { descricao: description })
    }
    for (const skill of db.skills(w.id)) {
      if (!READY_SKILLS.some((s) => s.nome === skill.nome)) continue
      const text = skillText(skill.nome)
      const title = inNewLanguage(skill.titulo, to, (l) => text(l).titulo)
      const description = inNewLanguage(skill.descricao, to, (l) => text(l).descricao)
      const instruction = inNewLanguage(skill.instrucao, to, (l) => text(l).instrucao)
      if (title !== skill.titulo || description !== skill.descricao || instruction !== skill.instrucao)
        db.updateSkill(skill.id, { titulo: title, descricao: description, instrucao: instruction })
    }
  }
}
