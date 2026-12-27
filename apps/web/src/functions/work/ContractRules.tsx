import type { OperationProject } from '@broto/types'

const variation = (now: number, before: number) => {
  const d = now - before
  if (!d) return 'igual em 30 dias'
  return `${d > 0 ? '+' : ''}${d} em 30 dias`
}

export function ContractRules({ project }: { project: OperationProject }) {
  if (project.regras === null) return null
  const serieses = project.evolucaoDasRegras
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
        {project.regras} regras
        <span className="discreto">
          {' '}
          · {variation(project.regras, project.regrasNoInicio ?? project.regras)}
        </span>
      </span>
    </span>
  )
}
