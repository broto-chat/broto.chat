import type { RequestRecord, ResponseRecord } from '../server'
import { aiAccounts, DAY, now, runs } from '../state'

export function usageRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3] = p.partes
  switch (r2) {
    case 'usage': {
      if (r3 !== 'plan') return undefined
      const state = localStorage.getItem('broto-demo-plano') ?? 'conectado'
      const period = (runs: number, input: number, output: number, equivalent: number | null) => ({
        execucoes: runs,
        entrada: input,
        saida: output,
        equivalente: equivalent,
      })
      const usage = {
        hoje: period(12, 48200, 9100, 1.42),
        seteDias: period(61, 240500, 51200, 7.9),
        mes: period(188, 810000, 172000, 26.35),
        versaoPrecos: 'demo',
      }
      if (state === 'vazio') return [200, { conexao: { estado: 'sem_plano' }, ...usage }]
      return [
        200,
        {
          conexao: {
            estado: state === 'servidor' ? 'conectado' : state,
            conta:
              state === 'servidor'
                ? { id: null, apelido: '', plano: 'max' }
                : { id: 'ci-plano', apelido: 'Claude pessoal', plano: 'Max' },
            limiteAte: state === 'limite' ? now() + 2 * 3600_000 : null,
          },
          ...usage,
        },
      ]
    }
    case 'uso': {
      if (r3 === 'agregado') {
        const lines = aiAccounts.slice(0, 1).map((c) => ({
          conta: { id: c.id, apelido: c.apelido },
          execucoes: 48,
          entrada: 210400,
          saida: 41800,
        }))
        return [200, { linhas: lines }]
      }
      if (r3 === 'diario') {
        const days = Math.min(90, Number(p.busca.get('dias') ?? 30) || 30)
        const since = now() - days * DAY
        const by = new Map<
          string,
          { dia: string; agenteId: string; execucoes: number; entrada: number; saida: number }
        >()
        for (const e of runs) {
          if (e.criadoEm < since) continue
          const d = new Date(e.criadoEm)
          const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
          const k = `${day}|${e.agenteId}`
          const u = by.get(k) ?? { dia: day, agenteId: e.agenteId, execucoes: 0, entrada: 0, saida: 0 }
          u.execucoes++
          u.entrada += e.tokensEntrada
          u.saida += e.tokensSaida
          by.set(k, u)
        }
        return [200, [...by.values()].sort((x, y) => x.dia.localeCompare(y.dia))]
      }
      const days = Math.min(90, Number(p.busca.get('dias') ?? 7) || 7)
      const since = now() - days * DAY
      const by = new Map<string, { agenteId: string; execucoes: number; entrada: number; saida: number }>()
      for (const e of runs) {
        if (e.criadoEm < since) continue
        const u = by.get(e.agenteId) ?? { agenteId: e.agenteId, execucoes: 0, entrada: 0, saida: 0 }
        u.execucoes++
        u.entrada += e.tokensEntrada
        u.saida += e.tokensSaida
        by.set(e.agenteId, u)
      }
      return [200, [...by.values()]]
    }
  }
  return undefined
}
