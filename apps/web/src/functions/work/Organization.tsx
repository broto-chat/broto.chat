import {
  type FindingType,
  type HousekeepingFinding,
  type HousekeepingPanel,
  readableSpace,
} from '@broto/types'
import { useState } from 'react'
import { housekeeping } from '../../client/housekeeping'
import { useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { useFetched } from '../../hooks/fetched'
import { Empty, Interruptor, Label, when } from '../../primitives/base'
import { Line } from '../../primitives/Line'
import { Failure, Skeleton } from '../../primitives/States'

const TYPE: Record<FindingType, Key> = {
  stalled_task: 'work.org.type.stalledTask',
  forgotten_task: 'work.org.type.forgottenTask',
  pending_copy: 'work.org.type.unsavedCopy',
  tight_disk: 'work.org.type.disk',
  brain: 'work.org.type.brain',
  archived_folder: 'work.org.type.archivedAgent',
}

function List({
  title,
  findings,
  renderDetail,
}: {
  title: string
  findings: HousekeepingFinding[]
  renderDetail: (a: HousekeepingFinding) => string
}) {
  const { t } = useT()
  if (!findings.length) return null
  return (
    <section className="cartao" aria-label={title}>
      <h3 className="pequeno discreto">{title}</h3>
      <ul className="lista-simples">
        {findings.map((a) => (
          <li key={a.id}>
            <Label kind="neutro">{t(TYPE[a.tipo])}</Label>
            <span>
              {a.motivo.charAt(0).toUpperCase() + a.motivo.slice(1)}
              <span className="discreto pequeno"> · {renderDetail(a)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Organization() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const [saving, setSaving] = useState(false)
  const house = useFetched(() => housekeeping.painel(ws), [ws], { aCada: 30_000 })
  const p = house.data
  if (!p) return house.failed ? <Failure level="h3" onTry={house.retry} /> : <Skeleton />
  const can = panel?.permissoes.includes('workspace.ajustes') ?? false
  const nome = (id: string | null) => panel?.agentes.find((a) => a.id === id)?.nome ?? t('work.org.anAgent')
  const waiting = p.achados.filter((a) => a.estado === 'asked' || a.estado === 'open')
  const withAgents = p.achados.filter((a) => a.estado === 'nudged')
  const postponed = p.achados.filter((a) => a.estado === 'snoozed')
  const busy = p.pastas.reduce((sum, m) => sum + m.pastaKb, 0)
  const enable = (v: boolean) => {
    setSaving(true)
    housekeeping
      .liga(ws, v)
      .then((next) => house.change(() => next))
      .catch(() => {})
      .finally(() => setSaving(false))
  }
  return (
    <div className="secoes-coluna organizacao">
      <div className="lista-ajustes">
        <Line
          title={p.ligada ? t('work.org.on') : t('work.org.off')}
          text={
            p.ligada
              ? `${t('work.org.onText')}${p.zeladorId ? ` ${t('work.org.askedBy', { name: nome(p.zeladorId) })}` : ''}`
              : t('work.org.offText')
          }
        >
          <Interruptor
            enabled={p.ligada}
            onChange={enable}
            label={t('work.org.on')}
            disabled={!can || saving}
          />
        </Line>
      </div>

      <div className="grade-numeros quatro">
        <div className="cartao">
          <p className="numero-grande">{waiting.length}</p>
          <p className="discreto">{t('work.org.waiting')}</p>
        </div>
        <div className="cartao">
          <p className="numero-grande">{withAgents.length}</p>
          <p className="discreto">{t('work.org.withAgents')}</p>
        </div>
        <div className="cartao">
          <p className="numero-grande">{postponed.length}</p>
          <p className="discreto">{t('work.org.later')}</p>
        </div>
        <div className="cartao">
          <p className="numero-grande">{readableSpace(busy)}</p>
          <p className="discreto">{t('work.org.inFolders')}</p>
        </div>
      </div>

      {!p.achados.length && !p.feitos.length && (
        <Empty title={t('work.org.allGood.title')} text={t('work.org.allGood.text')} state="idle" />
      )}

      <List
        title={t('work.org.waitingTitle')}
        findings={waiting}
        renderDetail={(a) => t('work.org.since', { when: when(a.criadoEm) })}
      />
      <List
        title={t('work.org.withAgentsTitle')}
        findings={withAgents}
        renderDetail={(a) =>
          a.ate
            ? t('work.org.looksAgain', { when: when(a.ate) })
            : t('work.org.since', { when: when(a.criadoEm) })
        }
      />
      <List
        title={t('work.org.laterTitle')}
        findings={postponed}
        renderDetail={(a) => (a.ate ? t('work.org.comesBack', { when: when(a.ate) }) : t('work.org.noDate'))}
      />

      {p.pastas.length > 0 && (
        <section className="cartao" aria-label={t('work.org.storage')}>
          <h3 className="pequeno discreto">{t('work.org.storage')}</h3>
          <ul className="lista-simples">
            {p.pastas.map((m) => (
              <li key={m.agenteId}>
                <span>
                  <strong>{nome(m.agenteId)}</strong> {readableSpace(m.pastaKb)}
                  <span className="discreto pequeno">
                    {m.trabalhosKb
                      ? ` · ${t('work.org.workCopies', { size: readableSpace(m.trabalhosKb) })}`
                      : ''}
                    {m.totalKb ? ` · ${t('work.org.freeDisk', { size: readableSpace(m.livreKb) })}` : ''} ·{' '}
                    {t('work.org.measured', { when: when(m.medidoEm) })}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {p.feitos.length > 0 && (
        <section className="cartao" aria-label={t('work.org.did')}>
          <h3 className="pequeno discreto">{t('work.org.did')}</h3>
          <ul className="lista-simples">
            {p.feitos.map((f) => (
              <li key={`${f.em}-${f.resumo}`}>
                {f.resumo}
                <span className="discreto pequeno"> · {when(f.em)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
