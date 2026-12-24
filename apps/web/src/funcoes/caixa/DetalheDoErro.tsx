import { useT } from '../../comum/i18n'

export function DetalheDoErro({ texto }: { texto: string }) {
  const { t } = useT()
  return (
    <details className="caixa-detalhe">
      <summary className="discreto pequeno">{t('inbox.errorDetail')}</summary>
      <pre className="caixa-detalhe-texto">{texto}</pre>
    </details>
  )
}
