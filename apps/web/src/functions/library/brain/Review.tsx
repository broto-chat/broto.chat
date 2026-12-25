import { type BrainHealth, type BrainRules, typeOf, type WikiPage } from '@broto/types'
import { useState } from 'react'
import { api } from '../../../client/api'
import { useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { Broto } from '../../../primitives/Broto'
import { Button, Label, when } from '../../../primitives/base'
import { ChipType, type CommonAuthor, CommonReturn, type Seen } from './common'
import { Difference } from './Editor'

export function Review({
  notas,
  saude,
  regras,
  autor,
  abre,
  edita,
}: {
  notas: WikiPage[]
  saude: BrainHealth
  regras: BrainRules
  autor: CommonAuthor
  abre: (p: WikiPage | Seen | null) => void
  edita: (p: WikiPage) => void
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [error, setError] = useState('')
  const items = notas.filter((n) => saude.sugeridas.includes(n.id) || saude.propostas.includes(n.id))
  const age = async (f: () => Promise<unknown>) => {
    setError('')
    try {
      await f()
    } catch (x) {
      setError((x as Error).message)
    }
  }
  return (
    <div className="cerebro-vista">
      <CommonReturn abre={abre} />
      <h2>{t('library.brain.toReview')}</h2>
      <p className="discreto">{t('library.review.hint')}</p>
      {error && (
        <p className="erro-texto" role="alert">
          {error}
        </p>
      )}
      {items.length === 0 ? (
        <div className="cerebro-vazio">
          <Broto cor="vert" expressao="content" tamanho={64} />
          <p className="discreto">{t('library.review.nothing')}</p>
        </div>
      ) : (
        <ul className="cerebro-cartoes">
          {items.map((n) => {
            const tp = typeOf(regras, n.tipo)
            const suggested = n.estado === 'suggested'
            const who = suggested
              ? autor(n.autorTipo, n.autorId)
              : autor('agent', n.proposta?.agenteId ?? null)
            return (
              <li key={n.id} className="cerebro-cartao">
                <div className="linha">
                  <ChipType tipo={tp} />
                  <Label papel={suggested ? 'ia' : 'atencao'}>
                    {suggested ? t('library.review.newNote') : t('library.brain.change')}
                  </Label>
                  <span className="espaco" />
                  <span className="discreto pequeno">
                    {who?.nome ?? t('library.review.anAgent')} ·{' '}
                    {when(suggested ? n.criadoEm : (n.proposta?.em ?? n.criadoEm))}
                  </span>
                </div>
                <button type="button" className="cerebro-cartao-titulo" onClick={() => abre(n)}>
                  {suggested ? n.titulo : (n.proposta?.titulo ?? n.titulo)}
                </button>
                <p className="discreto">{suggested ? n.resumo : n.proposta?.motivo || n.proposta?.resumo}</p>
                {!suggested && n.proposta && (
                  <Difference
                    antes={`${n.resumo}\n\n${n.corpo}`}
                    depois={`${n.proposta.resumo}\n\n${n.proposta.corpo}`}
                  />
                )}
                <div className="linha">
                  <Button
                    pequeno
                    tipo="principal"
                    onClick={() => age(() => api.revisaNota(ws, n.id, 'aceitar'))}
                  >
                    {t('library.review.accept')}
                  </Button>
                  {suggested && (
                    <Button pequeno tipo="secundario" icone="lapis" onClick={() => edita(n)}>
                      {t('library.review.editFirst')}
                    </Button>
                  )}
                  <Button
                    pequeno
                    tipo="fantasma"
                    onClick={() => age(() => api.revisaNota(ws, n.id, 'descartar'))}
                  >
                    {t('library.review.discard')}
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
