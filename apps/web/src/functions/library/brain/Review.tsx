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
  notes,
  health,
  rules,
  author,
  onOpen,
  onEdit,
}: {
  notes: WikiPage[]
  health: BrainHealth
  rules: BrainRules
  author: CommonAuthor
  onOpen: (p: WikiPage | Seen | null) => void
  onEdit: (p: WikiPage) => void
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [error, setError] = useState('')
  const items = notes.filter((n) => health.sugeridas.includes(n.id) || health.propostas.includes(n.id))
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
      <CommonReturn onOpen={onOpen} />
      <h2>{t('library.brain.toReview')}</h2>
      <p className="discreto">{t('library.review.hint')}</p>
      {error && (
        <p className="erro-texto" role="alert">
          {error}
        </p>
      )}
      {items.length === 0 ? (
        <div className="cerebro-vazio">
          <Broto color="vert" expression="content" size={64} />
          <p className="discreto">{t('library.review.nothing')}</p>
        </div>
      ) : (
        <ul className="cerebro-cartoes">
          {items.map((n) => {
            const tp = typeOf(rules, n.tipo)
            const suggested = n.estado === 'suggested'
            const who = suggested
              ? author(n.autorTipo, n.autorId)
              : author('agent', n.proposta?.agenteId ?? null)
            return (
              <li key={n.id} className="cerebro-cartao">
                <div className="linha">
                  <ChipType type={tp} />
                  <Label kind={suggested ? 'ia' : 'atencao'}>
                    {suggested ? t('library.review.newNote') : t('library.brain.change')}
                  </Label>
                  <span className="espaco" />
                  <span className="discreto pequeno">
                    {who?.nome ?? t('library.review.anAgent')} ·{' '}
                    {when(suggested ? n.criadoEm : (n.proposta?.em ?? n.criadoEm))}
                  </span>
                </div>
                <button type="button" className="cerebro-cartao-titulo" onClick={() => onOpen(n)}>
                  {suggested ? n.titulo : (n.proposta?.titulo ?? n.titulo)}
                </button>
                <p className="discreto">{suggested ? n.resumo : n.proposta?.motivo || n.proposta?.resumo}</p>
                {!suggested && n.proposta && (
                  <Difference
                    before={`${n.resumo}\n\n${n.corpo}`}
                    after={`${n.proposta.resumo}\n\n${n.proposta.corpo}`}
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
                    <Button pequeno tipo="secundario" icone="lapis" onClick={() => onEdit(n)}>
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
