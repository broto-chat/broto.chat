import { type EstadoPrNoPainel, NOMES_DA_AUTORIA, NOMES_DO_ESTADO_DO_PR, type PrNoPainel } from '@broto/tipos'
import { Etiqueta, type Papel, quando } from '../../primitivas/base'

const PAPEL_DO_ESTADO: Record<EstadoPrNoPainel, Papel> = {
  esperando: 'atencao',
  aprovado: 'pronto',
  reprovado: 'erro',
  vencido: 'neutro',
  sem_verificador: 'risco',
}

export function PrsVerificados({
  prs,
  comRepositorio = true,
}: {
  prs: PrNoPainel[]
  comRepositorio?: boolean
}) {
  if (!prs.length)
    return (
      <p className="discreto pequeno">
        Nenhum PR passou pelo verificador nos últimos 7 dias. Nos níveis 2 e 3, quando um agente tenta juntar,
        o broto pede a um colega que não escreveu o código para verificar.
      </p>
    )
  return (
    <ul className="operacao-prs">
      {prs.map((pr) => (
        <li key={`${pr.repositorio}#${pr.numero}`} className="operacao-pr">
          <div className="operacao-pr-linha">
            <strong>PR {pr.numero}</strong>
            {comRepositorio && <span className="operacao-repo discreto">{pr.repositorio}</span>}
            <Etiqueta papel={PAPEL_DO_ESTADO[pr.estado]}>{NOMES_DO_ESTADO_DO_PR[pr.estado]}</Etiqueta>
            <span className="discreto pequeno">{quando(pr.em)}</span>
          </div>
          <div className="operacao-pr-linha discreto pequeno">
            <span>
              Autor:{' '}
              {pr.autores.length
                ? pr.autores
                    .map((a) => `${a.nome} (${a.papeis.map((p) => NOMES_DA_AUTORIA[p]).join(', ')})`)
                    .join('; ')
                : 'o broto não viu quem escreveu'}
            </span>
            <span>Verificador: {pr.verificador?.nome ?? 'ninguém ainda'}</span>
          </div>
          {pr.motivo && (
            <p className="operacao-pr-motivo pequeno">
              {pr.veredito === 'aprova' ? 'Aprovou' : 'Reprovou'}: {pr.motivo}
            </p>
          )}
        </li>
      ))}
    </ul>
  )
}
