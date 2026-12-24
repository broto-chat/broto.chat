import type { Skill, SkillToActivate } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { useEstado } from '../../client/store'
import { useT } from '../../common/i18n'
import { useLoad } from '../../hooks/load'
import { Button } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { SkillOriginLink, SkillRequestList, SkillText } from './SkillReading'

export function ToReview({
  activated,
  discard,
}: {
  activated: (h: Skill) => void
  discard: (h: Skill) => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [proposals, setProposals] = useState<Skill[]>([])
  const [open, setOpen] = useState('')
  const [error, setError] = useState('')
  useLoad(
    async (alive) => {
      try {
        const all = await api.habilidades(ws)
        if (alive()) setProposals(all.filter((h) => h.estado === 'proposed'))
      } catch (x) {
        if (alive()) setError((x as Error).message)
      }
    },
    [ws],
    { aviso: (a) => a.tipo === 'habilidade' },
  )
  if (error) return <p className="erro-texto">{error}</p>
  if (!proposals.length) return null
  return (
    <section className="habilidades-revisar">
      <header>
        <h2>{t('library.skills.toReview')}</h2>
        <span>{t('library.skills.toReviewHint')}</span>
      </header>
      <ul>
        {proposals.map((h) => (
          <li key={h.id}>
            <div className="habilidade-topo">
              <span className="habilidade-caixa" aria-hidden="true">
                <Icon nome="raio" tamanho={16} />
              </span>
              <div>
                <h3>{h.titulo}</h3>
                <code>/{h.nome}</code>
              </div>
              <Button
                pequeno
                aria-expanded={open === h.id}
                aria-label={t(open === h.id ? 'library.skills.closeOne' : 'library.skills.readOne', {
                  name: h.nome,
                })}
                onClick={() => setOpen(open === h.id ? '' : h.id)}
              >
                {open === h.id ? t('library.skills.closeText') : t('library.skills.read')}
              </Button>
            </div>
            {h.descricao && <p>{h.descricao}</p>}
            {h.origem && <SkillOriginLink origem={h.origem} />}
            {open === h.id && (
              <Reading
                key={h.atualizadoEm}
                skill={h}
                activated={() => activated(h)}
                discard={() => discard(h)}
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function Reading({
  skill,
  activated,
  discard,
}: {
  skill: Skill
  activated: () => void
  discard: () => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [review, setReview] = useState<SkillToActivate | null>(null)
  const [reads, setReads] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useLoad(
    async (alive) => {
      try {
        const r = await api.revisaoHabilidade(ws, skill.id)
        if (alive()) setReview(r)
      } catch (x) {
        if (alive()) setError((x as Error).message)
      }
    },
    [ws, skill.id, reads],
  )
  const activate = async () => {
    if (!review) return
    setError('')
    setBusy(true)
    try {
      await api.ativaHabilidade(ws, skill.id, review.lida)
      activated()
    } catch (x) {
      setError((x as Error).message)
      setReads((n) => n + 1)
      setBusy(false)
    }
  }
  return (
    <>
      {review && (
        <>
          <SkillRequestList pede={review.pede} linhas={review.linhas} />
          <SkillText {...review} />
        </>
      )}
      {error && <p className="erro-texto">{error}</p>}
      <div className="linha">
        <span className="espaco" />
        <Button tipo="fantasma" pequeno onClick={discard}>
          {t('library.skills.discard')}
        </Button>
        <Button tipo="principal" pequeno icone="ok" disabled={!review || busy} onClick={activate}>
          {t('library.skills.activate')}
        </Button>
      </div>
    </>
  )
}
