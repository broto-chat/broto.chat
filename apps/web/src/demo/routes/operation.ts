import { buildLoop, buildOperation, buildPanelPrs } from '@broto/types'
import type { RequestRecord, ResponseRecord } from '../server'
import {
  agents,
  DAY,
  exampleAuthorship,
  exampleChecks,
  exampleRequests,
  exampleVerdicts,
  HOUR,
  now,
  runs,
} from '../state'

export function operationRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3] = p.partes
  switch (r2) {
    case 'operacao': {
      if (r3 === 'laco') {
        const repo = p.busca.get('repo') ?? ''
        const fromRepo = exampleChecks.filter((v) => v.dados.repositorio === repo)
        if (!fromRepo.length) return [404, { erro: 'project with no checks on this team' }]
        const site = repo === 'time-broto/site'
        const commits = Array.from({ length: site ? 96 : 14 }, (_, i) => ({
          em: now() - i * (site ? 13 : 90) * HOUR,
          titulo: site && i % 31 === 7 ? `Revert "feat: tweak ${i}"` : `feat: delivery ${i}`,
        }))
        return [
          200,
          {
            ok: true,
            laco: buildLoop({
              repositorio: repo,
              principal: 'main',
              contrato: {
                versao: 1,
                portoes: [
                  { nome: 'testes', comando: 'bun test' },
                  { nome: 'tipos', comando: 'bun run typecheck' },
                ],
                regras: Array.from({ length: site ? 23 : 4 }, (_, i) => ({
                  id: `regra-${i}`,
                  padrao: 'x',
                  arquivos: ['src'],
                  mensagem: 'how to fix',
                })),
                confianca: { nivel: site ? 2 : 1 },
              },
              commits,
              verificacoes: fromRepo.slice(0, 20).map((v) => v.dados.ok),
              agora: now(),
            }),
          },
        ]
      }
      const active = new Set(['queued', 'running', 'waiting'])
      const end = new Set(['ready', 'failed', 'stopped'])
      return [
        200,
        buildOperation({
          capacidade: 16,
          agentes: agents,
          ativas: runs.filter((e) => active.has(e.estado)),
          terminadas: runs.filter((e) => end.has(e.estado) && e.atualizadoEm >= now() - DAY),
          verificacoes: exampleChecks,
          prs: buildPanelPrs({
            vereditos: exampleVerdicts,
            pedidos: exampleRequests,
            autoria: exampleAuthorship,
            agentes: agents,
            agora: now(),
          }),
        }),
      ]
    }
  }
  return undefined
}
