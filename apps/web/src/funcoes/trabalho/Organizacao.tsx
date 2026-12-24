import {
  type FindingType,
  type HousekeepingFinding,
  type HousekeepingPanel,
  readableSpace,
} from '@broto/types'
import { useState } from 'react'
import { housekeeping } from '../../cliente/housekeeping'
import { useEstado } from '../../cliente/store'
import { type Key, useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Etiqueta, Interruptor, quando, Vazio } from '../../primitivas/base'
import { Linha } from '../../primitivas/Linha'

const TIPO: Record<FindingType, Key> = {
  stalled_task: 'work.org.type.stalledTask',
  forgotten_task: 'work.org.type.forgottenTask',
  pending_copy: 'work.org.type.unsavedCopy',
  tight_disk: 'work.org.type.disk',
  brain: 'work.org.type.brain',
  archived_folder: 'work.org.type.archivedAgent',
}

function Lista({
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
            <Etiqueta papel="neutro">{t(TIPO[a.tipo])}</Etiqueta>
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

export function Organizacao() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [p, setP] = useState<HousekeepingPanel | null>(null)
  const [salvando, setSalvando] = useState(false)
  useCarrega(
    (vivo) =>
      housekeeping
        .painel(ws)
        .then((x) => vivo() && setP(x))
        .catch(() => {}),
    [ws],
    { aCada: 30_000 },
  )
  if (!p) return null
  const pode = painel?.permissoes.includes('workspace.ajustes') ?? false
  const nome = (id: string | null) => painel?.agentes.find((a) => a.id === id)?.nome ?? t('work.org.anAgent')
  const esperando = p.achados.filter((a) => a.estado === 'asked' || a.estado === 'open')
  const comAgentes = p.achados.filter((a) => a.estado === 'nudged')
  const adiados = p.achados.filter((a) => a.estado === 'snoozed')
  const ocupado = p.pastas.reduce((soma, m) => soma + m.pastaKb, 0)
  const liga = (v: boolean) => {
    setSalvando(true)
    housekeeping
      .liga(ws, v)
      .then(setP)
      .catch(() => {})
      .finally(() => setSalvando(false))
  }
  return (
    <div className="secoes-coluna organizacao">
      <div className="lista-ajustes">
        <Linha
          titulo={p.ligada ? t('work.org.on') : t('work.org.off')}
          texto={
            p.ligada
              ? `${t('work.org.onText')}${p.zeladorId ? ` ${t('work.org.askedBy', { name: nome(p.zeladorId) })}` : ''}`
              : t('work.org.offText')
          }
        >
          <Interruptor
            ligado={p.ligada}
            muda={liga}
            rotulo={t('work.org.on')}
            desligado={!pode || salvando}
          />
        </Linha>
      </div>

      <div className="grade-numeros quatro">
        <div className="cartao">
          <p className="numero-grande">{esperando.length}</p>
          <p className="discreto">{t('work.org.waiting')}</p>
        </div>
        <div className="cartao">
          <p className="numero-grande">{comAgentes.length}</p>
          <p className="discreto">{t('work.org.withAgents')}</p>
        </div>
        <div className="cartao">
          <p className="numero-grande">{adiados.length}</p>
          <p className="discreto">{t('work.org.later')}</p>
        </div>
        <div className="cartao">
          <p className="numero-grande">{readableSpace(ocupado)}</p>
          <p className="discreto">{t('work.org.inFolders')}</p>
        </div>
      </div>

      {!p.achados.length && !p.feitos.length && (
        <Vazio titulo={t('work.org.allGood.title')} texto={t('work.org.allGood.text')} estado="idle" />
      )}

      <Lista
        titulo={t('work.org.waitingTitle')}
        achados={esperando}
        detalhe={(a) => t('work.org.since', { when: quando(a.criadoEm) })}
      />
      <Lista
        titulo={t('work.org.withAgentsTitle')}
        achados={comAgentes}
        detalhe={(a) =>
          a.ate
            ? t('work.org.looksAgain', { when: quando(a.ate) })
            : t('work.org.since', { when: quando(a.criadoEm) })
        }
      />
      <Lista
        titulo={t('work.org.laterTitle')}
        achados={adiados}
        detalhe={(a) => (a.ate ? t('work.org.comesBack', { when: quando(a.ate) }) : t('work.org.noDate'))}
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
                    {t('work.org.measured', { when: quando(m.medidoEm) })}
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
                <span className="discreto pequeno"> · {quando(f.em)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
