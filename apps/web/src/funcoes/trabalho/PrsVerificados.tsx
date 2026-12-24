import { type EstadoPrNoPainel, NOMES_DA_AUTORIA, NOMES_DO_ESTADO_DO_PR, type PrNoPainel } from '@broto/tipos'
import { useT } from '../../comum/i18n'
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
  const { t } = useT()
  if (!prs.length) return <p className="discreto pequeno">{t('work.prs.none')}</p>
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
              {t('work.prs.author', {
                list: pr.autores.length
                  ? pr.autores
                      .map((a) => `${a.nome} (${a.papeis.map((p) => NOMES_DA_AUTORIA[p]).join(', ')})`)
                      .join('; ')
                  : t('work.prs.unknownAuthor'),
              })}
            </span>
            <span>{t('work.prs.verifier', { name: pr.verificador?.nome ?? t('work.prs.nobody') })}</span>
          </div>
          {pr.motivo && (
            <p className="operacao-pr-motivo pequeno">
              {pr.veredito === 'approve' ? t('work.prs.approved') : t('work.prs.rejected')}: {pr.motivo}
            </p>
          )}
        </li>
      ))}
    </ul>
  )
}
