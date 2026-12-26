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
  titulo,
  achados,
  detalhe,
}: {
  titulo: string
  achados: HousekeepingFinding[]
  detalhe: (a: HousekeepingFinding) => string
}) {
  const { t } = useT()
  if (!achados.length) return null
  return (
    <section className="cartao" aria-label={titulo}>
      <h3 className="pequeno discreto">{titulo}</h3>
      <ul className="lista-simples">
        {achados.map((a) => (
          <li key={a.id}>
            <Label papel="neutro">{t(TYPE[a.tipo])}</Label>
            <span>
              {a.motivo.charAt(0).toUpperCase() + a.motivo.slice(1)}
              <span className="discreto pequeno"> · {detalhe(a)}</span>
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
  if (!p) return house.failed ? <Failure nivel="h3" aoTentar={house.retry} /> : <Skeleton />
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
          titulo={p.ligada ? t('work.org.on') : t('work.org.off')}
          texto={
            p.ligada
              ? `${t('work.org.onText')}${p.zeladorId ? ` ${t('work.org.askedBy', { name: nome(p.zeladorId) })}` : ''}`
              : t('work.org.offText')
          }
        >
          <Interruptor ligado={p.ligada} muda={enable} rotulo={t('work.org.on')} desligado={!can || saving} />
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
        <Empty titulo={t('work.org.allGood.title')} texto={t('work.org.allGood.text')} estado="idle" />
      )}

      <List
        titulo={t('work.org.waitingTitle')}
        achados={waiting}
        detalhe={(a) => t('work.org.since', { when: when(a.criadoEm) })}
      />
      <List
        titulo={t('work.org.withAgentsTitle')}
        achados={withAgents}
        detalhe={(a) =>
          a.ate
            ? t('work.org.looksAgain', { when: when(a.ate) })
            : t('work.org.since', { when: when(a.criadoEm) })
        }
      />
      <List
        titulo={t('work.org.laterTitle')}
        achados={postponed}
        detalhe={(a) => (a.ate ? t('work.org.comesBack', { when: when(a.ate) }) : t('work.org.noDate'))}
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
