import { ofSkillMd } from '@broto/types'
import { criaHabilidade, nomeDeHabilidade } from '../criadores'
import { agora, avisa, ErroPedido, habilidades } from '../estado'
import { exige, type Pedido, type Resposta } from '../servidor'

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'habilidades': {
      if (!r3) {
        if (m === 'POST') {
          const nome = nomeDeHabilidade(String(b.nome ?? ''))
          if (!nome) throw new ErroPedido(400, 'invalid name')
          if (habilidades.some((x) => x.nome === nome))
            throw new ErroPedido(409, `The skill /${nome} already exists.`)
          const h = criaHabilidade({
            nome,
            titulo: String(b.titulo ?? nome),
            descricao: String(b.descricao ?? ''),
            instrucao: String(b.instrucao ?? ''),
            agenteId: (b.agenteId as string | null) ?? null,
          })
          avisa({ tipo: 'habilidade', habilidade: h })
          return [201, h]
        }
        return [200, habilidades]
      }
      if (r3 === 'github' && m === 'POST') {
        const exemplo = [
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
              skills: exemplo.map((x) => ({ ...x, existe: habilidades.some((h) => h.nome === x.nome) })),
            },
          ]
        const querem = new Set((b.caminhos as string[] | undefined) ?? [])
        const criadas = exemplo
          .filter((x) => querem.has(x.caminho) && !habilidades.some((h) => h.nome === x.nome))
          .map((x) => {
            const h = criaHabilidade({
              nome: x.nome,
              titulo: x.titulo,
              descricao: x.descricao,
              instrucao: '1. Read the request.\n2. Follow the team steps.',
              agenteId: null,
            })
            avisa({ tipo: 'habilidade', habilidade: h })
            return h
          })
        return [201, { criadas, puladas: [] }]
      }
      if (r3 === 'importar' && m === 'POST') {
        let lida: ReturnType<typeof ofSkillMd>
        try {
          lida = ofSkillMd(String(b.texto ?? ''))
        } catch (x) {
          throw new ErroPedido(400, `Could not read the skill: ${(x as Error).message}.`)
        }
        const nome = nomeDeHabilidade(lida.nome)
        if (habilidades.some((x) => x.nome === nome))
          throw new ErroPedido(409, `The skill /${nome} already exists.`)
        const h = criaHabilidade({ ...lida, nome, agenteId: null })
        avisa({ tipo: 'habilidade', habilidade: h })
        return [201, h]
      }
      const h = exige(habilidades.find((x) => x.id === r3))
      if (m === 'DELETE') {
        habilidades.splice(habilidades.indexOf(h), 1)
        avisa({ tipo: 'habilidade', habilidade: h, removida: true })
        return [200, { ok: true }]
      }
      const nome = b.nome !== undefined ? nomeDeHabilidade(String(b.nome)) : h.nome
      if (nome !== h.nome && habilidades.some((x) => x.nome === nome))
        throw new ErroPedido(409, `The skill /${nome} already exists.`)
      Object.assign(h, b, { nome, atualizadoEm: agora() })
      avisa({ tipo: 'habilidade', habilidade: h })
      return [200, h]
    }
  }
  return undefined
}
