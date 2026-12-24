import type { Run } from '@broto/types'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { emPausa, quandoVolta } from '../../comum/emPausa'
import { useT } from '../../comum/i18n'
import { Broto } from '../../primitivas/Broto'

export function AguardandoRespostas({ ativas }: { ativas: Run[] }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const fuso = useEstado((e) => e.painel?.workspace.ajustes.fuso) ?? 'America/Sao_Paulo'
  if (!ativas.length) return null
  const agora = Date.now()
  return (
    <section className="vivo-lista" aria-live="polite">
      {ativas.map((e) => {
        const a = agentes.find((x) => x.id === e.agenteId)
        const passo = e.passos.at(-1)?.texto.replace(/`/g, '')
        const pausa = emPausa(e, agora)
        const espera = e.estado === 'waiting'
        const titulo = espera
          ? t('chat.working.waitingForYou')
          : pausa
            ? t('chat.working.paused')
            : t('chat.working.working')
        const detalhe = pausa
          ? t('chat.working.resumeFrom', { quando: quandoVolta(e, fuso, agora) })
          : e.estado === 'queued'
            ? t('chat.working.starting')
            : (passo ?? e.titulo)
        return (
          <div key={e.id} className={`vivo-linha ${espera ? 'espera' : ''}`}>
            {a && (
              <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={28} />
            )}
            <div className="vivo-textos">
              <strong>
                {titulo}
                {!espera && !pausa && (
                  <span className="reticencias" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </strong>
              <span>
                {a ? `${a.nome} · ` : ''}
                {detalhe}
              </span>
              {!espera && !pausa && <span className="vivo-barra" aria-hidden="true" />}
            </div>
            {!espera && (
              <button
                type="button"
                className="botao botao-secundario botao-p"
                onClick={() => api.para(ws, e.id)}
              >
                {t('chat.working.stop')}
              </button>
            )}
          </div>
        )
      })}
    </section>
  )
}
