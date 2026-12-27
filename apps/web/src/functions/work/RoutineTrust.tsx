import { readGithubWhen } from '@broto/types'
import { useState } from 'react'
import { api, type RoutineDetail } from '../../client/api'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { approve } from '../../common/team'
import { Button, Interruptor } from '../../primitives/base'
import { Modal } from '../../primitives/Modal'

export function RoutineTrust({
  routine: r,
  changed,
}: {
  routine: RoutineDetail
  changed: (fresh: RoutineDetail) => void
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const me = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const panel = useAppState((e) => e.painel)
  const agent = panel?.agentes.find((a) => a.id === r.agenteId)
  const [asking, setAsking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!panel || !agent) return null
  const allowed = approve(panel, me, agent) && panel.permissoes.includes('rotinas.criar')
  const trusted = !!r.trustedSource
  const repo = r.gatilho === 'github' ? readGithubWhen(r.quando)?.repo : undefined
  const save = async (value: boolean) => {
    setAsking(false)
    setSaving(true)
    setFailed(false)
    try {
      changed(await api.trustRoutine(ws, r.id, value))
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }
  return (
    <section className="rotina-confianca" aria-label={t('work.routines.trust.title')}>
      <p className="campo-rotulo">{t('work.routines.trust.title')}</p>
      <div className="linha">
        <span>{t('work.routines.trust.option')}</span>
        <span className="espaco" />
        <Interruptor
          label={t('work.routines.trust.option')}
          enabled={trusted}
          disabled={!allowed || saving}
          onChange={(v) => (v ? setAsking(true) : save(false))}
        />
      </div>
      <p className="discreto pequeno">
        {trusted ? t('work.routines.trust.helpOn', { agent: agent.nome }) : t('work.routines.trust.helpOff')}
      </p>
      {!allowed && (
        <p className="discreto pequeno">{t('work.routines.trust.noPermission', { agent: agent.nome })}</p>
      )}
      {failed && (
        <p className="erro-texto" role="alert">
          {t('work.routines.trust.failed')}
        </p>
      )}
      {asking && (
        <Modal
          title={t('work.routines.trust.question', { routine: r.nome })}
          text={[
            t('work.routines.trust.confirmText', { agent: agent.nome }),
            ...(repo ? [t('work.routines.trust.githubWarning', { repo })] : []),
          ].join(' ')}
          onClose={() => setAsking(false)}
          footer={
            <>
              <Button tipo="fantasma" onClick={() => setAsking(false)}>
                {t('work.routines.cancel')}
              </Button>
              <Button tipo="principal" onClick={() => save(true)}>
                {t('work.routines.trust.confirm')}
              </Button>
            </>
          }
        />
      )}
    </section>
  )
}
