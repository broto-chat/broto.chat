import { useState } from 'react'
import { api } from '../../../cliente/api'
import { useT } from '../../../comum/i18n'
import { useLoad } from '../../../ganchos/load'
import { Button } from '../../../primitivas/base'
import { Icon } from '../../../primitivas/Icon'
import { Modal } from '../../../primitivas/Modal'

type Notas = Awaited<ReturnType<typeof api.notasVersao>>

export function Novidades() {
  const { t } = useT()
  const [n, setN] = useState<Notas | null>(null)
  useLoad(
    (vivo) =>
      api
        .notasVersao()
        .then((r) => vivo() && !r.visto && (r.versoes.length > 0 || r.passos.length > 0) && setN(r))
        .catch(() => {}),
    [],
  )
  if (!n) return null
  const entendi = () => {
    setN(null)
    api.vistoNotasVersao().catch(() => {})
  }
  const varias = n.versoes.length > 1
  return (
    <Modal
      titulo={
        varias ? t('settings.server.news.titleMany') : t('settings.server.news.title', { versao: n.versao })
      }
      {...(n.desde ? { texto: t('settings.server.news.fromTo', { desde: n.desde, versao: n.versao }) } : {})}
      fecha={entendi}
      rodape={
        <>
          <span className="espaco" />
          <Button tipo="principal" onClick={entendi}>
            {t('settings.server.news.gotIt')}
          </Button>
        </>
      }
    >
      {n.passos.length > 0 && (
        <section className="novidades-passos" aria-label={t('settings.server.news.afterUpdate')}>
          <h3>
            <Icon nome="aviso" tamanho={14} />
            {t('settings.server.news.afterUpdate')}
          </h3>
          <ul>
            {n.passos.map((p) => (
              <li key={p.tipo}>
                <span>{p.texto}</span>
                {p.ir && (
                  <Button
                    tipo="fantasma"
                    pequeno
                    onClick={() => {
                      entendi()
                      window.dispatchEvent(new CustomEvent('broto:ir', { detail: p.ir }))
                    }}
                  >
                    {t('settings.server.news.open')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {n.versoes.map((v) => (
        <section key={v.versao} className="novidades-versao">
          {varias && <h3>{v.versao}</h3>}
          <ul className="notas-versao-lista">
            {v.notas.map((nota) => (
              <li key={nota}>{nota}</li>
            ))}
          </ul>
        </section>
      ))}
    </Modal>
  )
}
