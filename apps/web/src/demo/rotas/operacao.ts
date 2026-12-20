import { montaLaco, montaOperacao, montaPrsDoPainel } from '@broto/tipos'
import {
  agentes,
  agora,
  autoriaDeExemplo,
  DIA,
  execucoes,
  HORA,
  pedidosDeExemplo,
  vereditosDeExemplo,
  verificacoesDeExemplo,
} from '../estado'
import type { Pedido, Resposta } from '../servidor'

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3] = p.partes
  switch (r2) {
    case 'operacao': {
      if (r3 === 'laco') {
        const repo = p.busca.get('repo') ?? ''
        const doRepo = verificacoesDeExemplo.filter((v) => v.dados.repositorio === repo)
        if (!doRepo.length) return [404, { erro: 'projeto sem verificações neste time' }]
        const site = repo === 'time-broto/site'
        const commits = Array.from({ length: site ? 96 : 14 }, (_, i) => ({
          em: agora() - i * (site ? 13 : 90) * HORA,
          titulo: site && i % 31 === 7 ? `Revert "feat: ajuste ${i}"` : `feat: entrega ${i}`,
        }))
        return [
          200,
          {
            ok: true,
            laco: montaLaco({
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
                  mensagem: 'como corrigir',
                })),
                confianca: { nivel: site ? 2 : 1 },
              },
              commits,
              verificacoes: doRepo.slice(0, 20).map((v) => v.dados.ok),
              agora: agora(),
            }),
          },
        ]
      }
      const ativos = new Set(['na_fila', 'rodando', 'esperando'])
      const fim = new Set(['pronta', 'falhou', 'parada'])
      return [
        200,
        montaOperacao({
          capacidade: 16,
          agentes,
          ativas: execucoes.filter((e) => ativos.has(e.estado)),
          terminadas: execucoes.filter((e) => fim.has(e.estado) && e.atualizadoEm >= agora() - DIA),
          verificacoes: verificacoesDeExemplo,
          prs: montaPrsDoPainel({
            vereditos: vereditosDeExemplo,
            pedidos: pedidosDeExemplo,
            autoria: autoriaDeExemplo,
            agentes,
            agora: agora(),
          }),
        }),
      ]
    }
  }
  return undefined
}
