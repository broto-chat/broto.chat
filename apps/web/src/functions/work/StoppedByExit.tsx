import { canSpeak, type StoppedWatcher } from '@broto/types'
import { type ReactNode, useState } from 'react'
import { api, type RoutineDetail } from '../../client/api'
import { useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { OneTimeUrl } from '../../common/NewRoutine'
import { maintains, myContext } from '../../common/team'
import { Broto } from '../../primitives/Broto'
import { Button, messageHour } from '../../primitives/base'
import { Menu } from '../../primitives/Menu'
import { Modal } from '../../primitives/Modal'

const WATCH_KIND: Record<StoppedWatcher['tipo'], Key> = {
  page: 'work.routines.stopped.pageWatch',
  hook: 'work.routines.stopped.linkWatch',
  process: 'work.routines.stopped.processWatch',
}

interface Item {
  id: string
  agentId: string
  name: string
  kind: string
  stoppedAt: number
  routine?: RoutineDetail
  watcher?: StoppedWatcher
}

export function StoppedByExit({
  manages,
  routines,
  watchers,
  openItem,
  detail,
  onEdit,
  onDelete,
  onRoutineResumed,
  onWatchersChanged,
}: {
  manages: boolean
  routines: RoutineDetail[]
  watchers: StoppedWatcher[]
  openItem: string | null
  detail: (r: RoutineDetail) => ReactNode
  onEdit: (r: RoutineDetail) => void
  onDelete: (r: RoutineDetail) => void
  onRoutineResumed: (fresh: RoutineDetail, url: string | null, addressFailed: boolean) => void
  onWatchersChanged: () => void
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const me = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const panel = useAppState((e) => e.painel)
  const [asking, setAsking] = useState<Item | null>(null)
  const [busy, setBusy] = useState('')
  const [failed, setFailed] = useState('')
  const [url, setUrl] = useState<string | null>(null)

  const routineKind = (r: RoutineDetail) => {
    if (r.gatilho === 'webhook') return t('work.routines.stopped.linkRoutine')
    if (r.gatilho === 'github') return t('work.routines.stopped.githubRoutine')
    const when = r.descricao.charAt(0).toLocaleLowerCase() + r.descricao.slice(1)
    return t('work.routines.stopped.routine', { when })
  }
  const items: Item[] = [
    ...routines.map((r) => ({
      id: r.id,
      agentId: r.agenteId,
      name: r.nome,
      kind: routineKind(r),
      stoppedAt: r.stoppedAt ?? 0,
      routine: r,
    })),
    ...watchers.map((v) => ({
      id: v.id,
      agentId: v.agenteId,
      name: v.motivo || v.nome,
      kind: t(WATCH_KIND[v.tipo]),
      stoppedAt: v.stoppedAt,
      watcher: v,
    })),
  ].sort((a, b) => b.stoppedAt - a.stoppedAt)
  if (!items.length && !url) return null

  const agentName = (id: string) => panel?.agentes.find((a) => a.id === id)?.nome ?? ''
  const usesLink = (item: Item) => item.routine?.gatilho === 'webhook' || item.watcher?.tipo === 'hook'

  const resume = async (item: Item) => {
    setAsking(null)
    setFailed('')
    setBusy(item.id)
    try {
      if (item.routine) {
        const fresh = await api.mudaRotina(ws, item.id, { ativa: true })
        let address: string | null = null
        let addressFailed = false
        if (usesLink(item))
          try {
            address = (await api.novaUrlRotina(ws, item.id)).url
          } catch {
            addressFailed = true
          }
        onRoutineResumed(fresh, address, addressFailed)
      } else {
        setUrl((await api.resumeWatcher(ws, item.id)).url)
        onWatchersChanged()
      }
    } catch {
      setFailed(item.id)
    }
    setBusy('')
  }

  const line = (item: Item) => {
    const a = panel?.agentes.find((x) => x.id === item.agentId)
    const past = item.routine?.quando === 'once' && (item.routine.proximaEm ?? 0) <= Date.now()
    const process = item.watcher?.tipo === 'process'
    const speaks = !!a && !!panel && canSpeak(me, a, myContext(panel, me))
    const may = !item.routine || (!!a && !!panel && maintains(panel, me, item.routine, a))
    const reason = !manages
      ? ''
      : !may
        ? t('work.routines.stopped.notYours', { agent: agentName(item.agentId) })
        : past
          ? t('work.routines.stopped.timePassed')
          : process
            ? t('work.routines.stopped.noResume')
            : speaks
              ? ''
              : t('work.routines.stopped.cannotSpeak', { agent: agentName(item.agentId) })
    return (
      <li key={item.id} className="rotina-linha saiu">
        <span className="rotina-broto">
          {a && <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={28} />}
        </span>
        <div className="rotina-nome">
          <h3>{item.name}</h3>
          <span>
            {agentName(item.agentId)} · {item.kind} ·{' '}
            {t('work.routines.stopped.at', { date: messageHour(item.stoppedAt) })}
          </span>
          {reason && <span className="rotina-motivo">{reason}</span>}
          {failed === item.id && (
            <span className="erro-texto" role="alert">
              {t('work.routines.stopped.failed')}
            </span>
          )}
        </div>
        <span>
          {manages && !reason && (
            <button
              type="button"
              className="secoes-botao mini"
              disabled={busy === item.id}
              onClick={() => setAsking(item)}
            >
              {t('work.routines.stopped.resume')}
            </button>
          )}
        </span>
        {manages && may && (
          <Menu
            rotulo={t('work.routines.more', { name: item.name })}
            classeBase="secoes-icone"
            itens={
              item.routine
                ? [
                    ...(past
                      ? []
                      : [
                          {
                            rotulo: t('work.routines.edit'),
                            faz: () => onEdit(item.routine as RoutineDetail),
                          },
                        ]),
                    {
                      rotulo: t('work.routines.delete'),
                      perigo: true,
                      faz: () => onDelete(item.routine as RoutineDetail),
                    },
                  ]
                : [
                    {
                      rotulo: t('work.routines.stopped.dismiss'),
                      faz: () => {
                        api.dismissWatcher(ws, item.id).then(onWatchersChanged, () => setFailed(item.id))
                      },
                    },
                  ]
            }
          />
        )}
        {item.routine && openItem === item.id && detail(item.routine)}
      </li>
    )
  }

  const title = t('work.routines.stopped.title')
  return (
    <section className="rotinas-grupo rotinas-paradas" aria-label={title}>
      <header>
        <h2>{title}</h2>
        <span>{items.length}</span>
      </header>
      <p className="discreto pequeno">
        {t(manages ? 'work.routines.stopped.text' : 'work.routines.stopped.askAdmin')}
      </p>
      {url && <OneTimeUrl url={url} aviso={t('work.routines.oldUrl')} fecha={() => setUrl(null)} />}
      <ul className="secoes-lista">{items.map(line)}</ul>
      {asking && (
        <Modal
          titulo={t('work.routines.stopped.question', { name: asking.name })}
          texto={[
            t('work.routines.stopped.confirmText', { agent: agentName(asking.agentId) }),
            usesLink(asking) ? t('work.routines.stopped.confirmLink') : '',
            asking.routine?.trustedSource ? t('work.routines.stopped.confirmTrust') : '',
          ]
            .filter(Boolean)
            .join(' ')}
          fecha={() => setAsking(null)}
          rodape={
            <>
              <Button tipo="fantasma" onClick={() => setAsking(null)}>
                {t('work.routines.cancel')}
              </Button>
              <Button tipo="principal" onClick={() => resume(asking)}>
                {t('work.routines.stopped.resume')}
              </Button>
            </>
          }
        />
      )}
    </section>
  )
}
