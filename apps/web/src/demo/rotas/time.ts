import { claudeCodePackage, readPackage } from '@broto/types'
import {
  agentes,
  cofre,
  conversas,
  ErroPedido,
  entregas,
  eventos,
  habilidades,
  memorias,
  mensagens,
  pessoas,
  rotinas,
  tarefas,
  ws,
} from '../estado'
import type { Pedido, Resposta } from '../servidor'

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  switch (r2) {
    case 'time': {
      if (r3 === 'importados') return [200, { pacotes: [] }]
      if (r3 === 'claude-code' && r4 === 'github')
        return [
          200,
          {
            pacote: claudeCodePackage(
              [
                {
                  caminho: '.claude/agents/code-reviewer.md',
                  conteudo:
                    '---\nname: code-reviewer\ndescription: Reviews the diff before the PR\n---\nReview the diff with an adversarial eye.',
                },
                {
                  caminho: '.claude/skills/deploy/SKILL.md',
                  conteudo: '---\nname: deploy\ndescription: Publishes the release\n---\n1. Run the tests.',
                },
                {
                  caminho: 'CLAUDE.md',
                  conteudo: '# Example project\nUse bun and run the tests before the PR.',
                },
              ],
              { ref: 'github.com/exemplo/app', nome: 'exemplo/app' },
            ),
            falhas: [],
            cortadas: 0,
          },
        ]
      if (r3 === 'previa' || r3 === 'importar') {
        const lido = readPackage((b as { arquivo?: unknown }).arquivo)
        if (!lido.ok) throw new ErroPedido(400, lido.erro)
        const pk = lido.pacote
        const itens = [
          ...pk.habilidades.map((h) => ({
            tipo: 'habilidade',
            chave: h.chave,
            rotulo: `/${h.markdown.match(/name:\s*([\w-]+)/)?.[1] ?? h.chave}`,
            acao: 'criar',
          })),
          ...pk.agentes.map((x) => ({ tipo: 'agente', chave: x.chave, rotulo: x.nome, acao: 'criar' })),
          ...pk.canais.map((c) => ({ tipo: 'canal', chave: c.chave, rotulo: `#${c.nome}`, acao: 'criar' })),
          ...pk.rotinas.map((r) => ({
            tipo: 'rotina',
            chave: r.chave,
            rotulo: r.nome,
            acao: 'criar',
            desligada: true,
          })),
          ...pk.memorias.map((x) => ({
            tipo: 'memoria',
            chave: x.chave,
            rotulo: (x.titulo ?? x.texto).slice(0, 80),
            acao: 'criar',
          })),
        ]
        if (r3 === 'importar')
          throw new ErroPedido(409, 'In the demo this only works in the installed version.')
        return [
          200,
          {
            de: lido.de,
            origem: pk.origem,
            pacote: pk,
            itens,
            deFora: pk.deFora,
            cerebro: { provedor: 'demo', modelo: 'demo' },
          },
        ]
      }
      break
    }
    case 'exportar':
      return [
        200,
        {
          formato: 'broto.chat/1',
          exportadoEm: new Date().toISOString(),
          workspace: ws,
          membros: pessoas,
          agentes: agentes.map((a) => ({ ...a, memorias: memorias.filter((x) => x.agenteId === a.id) })),
          conversas: conversas.map((c) => ({
            ...c,
            mensagens: mensagens.filter((x) => x.conversaId === c.id),
          })),
          tarefas,
          rotinas: rotinas.map(({ token: _, ...x }) => x),
          habilidades,
          entregas,
          cofre,
          auditoria: eventos,
        },
      ]
  }
  return undefined
}
