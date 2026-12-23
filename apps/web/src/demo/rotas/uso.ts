import { agora, DIA, execucoes } from '../estado'
import type { Pedido, Resposta } from '../servidor'

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3] = p.partes
  switch (r2) {
    case 'usage': {
      if (r3 !== 'plan') return undefined
      const estado = localStorage.getItem('broto-demo-plano') ?? 'conectado'
      const periodo = (execucoes: number, entrada: number, saida: number, equivalente: number | null) => ({
        execucoes,
        entrada,
        saida,
        equivalente,
      })
      const uso = {
        hoje: periodo(12, 48200, 9100, 1.42),
        seteDias: periodo(61, 240500, 51200, 7.9),
        mes: periodo(188, 810000, 172000, 26.35),
        versaoPrecos: 'demo',
      }
      if (estado === 'vazio') return [200, { conexao: { estado: 'sem_plano' }, ...uso }]
      return [
        200,
        {
          conexao: {
            estado,
            conta: { id: 'ci-plano', apelido: 'Claude pessoal', plano: 'Max' },
            limiteAte: estado === 'limite' ? agora() + 2 * 3600_000 : null,
          },
          ...uso,
        },
      ]
    }
    case 'uso': {
      if (r3 === 'diario') {
        const dias = Math.min(90, Number(p.busca.get('dias') ?? 30) || 30)
        const desde = agora() - dias * DIA
        const por = new Map<
          string,
          { dia: string; agenteId: string; execucoes: number; entrada: number; saida: number }
        >()
        for (const e of execucoes) {
          if (e.criadoEm < desde) continue
          const d = new Date(e.criadoEm)
          const dia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
          const k = `${dia}|${e.agenteId}`
          const u = por.get(k) ?? { dia, agenteId: e.agenteId, execucoes: 0, entrada: 0, saida: 0 }
          u.execucoes++
          u.entrada += e.tokensEntrada
          u.saida += e.tokensSaida
          por.set(k, u)
        }
        return [200, [...por.values()].sort((x, y) => x.dia.localeCompare(y.dia))]
      }
      const dias = Math.min(90, Number(p.busca.get('dias') ?? 7) || 7)
      const desde = agora() - dias * DIA
      const por = new Map<string, { agenteId: string; execucoes: number; entrada: number; saida: number }>()
      for (const e of execucoes) {
        if (e.criadoEm < desde) continue
        const u = por.get(e.agenteId) ?? { agenteId: e.agenteId, execucoes: 0, entrada: 0, saida: 0 }
        u.execucoes++
        u.entrada += e.tokensEntrada
        u.saida += e.tokensSaida
        por.set(e.agenteId, u)
      }
      return [200, [...por.values()]]
    }
  }
  return undefined
}
