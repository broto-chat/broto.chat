import type { AppBridge, AppScope, ComputerState } from '@broto/types'
import { screenLocale } from '@broto/types'
import { useCallback, useRef, useState } from 'react'
import { ApiError, api } from '../../client/api'
import { go } from '../../client/route'
import { useAppState, useCan } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { useComputerChanges } from '../../hooks/bridge'
import { useFocus } from '../../hooks/dom'
import { useInterval } from '../../hooks/teamPackage'
import { Broto } from '../../primitives/Broto'
import { Button, Interruptor, Label, Segmented, when } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { Line } from '../../primitives/Line'
import { noticesNotify } from '../../primitives/Notices'
import { buildParts, textForCopy } from './buildLine'
import { Activity, OApp } from './LocalServer'
import { NotchScreens, NotchSize } from './NotchSettings'
import { RefusedComputer } from './RefusedComputer'

export const appBridge = () => (window as unknown as { brotoApp?: AppBridge }).brotoApp?.computador

type Tab = 'geral' | 'pastas' | 'servidor' | 'atividade' | 'app'

export function ComputerSection() {
  const { t, plural } = useT()
  const pc = appBridge()
  const [e, setE] = useState<ComputerState | null>(null)
  const [tab, setTab] = useState<Tab>('geral')
  const [error, setError] = useState('')
  const reload = useCallback(() => {
    pc?.estado()
      .then(setE)
      .catch((x) => setError((x as Error).message))
  }, [pc])
  useComputerChanges(pc, reload)
  useInterval(reload, pc ? 5000 : null)
  if (!pc)
    return (
      <div className="vazio-ajustes">
        <h2>{t('settings.computer.title')}</h2>
        <p className="discreto">{t('settings.computer.noApp')}</p>
        <p>
          <a
            href="https://github.com/broto-chat/broto.chat/releases/latest"
            target="_blank"
            rel="noreferrer noopener"
          >
            {t('settings.computer.download')}
          </a>
        </p>
      </div>
    )
  if (!e) return <p className="discreto">{error || t('settings.computer.loading')}</p>
  const tabs: { valor: Tab; texto: string }[] = [
    { valor: 'geral', texto: t('settings.computer.tab.general') },
    { valor: 'pastas', texto: t('settings.computer.tab.folders') },
    ...(e.modo === 'local' ? [{ valor: 'servidor' as const, texto: t('settings.computer.tab.server') }] : []),
    { valor: 'atividade', texto: t('settings.computer.tab.activity') },
    { valor: 'app', texto: t('settings.computer.tab.app') },
  ]
  return (
    <>
      <header className="ajustes-topo computador-topo">
        <span className="computador-icone">
          <Icon nome="computador" tamanho={30} />
          <Broto cor="ouro" tamanho={18} estado={e.emUso.length ? 'working' : 'idle'} />
        </span>
        <div>
          <h2>{e.nome}</h2>
          <p className="discreto pequeno">
            {e.pendencias > 0 && (
              <span className="atencao-texto">{plural('settings.computer.needs', e.pendencias)} · </span>
            )}
            {e.modo === 'local'
              ? t('settings.computer.runsHere')
              : t('settings.computer.connectedTo', { endereco: e.endereco.replace(/^https?:\/\//, '') })}
          </p>
        </div>
      </header>
      <Segmented rotulo={t('settings.computer.parts')} valor={tab} opcoes={tabs} muda={setTab} />
      {tab === 'geral' && <General e={e} pc={pc} />}
      {tab === 'pastas' && <Folders e={e} pc={pc} />}
      {tab === 'servidor' && <Server e={e} pc={pc} />}
      {tab === 'atividade' && <Activity e={e} />}
      {tab === 'app' && <OApp e={e} pc={pc} />}
    </>
  )
}

export function InstalledVersion({ e }: { e: ComputerState }) {
  const { t } = useT()
  const p = buildParts(e)
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!p) return null
  const copy = () => {
    navigator.clipboard
      ?.writeText(textForCopy(p))
      .then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      })
      .catch(() => {
        setCopied(false)
        setFailed(true)
        setTimeout(() => setFailed(false), 3000)
      })
  }
  return (
    <Line
      titulo={t('settings.computer.version.title')}
      texto={
        <span className="computador-build">
          {[
            p.versao,
            p.commit && (
              <span key="c">
                {t('settings.computer.version.build')}
                <code className="computador-commit">{p.commit}</code>
              </span>
            ),
            p.data && (
              <span key="d" className="computador-data">
                {p.data}
              </span>
            ),
          ]
            .filter(Boolean)
            .flatMap((x, i) => (i ? [' · ', x] : [x]))}
        </span>
      }
    >
      <Button pequeno onClick={copy}>
        <span className="computador-copiar" aria-live="polite">
          {copied
            ? t('settings.computer.copied')
            : failed
              ? t('settings.computer.copyFailed')
              : t('settings.computer.copy')}
        </span>
      </Button>
    </Line>
  )
}

export type Bridge = NonNullable<ReturnType<typeof appBridge>>

const ROLE: Record<string, { papel: 'pronto' | 'erro' | 'atencao'; texto: Key }> = {
  sim: { papel: 'pronto', texto: 'settings.computer.perm.yes' },
  nao: { papel: 'erro', texto: 'settings.computer.perm.no' },
  talvez: { papel: 'atencao', texto: 'settings.computer.perm.maybe' },
}

const LABEL_SCOPE: Record<AppScope['tipo'], Key> = {
  local: 'settings.computer.reach.tag.local',
  tailscale: 'settings.computer.reach.tag.tailscale',
  funnel: 'settings.computer.reach.tag.funnel',
  endereco: 'settings.computer.reach.tag.address',
}

function General({ e, pc }: { e: ComputerState; pc: Bridge }) {
  const { t } = useT()
  const mac = e.plataforma === 'darwin'
  const permissionLabel = (state: string) => {
    const key = ROLE[state]?.texto
    return key ? t(key) : undefined
  }
  return (
    <>
      {e.permissoes.length > 0 && (
        <section className="grupo-ajustes">
          <h3>{mac ? t('settings.computer.perm.mac') : t('settings.computer.perm.screen')}</h3>
          <div className="lista-ajustes">
            {e.permissoes.map((p) => (
              <Line
                key={p.id}
                titulo={p.nome}
                texto={p.dica && p.estado !== 'sim' ? `${p.para}. ${p.dica}` : p.para}
              >
                <span className="linha">
                  <Label papel={ROLE[p.estado]?.papel ?? 'neutro'}>
                    {p.estado === 'sim' && !mac
                      ? t('settings.computer.perm.ready')
                      : permissionLabel(p.estado)}
                  </Label>
                  {mac && p.estado !== 'sim' && (
                    <Button
                      pequeno
                      tipo={p.estado === 'nao' ? 'principal' : 'secundario'}
                      onClick={() => pc.pedePermissao(p.id)}
                    >
                      {p.id === 'notificacoes'
                        ? t('settings.computer.perm.test')
                        : t('settings.computer.perm.allow')}
                    </Button>
                  )}
                </span>
              </Line>
            ))}
          </div>
          {mac && <p className="discreto pequeno">{t('settings.computer.perm.macHint')}</p>}
        </section>
      )}
      <WhoUse e={e} pc={pc} />
      <section className="grupo-ajustes">
        <h3>{t('settings.computer.ready')}</h3>
        <div className="lista-ajustes">
          {e.modo === 'local' && (
            <Line
              titulo={t('settings.computer.reach.title')}
              texto={
                e.alcance.tipo === 'local'
                  ? t('settings.computer.reach.local')
                  : t('settings.computer.reach.at', { endereco: e.servidor?.publico ?? '' })
              }
            >
              <Label papel={e.alcance.tipo === 'local' ? 'neutro' : 'pronto'}>
                {t(LABEL_SCOPE[e.alcance.tipo])}
              </Label>
            </Line>
          )}
          <Line
            titulo={mac ? t('settings.computer.open.mac') : t('settings.computer.open.pc')}
            texto={t('settings.computer.open.hint')}
          >
            <Interruptor
              rotulo={t('settings.computer.open.label')}
              ligado={e.abreAoLigar}
              muda={(v) => pc.muda({ abreAoLigar: v })}
            />
          </Line>
          {mac && (
            <Line
              titulo={t('settings.computer.autologin.title')}
              texto={t('settings.computer.autologin.hint')}
            >
              <Button pequeno onClick={() => pc.abreAjustesDoSistema('login')}>
                {t('settings.computer.autologin.open')}
              </Button>
            </Line>
          )}
          {e.modo === 'local' && (
            <Line
              titulo={t('settings.computer.backup.title')}
              texto={
                e.copias.ultima
                  ? t('settings.computer.backup.last', { quando: when(e.copias.ultima) })
                  : t('settings.computer.backup.none')
              }
            >
              <Interruptor
                rotulo={t('settings.computer.backup.title')}
                ligado={e.copias.ligadas}
                muda={(v) => pc.muda({ copias: { ligadas: v } })}
              />
            </Line>
          )}
          <Line titulo={t('settings.computer.auto.title')} texto={t('settings.computer.auto.hint')}>
            <Interruptor
              rotulo={t('settings.computer.auto.label')}
              ligado={e.atualizacao.automatica}
              muda={(v) => pc.muda({ atualizacao: { automatica: v } })}
            />
          </Line>
          <Line
            titulo={t('settings.computer.sleep.title')}
            texto={e.acordado ? t('settings.computer.sleep.awake') : t('settings.computer.sleep.normal')}
          >
            <Interruptor
              rotulo={t('settings.computer.sleep.label')}
              ligado={e.naoDormir}
              muda={(v) => pc.muda({ naoDormir: v })}
            />
          </Line>
          {(mac || e.plataforma === 'win32') && e.notch?.disponivel && (
            <Line
              titulo={t('settings.computer.notch.title')}
              texto={
                !mac
                  ? t('settings.computer.notch.pc')
                  : e.notch.temNotch
                    ? t('settings.computer.notch.has')
                    : t('settings.computer.notch.pill')
              }
            >
              <Interruptor
                rotulo={t('settings.computer.notch.title')}
                ligado={e.notch.ligado}
                muda={(v) => pc.muda({ notch: v })}
              />
            </Line>
          )}
          {(mac || e.plataforma === 'win32') && e.notch?.disponivel && e.notch.ligado && (
            <>
              <NotchSize notch={e.notch} pc={pc} />
              <NotchScreens notch={e.notch} pc={pc} />
              <AppsWithoutCall lista={e.notch.semChamada ?? []} pc={pc} />
            </>
          )}
        </div>
      </section>
    </>
  )
}

function AppsWithoutCall({ lista, pc }: { lista: string[]; pc: Bridge }) {
  const { t } = useT()
  if (!lista.length) return null
  return (
    <Line titulo={t('settings.computer.noAsk.title')} texto={t('settings.computer.noAsk.hint')}>
      <ul className="apps-sem-chamada">
        {lista.map((id) => (
          <li key={id}>
            <code>{id}</code>
            <button
              type="button"
              className="link-botao"
              onClick={() => pc.muda({ appsSemChamada: lista.filter((x) => x !== id) })}
            >
              {t('settings.computer.noAsk.undo')}
            </button>
          </li>
        ))}
      </ul>
    </Line>
  )
}

async function renewAccess(ws: string, machine: string, name: string) {
  try {
    const { token } = await api.novoTokenMaquina(ws, machine)
    return { machine, token, created: false }
  } catch (x) {
    if (!(x instanceof ApiError && x.status === 404)) throw x
    const r = await api.criaMaquina(ws, { nome: name, tipo: 'connected' })
    if (!r.token) throw x
    return { machine: r.maquina.id, token: r.token, created: true }
  }
}

function WhoUse({ e, pc }: { e: ComputerState; pc: Bridge }) {
  const { t } = useT()
  const panel = useAppState((s) => s.painel)
  const canMachines = useCan('maquinas.gerenciar')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [failure, setFailure] = useState('')
  const [recreated, setRecreated] = useState(false)
  const switchHere = useRef<HTMLSpanElement>(null)
  const focusSwitch = useRef(false)
  const refused = e.maquinas.find((m) => m.workspaceId === panel?.workspace.id)?.recusada
  useFocus(() => {
    const button = switchHere.current?.querySelector('button')
    if (!focusSwitch.current || !button || button.disabled) return null
    focusSwitch.current = false
    return button
  }, [refused, busy])
  if (!panel) return null
  const ws = panel.workspace
  const fromHere = e.maquinas.find((m) => m.workspaceId === ws.id)
  const other = e.maquinas.filter((m) => m.workspaceId !== ws.id)
  const agentName = (id: string) =>
    panel.agentes.find((a) => a.id === id)?.nome ?? t('settings.computer.anAgent')
  const release = async () => {
    setError('')
    setBusy(true)
    try {
      const r = await api.criaMaquina(ws.id, { nome: e.nome, tipo: 'connected' })
      if (!r.token) throw new Error(t('settings.computer.noToken'))
      const x = await pc.ligaMaquina({
        workspaceId: ws.id,
        workspaceNome: ws.nome,
        maquinaId: r.maquina.id,
        token: r.token,
        ligada: true,
      })
      if (!x.ok) throw new Error(x.erro)
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const reconnect = async () => {
    if (!fromHere) return
    setBusy(true)
    setFailure('')
    setRecreated(false)
    try {
      const { machine, token, created } = await renewAccess(ws.id, fromHere.maquinaId, e.nome)
      const x = await pc.ligaMaquina({ ...fromHere, maquinaId: machine, token, ligada: true })
      if (!x.ok) throw new Error(x.erro)
      focusSwitch.current = true
      if (created) setRecreated(true)
      else noticesNotify(t('settings.computer.who.done'))
    } catch (x) {
      setFailure(
        x instanceof ApiError && x.status < 500 ? x.message : t('settings.computer.who.checkInternet'),
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="grupo-ajustes">
      <h3>{t('settings.computer.who.title')}</h3>
      <div className="lista-ajustes">
        {fromHere?.recusada ? (
          <RefusedComputer
            workspace={ws.nome}
            busy={busy}
            failure={failure}
            allowed={canMachines}
            onReconnect={reconnect}
            onForget={() => pc.esqueceMaquina(ws.id)}
          />
        ) : (
          <Line
            titulo={ws.nome}
            texto={
              fromHere
                ? t('settings.computer.who.yes', {
                    conectando:
                      fromHere.ligada && !fromHere.conectada ? t('settings.computer.who.connecting') : '',
                  })
                : t('settings.computer.who.no')
            }
          >
            {fromHere ? (
              <span className="linha" ref={switchHere}>
                <Interruptor
                  rotulo={t('settings.computer.who.agentsOf', { nome: ws.nome })}
                  ligado={fromHere.ligada}
                  muda={(v) => pc.ligaMaquina({ ...fromHere, ligada: v })}
                />
              </span>
            ) : (
              <Button pequeno tipo="principal" disabled={!canMachines || busy} onClick={release}>
                {busy ? t('settings.computer.who.releasing') : t('settings.computer.who.release')}
              </Button>
            )}
          </Line>
        )}
        {other.map((m) => (
          <Line
            key={m.workspaceId}
            titulo={m.workspaceNome}
            texto={t(m.recusada ? 'settings.computer.who.lostOther' : 'settings.computer.who.other')}
          >
            <span className="linha">
              {m.recusada ? (
                <Label papel="atencao">{t('settings.computer.who.refused')}</Label>
              ) : (
                <Interruptor
                  rotulo={t('settings.computer.who.agentsOfOther', { nome: m.workspaceNome })}
                  ligado={m.ligada}
                  muda={(v) => pc.ligaMaquina({ ...m, ligada: v })}
                />
              )}
              <Button pequeno tipo="fantasma" onClick={() => pc.esqueceMaquina(m.workspaceId)}>
                {t('settings.computer.who.forget')}
              </Button>
            </span>
          </Line>
        ))}
      </div>
      {!fromHere && !canMachines && <p className="discreto pequeno">{t('settings.computer.who.needPerm')}</p>}
      {fromHere?.recusada && !canMachines && (
        <p className="discreto pequeno">{t('settings.computer.who.reconnectPerm')}</p>
      )}
      {recreated && fromHere && !fromHere.recusada && (
        <p className="discreto pequeno" role="status">
          {t('settings.computer.who.recreated')}{' '}
          <Button pequeno tipo="fantasma" onClick={() => go(`/w/${ws.id}/settings/machines`)}>
            {t('settings.computer.who.machines')}
          </Button>
        </p>
      )}
      {error && <p className="erro-texto pequeno">{error}</p>}
      {e.emUso.length > 0 && (
        <div className="em-uso">
          <Broto cor="ouro" tamanho={22} estado="working" />
          <span>
            {e.emUso
              .map(
                (u) =>
                  `${u.workspaceId === ws.id ? agentName(u.agente) : t('settings.computer.anAgent')}: ${u.acao}`,
              )
              .join(' · ')}
          </span>
          <Button pequeno tipo="perigo" icone="parar" onClick={() => pc.paraTodas()}>
            {t('settings.computer.who.stopAll')}
          </Button>
        </div>
      )}
    </section>
  )
}

function Folders({ e, pc }: { e: ComputerState; pc: Bridge }) {
  const { t } = useT()
  const folders: [string, string | null][] = [
    [t('settings.computer.folders.data'), e.pastas.dados],
    [t('settings.computer.folders.agents'), e.pastas.agentes],
    [t('settings.computer.folders.backups'), e.modo === 'local' ? e.pastas.copias : null],
    [t('settings.computer.folders.logs'), e.pastas.registros],
  ]
  return (
    <>
      <section className="grupo-ajustes">
        <h3>{t('settings.computer.folders.title')}</h3>
        <div className="lista-ajustes">
          {folders
            .filter((p): p is [string, string] => Boolean(p[1]))
            .map(([nome, path]) => (
              <Line key={nome} titulo={nome} texto={path}>
                <Button pequeno icone="pasta" onClick={() => pc.abre(path)}>
                  {t('settings.computer.folders.open')}
                </Button>
              </Line>
            ))}
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.computer.tools.title')}</h3>
        <div className="lista-ajustes ferramentas-pc">
          {e.ferramentas.map((f) => (
            <Line key={f.nome} titulo={f.nome} texto={f.caminho ?? t('settings.computer.tools.missing')}>
              <Label papel={f.caminho ? 'pronto' : 'neutro'}>
                {f.caminho ? t('settings.computer.tools.has') : '—'}
              </Label>
            </Line>
          ))}
        </div>
        <p className="discreto pequeno">{t('settings.computer.tools.hint')}</p>
      </section>
    </>
  )
}

function Server({ e, pc }: { e: ComputerState; pc: Bridge }) {
  const { t } = useT()
  const [type, setType] = useState<AppScope['tipo']>(e.alcance.tipo)
  const [address, setAddress] = useState(e.alcance.tipo === 'endereco' ? e.alcance.endereco : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [hour, setHour] = useState(e.copias.hora)
  const [copying, setCopying] = useState(false)
  const change =
    type !== e.alcance.tipo ||
    (type === 'endereco' && address !== (e.alcance.tipo === 'endereco' ? e.alcance.endereco : ''))
  const apply = async () => {
    setError('')
    setBusy(true)
    const r = await pc.alcance(type === 'endereco' ? { tipo: type, endereco: address } : { tipo: type })
    setBusy(false)
    if (!r.ok) setError(r.erro ?? t('settings.computer.failed'))
  }
  const s = e.servidor
  return (
    <>
      <section className="grupo-ajustes">
        <h3>{t('settings.computer.server.title')}</h3>
        <div className="lista-ajustes">
          <Line
            titulo={s?.rodando ? t('settings.computer.server.on') : t('settings.computer.server.off')}
            texto={
              t('settings.computer.server.at', { endereco: e.endereco }) +
              (s?.porta ? t('settings.computer.server.port', { porta: s.porta }) : '')
            }
          >
            <span className="linha">
              <Label papel={s?.rodando ? 'pronto' : 'erro'}>
                {s?.rodando ? t('settings.computer.server.running') : t('settings.computer.server.stopped')}
              </Label>
              <Button pequeno icone="reiniciar" onClick={() => pc.reinicia()}>
                {t('settings.computer.server.restart')}
              </Button>
            </span>
          </Line>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.computer.reach.section')}</h3>
        <div className="lista-ajustes alcance">
          <label className="opcao-alcance">
            <input type="radio" name="alcance" checked={type === 'local'} onChange={() => setType('local')} />
            <span>
              <strong>{t('settings.computer.reach.localOpt')}</strong>
              <small>{t('settings.computer.reach.localHint')}</small>
            </span>
          </label>
          <label className="opcao-alcance">
            <input
              type="radio"
              name="alcance"
              checked={type === 'tailscale'}
              onChange={() => setType('tailscale')}
            />
            <span>
              <strong>{t('settings.computer.reach.tailscale')}</strong>
              <small>
                {t('settings.computer.reach.tailscaleHint')}
                {e.tailscale.ligado && e.tailscale.nome
                  ? t('settings.computer.reach.tailscaleName', { nome: e.tailscale.nome })
                  : ''}
              </small>
              {!e.tailscale.instalado && type === 'tailscale' && (
                <>
                  <ol className="passos-tailscale">
                    <li>{t('settings.computer.reach.step1')}</li>
                    <li>{t('settings.computer.reach.step2')}</li>
                    <li>{t('settings.computer.reach.step3')}</li>
                  </ol>
                  <a
                    className="botao botao-secundario botao-p"
                    href={e.tailscale.download}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Icon nome="download" tamanho={14} />
                    {t('settings.computer.reach.getTailscale')}
                  </a>
                </>
              )}
              {e.tailscale.instalado && !e.tailscale.ligado && type === 'tailscale' && (
                <small className="atencao-texto">{t('settings.computer.reach.openTailscale')}</small>
              )}
            </span>
          </label>
          <label className="opcao-alcance">
            <input
              type="radio"
              name="alcance"
              checked={type === 'funnel'}
              onChange={() => setType('funnel')}
            />
            <span>
              <strong>{t('settings.computer.reach.funnel')}</strong>
              <small>{t('settings.computer.reach.funnelHint')}</small>
            </span>
          </label>
          <label className="opcao-alcance">
            <input
              type="radio"
              name="alcance"
              checked={type === 'endereco'}
              onChange={() => setType('endereco')}
            />
            <span>
              <strong>{t('settings.computer.reach.mine')}</strong>
              <small>{t('settings.computer.reach.mineHint', { porta: s?.porta ?? '' })}</small>
              {type === 'endereco' && (
                <input
                  className="entrada"
                  placeholder={t('settings.example.tunnel')}
                  value={address}
                  onChange={(x) => setAddress(x.target.value)}
                />
              )}
            </span>
          </label>
          {change && (
            <div className="linha-ajuste fim">
              <Button pequeno tipo="fantasma" onClick={() => setType(e.alcance.tipo)}>
                {t('settings.computer.reach.cancel')}
              </Button>
              <Button
                pequeno
                tipo="principal"
                disabled={busy || (type === 'endereco' && !address)}
                onClick={apply}
              >
                {busy ? t('settings.computer.reach.linking') : t('settings.computer.reach.apply')}
              </Button>
            </div>
          )}
        </div>
        {error && <p className="erro-texto pequeno">{error}</p>}
        <p className="discreto pequeno">{t('settings.computer.reach.otherDevice')}</p>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.computer.backups.title')}</h3>
        <div className="lista-ajustes">
          <Line
            titulo={t('settings.computer.backups.night')}
            texto={
              e.copias.ultima
                ? t('settings.computer.backup.last', { quando: when(e.copias.ultima) })
                : t('settings.computer.backup.none')
            }
          >
            <span className="linha">
              <select
                className="hora-copia"
                aria-label={t('settings.computer.backups.hourLabel')}
                value={hour}
                onChange={(x) => {
                  const h = Number(x.target.value)
                  setHour(h)
                  pc.muda({ copias: { hora: h } })
                }}
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {t('settings.computer.backups.atHour', { hora: String(h).padStart(2, '0') })}
                  </option>
                ))}
              </select>
              <Interruptor
                rotulo={t('settings.computer.backup.title')}
                ligado={e.copias.ligadas}
                muda={(v) => pc.muda({ copias: { ligadas: v } })}
              />
            </span>
          </Line>
          <Line
            titulo={t('settings.computer.backups.also')}
            texto={e.copias.outraPasta ?? t('settings.computer.backups.onlyHere')}
          >
            <Button pequeno onClick={() => pc.escolheOutraPasta()}>
              {t('settings.computer.backups.choose')}
            </Button>
          </Line>
          <Line titulo={t('settings.computer.backups.now')} texto={t('settings.computer.backups.nowHint')}>
            <Button
              pequeno
              icone="download"
              disabled={copying}
              onClick={async () => {
                setCopying(true)
                const r = await pc.copiaAgora().catch((x) => ({ ok: false, erro: (x as Error).message }))
                setCopying(false)
                noticesNotify(
                  r.ok
                    ? t('settings.computer.backups.done')
                    : t('settings.computer.backups.failed', {
                        erro: r.erro ?? t('settings.computer.backups.tryAgain'),
                      }),
                  { erro: !r.ok },
                )
              }}
            >
              {copying ? t('settings.computer.backups.copying') : t('settings.computer.backups.copyNow')}
            </Button>
          </Line>
          {e.copias.lista.slice(0, 7).map((c) => (
            <Line
              key={c.caminho}
              titulo={new Date(c.em).toLocaleString(screenLocale())}
              texto={`${(c.bytes / 1024 / 1024).toFixed(1)} MB`}
            >
              <Button
                pequeno
                tipo="fantasma"
                icone="desfazer"
                onClick={async () => {
                  const r = await pc
                    .restaura(c.caminho)
                    .catch((x) => ({ ok: false, erro: (x as Error).message }))
                  if (r.ok) noticesNotify(t('settings.computer.backups.restored'))
                  else if (r.erro !== 'cancelado')
                    noticesNotify(
                      t('settings.computer.backups.restoreFailed', {
                        erro: r.erro ?? t('settings.computer.backups.tryAgain'),
                      }),
                      { erro: true },
                    )
                }}
              >
                {t('settings.computer.backups.restore')}
              </Button>
            </Line>
          ))}
        </div>
      </section>
    </>
  )
}
