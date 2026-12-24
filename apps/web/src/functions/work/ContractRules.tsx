import type { OperationProject } from '@broto/types'

const variation = (now: number, before: number) => {
  const d = now - before
  if (!d) return 'igual em 30 dias'
  return `${d > 0 ? '+' : ''}${d} em 30 dias`
}

export function ContractRules({ projeto }: { projeto: OperationProject }) {
  if (projeto.regras === null) return null
  const serieses = projeto.evolucaoDasRegras
  const largest = Math.max(1, ...serieses.map((x) => x.regras))
  return (
    <span className="operacao-regras">
      {serieses.length > 1 && (
        <span
          className="operacao-regras-serie"
          role="img"
          aria-label={`Regras do contrato por dia: ${serieses.map((x) => x.regras).join(', ')}`}
        >
          {serieses.map((x) => (
            <span key={x.dia} style={{ height: `${Math.max(12, (x.regras / largest) * 100)}%` }} />
          ))}
        </span>
      )}
      <span>
        {projeto.regras} regras
        <span className="discreto">
          {' '}
          · {variation(projeto.regras, projeto.regrasNoInicio ?? projeto.regras)}
        </span>
      </span>
    </span>
  )
}
