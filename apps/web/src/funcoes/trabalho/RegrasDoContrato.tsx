import type { ProjetoNaOperacao } from '@broto/tipos'

const variacao = (agora: number, antes: number) => {
  const d = agora - antes
  if (!d) return 'igual em 30 dias'
  return `${d > 0 ? '+' : ''}${d} em 30 dias`
}

export function RegrasDoContrato({ projeto }: { projeto: ProjetoNaOperacao }) {
  if (projeto.regras === null) return null
  const serie = projeto.evolucaoDasRegras
  const maior = Math.max(1, ...serie.map((x) => x.regras))
  return (
    <span className="operacao-regras">
      {serie.length > 1 && (
        <span
          className="operacao-regras-serie"
          role="img"
          aria-label={`Regras do contrato por dia: ${serie.map((x) => x.regras).join(', ')}`}
        >
          {serie.map((x) => (
            <span key={x.dia} style={{ height: `${Math.max(12, (x.regras / maior) * 100)}%` }} />
          ))}
        </span>
      )}
      <span>
        {projeto.regras} regras
        <span className="discreto">
          {' '}
          · {variacao(projeto.regras, projeto.regrasNoInicio ?? projeto.regras)}
        </span>
      </span>
    </span>
  )
}
