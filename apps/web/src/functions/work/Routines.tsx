import { agentTabRights, type Run, type StoppedWatcher } from '@broto/types'
import { useState } from 'react'
import { api, type RoutineDetail } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { currentLanguage, useT } from '../../common/i18n'
import { NewRoutine, OneTimeUrl, ScheduleEditor } from '../../common/NewRoutine'
import { maintains, myContext, myPermissions } from '../../common/team'
import { useFetched } from '../../hooks/fetched'
import { Broto } from '../../primitives/Broto'
import { Button, baseHour, Empty, Field, Interruptor, Label, Segmented, when } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { Loaded } from '../../primitives/Loaded'
import { Menu } from '../../primitives/Menu'
import { Modal } from '../../primitives/Modal'
import { PageActions } from '../../primitives/Page'
import { Failure, Skeleton } from '../../primitives/States'
import { lastTime, nextTime } from './moment'
import { noticePhrase } from './noticeRoutine'
import { RoutineTrust } from './RoutineTrust'
import { RoutineWeek } from './RoutineWeek'
import { StoppedByExit } from './StoppedByExit'

export function Routines() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const [fresh, setNew] = useState(false)
  const [seen, setSeen] = useState<'lista' | 'semana'>('lista')
  const [openItem, setOpenItem] = useState<string | null>(null)
  const [remove, setDelete] = useState<RoutineDetail | null>(null)
  const [newUrl, setNewUrl] = useState<RoutineDetail | null>(null)
  const [url, setUrl] = useState<{ id: string; url: string } | null>(null)
  const [error, setError] = useState('')
  const timezone = useAppState((e) => e.painel?.workspace.ajustes.fuso) ?? 'America/Sao_Paulo'
  const manages = useAppState((e) => e.painel?.permissoes.includes('workspace.ajustes')) ?? false
  const panel = useAppState((e) => e.painel)
  const me = useAppState((e) => e.conta?.pessoa?.id)
  const mayCreate = !!panel?.permissoes.includes('rotinas.criar')
  const mayChange = (r: RoutineDetail) => {
    const agent = agents.find((x) => x.id === r.agenteId)
    if (!panel || !me || !agent || !maintains(panel, me, r, agent)) return false
    const principal = panel.workspace.ajustes.principalId ?? null
    return agentTabRights(me, agent, myContext(panel, me), myPermissions(panel), principal).routines
  }
  const board = useFetched(
    () =>
      Promise.all([api.rotinas(ws), api.stoppedWatchers(ws)]).then(([routines, watchers]) => ({
        routines,
        watchers,
      })),
    [ws],
    { aviso: (a) => a.tipo === 'rotina' || a.tipo === 'membros' },
  )
  const routines = board.data?.routines ?? []
  const watchers = board.data?.watchers ?? []
  const setRoutines = (next: (l: RoutineDetail[]) => RoutineDetail[]) =>
    board.change((b) => ({ ...b, routines: next(b.routines) }))
  const loadWatchers = () =>
    api
      .stoppedWatchers(ws)
      .then((watchers) => board.change((b) => ({ ...b, watchers })))
      .catch(() => {})
  const byExit = routines.filter((r) => !r.ativa && r.stoppedAt)
  const listed = routines.filter((r) => r.ativa || !r.stoppedAt)
  const active = listed.filter((r) => r.ativa)
  const stopped = listed.filter((r) => !r.ativa)
  const generateUrl = async (r: RoutineDetail) => {
    setError('')
    setNewUrl(null)
    try {
      setUrl({ id: r.id, url: (await api.novaUrlRotina(ws, r.id)).url })
    } catch (x) {
      setError(t('work.routines.urlKept', { message: (x as Error).message }))
    }
  }
  const detail = (r: RoutineDetail) => (
    <DetalheRotina
      routine={r}
      readOnly={!mayChange(r)}
      onClose={() => setOpenItem(null)}
      changed={(fresh) =>
        setRoutines((l) =>
          l.map((x) => (x.id === fresh.id ? { ...x, ...fresh, trustedSource: !!fresh.trustedSource } : x)),
        )
      }
    />
  )
  const toggle = (r: RoutineDetail) => setOpenItem(openItem === r.id ? null : r.id)
  const line = (r: RoutineDetail) => {
    const a = agents.find((x) => x.id === r.agenteId)
    const failed = r.ultimoEstado === 'failed'
    const webhook = r.gatilho === 'webhook'
    const may = mayChange(r)
    const enable = may && r.quando !== 'once' && !webhook
    return (
      <li key={r.id} className={`rotina-linha ${r.ativa ? '' : 'parada'}`}>
        <span className="rotina-broto">
          {a && <Broto color={a.cor} agentId={a.id} state={a.estado} expression={a.expressao} size={28} />}
        </span>
        <div className="rotina-nome">
          <h3>{r.nome}</h3>
          <span>
            {a?.nome} · {r.descricao}
          </span>
          {r.trustedSource && (
            <div>
              <Label kind="neutro" icon="escudo">
                {t('work.routines.trust.badge')}
              </Label>
            </div>
          )}
          {(failed || r.aviso) && (
            <div className="rotina-alerta">
              {failed && (
                <span className="rotina-falhou">
                  {r.ultimaEm
                    ? t('work.routines.failedWhen', { when: when(r.ultimaEm) })
                    : t('work.routines.failedLabel')}
                </span>
              )}
              {r.aviso && <span>{noticePhrase(r.aviso)}</span>}
            </div>
          )}
        </div>
        <span className={`rotina-proxima ${r.ativa && r.proximaEm ? '' : 'fraca'}`}>
          {!r.ativa ? (
            r.quando === 'once' ? (
              t('work.routines.alreadyRan')
            ) : (
              t('work.routines.notWhilePaused')
            )
          ) : r.proximaEm ? (
            <>
              <Icon name="relogio" size={13} />
              {nextTime(r.proximaEm)}
            </>
          ) : (
            t('work.routines.noTime')
          )}
        </span>
        <span className="rotina-ultima">
          {!r.ativa ? null : failed && may ? (
            <button type="button" className="secoes-botao mini" onClick={() => api.rodaRotina(ws, r.id)}>
              {t('work.routines.retry')}
            </button>
          ) : r.ultimaEm ? (
            lastTime(r.ultimaEm)
          ) : (
            t('work.routines.notRunYet')
          )}
        </span>
        <span className="rotina-liga">
          {enable && (
            <Interruptor
              label={t('work.routines.on', { name: r.nome })}
              enabled={r.ativa}
              onChange={(v) => api.mudaRotina(ws, r.id, { ativa: v })}
            />
          )}
        </span>
        <Menu
          label={t('work.routines.more', { name: r.nome })}
          baseClass="secoes-icone"
          items={
            may
              ? [
                  { rotulo: t('work.routines.runNow'), faz: () => api.rodaRotina(ws, r.id) },
                  { rotulo: t('work.routines.edit'), faz: () => toggle(r) },
                  ...(webhook ? [{ rotulo: t('work.routines.newUrl'), faz: () => setNewUrl(r) }] : []),
                  { rotulo: t('work.routines.delete'), perigo: true, faz: () => setDelete(r) },
                ]
              : [{ rotulo: t('work.routines.viewOne'), faz: () => toggle(r) }]
          }
        />
        {url?.id === r.id && (
          <div className="rotina-extra">
            <OneTimeUrl url={url.url} notice={t('work.routines.oldUrl')} onClose={() => setUrl(null)} />
          </div>
        )}
        {openItem === r.id && detail(r)}
      </li>
    )
  }
  const group = (title: string, list: RoutineDetail[], columns: boolean) =>
    list.length > 0 && (
      <section className="rotinas-grupo" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <span>{list.length}</span>
        </header>
        {columns && (
          <div className="rotinas-colunas" aria-hidden="true">
            <span>{t('work.routines.colRoutine')}</span>
            <span>{t('work.routines.colNext')}</span>
            <span>{t('work.routines.colLast')}</span>
            <span />
          </div>
        )}
        <ul className="secoes-lista">{list.map(line)}</ul>
      </section>
    )
  const empty = !listed.length && !byExit.length && !watchers.length && !fresh
  return (
    <>
      <PageActions>
        <Segmented
          label={t('work.routines.view')}
          value={seen}
          onChange={setSeen}
          options={[
            { valor: 'lista', texto: t('work.routines.list') },
            { valor: 'semana', texto: t('work.routines.week') },
          ]}
        />
        {mayCreate && (
          <button type="button" className="secoes-botao principal" onClick={() => setNew(true)}>
            <Icon name="mais" size={15} />
            {t('work.routines.new')}
          </button>
        )}
      </PageActions>
      <div className={seen === 'semana' && !empty ? 'rotinas-semana-area' : 'secoes-coluna rotinas'}>
        {fresh && (
          <section className="cartao">
            <NewRoutine onClose={() => setNew(false)} />
          </section>
        )}
        {error && <p className="erro-texto">{error}</p>}
        {url && seen === 'semana' && (
          <OneTimeUrl url={url.url} notice={t('work.routines.oldUrl')} onClose={() => setUrl(null)} />
        )}
        <StoppedByExit
          manages={manages}
          routines={byExit}
          watchers={watchers}
          openItem={openItem}
          detail={detail}
          onEdit={toggle}
          onDelete={setDelete}
          onRoutineResumed={(back, address, addressFailed) => {
            setError(addressFailed ? t('work.routines.stopped.addressFailed') : '')
            setRoutines((l) => l.map((x) => (x.id === back.id ? { ...x, ...back, stoppedAt: undefined } : x)))
            if (address) setUrl({ id: back.id, url: address })
          }}
          onWatchersChanged={loadWatchers}
        />
        {!board.data ? (
          board.failed ? (
            <Failure level="h3" onTry={board.retry} />
          ) : (
            <Skeleton />
          )
        ) : empty ? (
          <Empty title={t('work.routines.empty.title')} text={t('work.routines.empty.text')}>
            <Button tipo="principal" icone="mais" onClick={() => setNew(true)}>
              {t('work.routines.new')}
            </Button>
          </Empty>
        ) : seen === 'semana' ? (
          <RoutineWeek routines={listed} timezone={timezone} onSeeList={() => setSeen('lista')} />
        ) : (
          <>
            {group(t('work.routines.active'), active, true)}
            {group(t('work.routines.paused'), stopped, false)}
          </>
        )}
      </div>
      {remove && (
        <Modal
          title={t('work.routines.deleteQuestion', { name: remove.nome })}
          text={t('work.routines.deleteText')}
          onClose={() => setDelete(null)}
          footer={
            <>
              <Button tipo="fantasma" onClick={() => setDelete(null)}>
                {t('work.routines.cancel')}
              </Button>
              <Button
                tipo="perigo"
                onClick={async () => {
                  const r = remove
                  setDelete(null)
                  await api.apagaRotina(ws, r.id)
                  setOpenItem(null)
                  setRoutines((l) => l.filter((x) => x.id !== r.id))
                }}
              >
                {t('work.routines.delete')}
              </Button>
            </>
          }
        />
      )}
      {newUrl && (
        <Modal
          title={t('work.routines.newUrlTitle')}
          text={t('work.routines.newUrlText')}
          onClose={() => setNewUrl(null)}
          footer={
            <>
              <Button tipo="fantasma" onClick={() => setNewUrl(null)}>
                {t('work.routines.cancel')}
              </Button>
              <Button tipo="principal" onClick={() => generateUrl(newUrl)}>
                {t('work.routines.newUrl')}
              </Button>
            </>
          }
        />
      )}
    </>
  )
}

function DetalheRotina({
  routine: r,
  readOnly,
  onClose,
  changed,
}: {
  routine: RoutineDetail
  readOnly: boolean
  onClose: () => void
  changed: (fresh: RoutineDetail) => void
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [nome, setName] = useState(r.nome)
  const [rWhen, setRWhen] = useState(r.quando === 'once' || r.gatilho !== 'schedule' ? '' : r.quando)
  const [instruction, setInstruction] = useState(r.instrucao)
  const [error, setError] = useState('')
  const runs = useFetched<Run[]>(() => api.execucoesDaRotina(ws, r.id), [ws, r.id])
  const mudou = nome !== r.nome || instruction !== r.instrucao || (rWhen && rWhen !== r.quando)
  return (
    <div className="rotina-detalhe">
      {readOnly && (
        <p className="discreto pequeno" role="status">
          {t('work.routines.noAccess')}
        </p>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setError('')
          try {
            await api.mudaRotina(ws, r.id, {
              nome,
              instrucao: instruction,
              ...(rWhen && rWhen !== r.quando ? { quando: rWhen } : {}),
            })
            onClose()
          } catch (x) {
            setError((x as Error).message)
          }
        }}
      >
        <fieldset className="tarefa-trava" disabled={readOnly}>
          <Field label={t('work.routines.name')}>
            <input value={nome} onChange={(e) => setName(e.target.value)} required />
          </Field>
          {rWhen && <ScheduleEditor value={rWhen} onChange={setRWhen} />}
          <Field label={t('work.routines.whatToDo')}>
            <textarea
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              rows={3}
              required
            />
          </Field>
        </fieldset>
        {r.trustedSource && instruction.trim() !== r.instrucao && (
          <p className="discreto pequeno" role="status">
            {t('work.routines.trust.willAsk')}
          </p>
        )}
        {error && <p className="erro-texto">{error}</p>}
        <div className="linha">
          <span className="espaco" />
          <Button pequeno tipo="fantasma" onClick={onClose}>
            {t('work.routines.close')}
          </Button>
          {!readOnly && mudou && (
            <Button pequeno tipo="principal" type="submit">
              {t('work.routines.save')}
            </Button>
          )}
        </div>
      </form>
      {r.gatilho !== 'schedule' && <RoutineTrust routine={r} changed={changed} />}
      <p className="campo-rotulo">{t('work.routines.lastRuns')}</p>
      <Loaded
        work={runs}
        level="h4"
        loading={<p className="discreto pequeno">{t('work.routines.loading')}</p>}
      >
        {(times) =>
          times.length === 0 ? (
            <p className="discreto pequeno">{t('work.routines.neverRan')}</p>
          ) : (
            <ul className="historico-rotina">
              {times.map((e) => (
                <li key={e.id}>
                  <Icon
                    name={e.estado === 'ready' ? 'done' : e.estado === 'failed' ? 'failed' : 'relogio'}
                    size={14}
                    className={`papel-texto-${e.estado === 'failed' ? 'erro' : e.estado === 'ready' ? 'pronto' : 'neutro'}`}
                  />
                  <span className="item-textos">
                    <span className="item-nome">
                      {when(e.criadoEm)} · {baseHour(e.criadoEm)}
                    </span>
                    <span className="item-sub">
                      {e.erro ??
                        (e.estado === 'ready'
                          ? t(
                              e.passos.length === 1
                                ? 'work.routines.runSummary.one'
                                : 'work.routines.runSummary.other',
                              {
                                n: e.passos.length,
                                tokens: (e.tokensEntrada + e.tokensSaida).toLocaleString(currentLanguage()),
                              },
                            )
                          : e.estado)}
                    </span>
                  </span>
                  {e.conversaId && (
                    <button
                      type="button"
                      className="link-botao pequeno"
                      onClick={() => go(`/w/${ws}/c/${e.conversaId}`)}
                    >
                      {t('work.routines.see')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </div>
  )
}
