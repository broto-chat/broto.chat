import { useT } from '../../comum/i18n'

const LINHAS = [1, 2, 3, 4, 5, 6, 7]

export function CaixaCarregando() {
  const { t } = useT()
  return (
    <div className="cxa" aria-busy="true">
      <header className="cxa-topo">
        <h1>{t('inbox.title')}</h1>
      </header>
      <div className="cxa-paineis cxa-fantasma" aria-hidden="true">
        <div className="cxa-lista">
          {LINHAS.map((n) => (
            <div key={n} className="fantasma-linha">
              <i />
              <span>
                <b />
                <b />
              </span>
            </div>
          ))}
        </div>
        <div className="cxa-fantasma-previa">
          <div className="fantasma-linha">
            <i />
            <span>
              <b />
              <b />
            </span>
          </div>
          <div className="fantasma-cartao">
            <b />
            <b />
            <b />
          </div>
          <b />
          <b />
          <b />
        </div>
      </div>
    </div>
  )
}
