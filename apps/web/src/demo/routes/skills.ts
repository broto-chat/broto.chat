import { ofSkillMd } from '@broto/types'
import { createSkill, skillName } from '../criadores'
import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import { notify, now, RequestError, skills } from '../state'

export function skillsRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'habilidades': {
      if (!r3) {
        if (m === 'POST') {
          const nome = skillName(String(b.nome ?? ''))
          if (!nome) throw new RequestError(400, 'invalid name')
          if (skills.some((x) => x.nome === nome))
            throw new RequestError(409, `The skill /${nome} already exists.`)
          const h = createSkill({
            nome,
            titulo: String(b.titulo ?? nome),
            descricao: String(b.descricao ?? ''),
            instrucao: String(b.instrucao ?? ''),
            agenteId: (b.agenteId as string | null) ?? null,
          })
          notify({ tipo: 'habilidade', habilidade: h })
          return [201, h]
        }
        return [200, skills]
      }
      if (r3 === 'github' && m === 'POST') {
        const example = [
          {
            caminho: 'skills/review-pr/SKILL.md',
            nome: 'review-pr',
            titulo: 'Review PR',
            descricao: 'Reads the diff and flags risks before the merge',
          },
          {
            caminho: 'skills/write-adr/SKILL.md',
            nome: 'write-adr',
            titulo: 'Write ADR',
            descricao: 'Records a decision with context and consequences',
          },
        ]
        if (r4 === 'previa')
          return [
            200,
            {
              fonte: 'github.com/exemplo/skills',
              cortadas: 0,
              falhas: [],
              skills: example.map((x) => ({ ...x, existe: skills.some((h) => h.nome === x.nome) })),
            },
          ]
        const want = new Set((b.caminhos as string[] | undefined) ?? [])
        const created = example
          .filter((x) => want.has(x.caminho) && !skills.some((h) => h.nome === x.nome))
          .map((x) => {
            const h = createSkill({
              nome: x.nome,
              titulo: x.titulo,
              descricao: x.descricao,
              instrucao: '1. Read the request.\n2. Follow the team steps.',
              agenteId: null,
            })
            notify({ tipo: 'habilidade', habilidade: h })
            return h
          })
        return [201, { criadas: created, puladas: [] }]
      }
      if (r3 === 'importar' && m === 'POST') {
        let read: ReturnType<typeof ofSkillMd>
        try {
          read = ofSkillMd(String(b.texto ?? ''))
        } catch (x) {
          throw new RequestError(400, `Could not read the skill: ${(x as Error).message}.`)
        }
        const nome = skillName(read.nome)
        if (skills.some((x) => x.nome === nome))
          throw new RequestError(409, `The skill /${nome} already exists.`)
        const h = createSkill({ ...read, nome, agenteId: null })
        notify({ tipo: 'habilidade', habilidade: h })
        return [201, h]
      }
      const h = ensure(skills.find((x) => x.id === r3))
      if (m === 'DELETE') {
        skills.splice(skills.indexOf(h), 1)
        notify({ tipo: 'habilidade', habilidade: h, removida: true })
        return [200, { ok: true }]
      }
      const nome = b.nome !== undefined ? skillName(String(b.nome)) : h.nome
      if (nome !== h.nome && skills.some((x) => x.nome === nome))
        throw new RequestError(409, `The skill /${nome} already exists.`)
      Object.assign(h, b, { nome, atualizadoEm: now() })
      notify({ tipo: 'habilidade', habilidade: h })
      return [200, h]
    }
  }
  return undefined
}
