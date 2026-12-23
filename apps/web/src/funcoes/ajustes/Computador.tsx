import type { AlcanceApp, EstadoComputador, PonteApp } from '@broto/tipos'
import { localeDaTela } from '@broto/tipos'
import { useCallback, useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado, usePode } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { useMudancasDoComputador } from '../../ganchos/ponte'
import { useIntervalo } from '../../ganchos/tempo'
import { avisa } from '../../primitivas/Avisos'
import { Broto } from '../../primitivas/Broto'
import { Botao, Etiqueta, Interruptor, quando, Segmentado } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { Linha } from '../../primitivas/Linha'
import { partesDoBuild, textoParaCopiar } from './linhaDoBuild'
import { TamanhoDoNotch, TelasDoNotch } from './NotchAjustes'
import { Atividade, OApp } from './ServidorLocal'

export const ponteDoApp = () => (window as unknown as { brotoApp?: PonteApp }).brotoApp?.computador

type Aba = 'geral' | 'pastas' | 'servidor' | 'atividade' | 'app'

export function ComputadorSecao() {
  const { t, plural } = useT()
  const pc = ponteDoApp()
  const [e, setE] = useState<EstadoComputador | null>(null)
  const [aba, setAba] = useState<Aba>('geral')
  const [erro, setErro] = useState('')
  const recarrega = useCallback(() => {
    pc?.estado()
      .then(setE)
      .catch((x) => setErro((x as Error).message))
  }, [pc])
  useMudancasDoComputador(pc, recarrega)
  useIntervalo(recarrega, pc ? 5000 : null)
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
  if (!e) return <p className="discreto">{erro || t('settings.computer.loading')}</p>
  const abas: { valor: Aba; texto: string }[] = [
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
          <Icone nome="computador" tamanho={30} />
          <Broto cor="ouro" tamanho={18} estado={e.emUso.length ? 'trabalhando' : 'parado'} />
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
      <Segmentado rotulo={t('settings.computer.parts')} valor={aba} opcoes={abas} muda={setAba} />
      {aba === 'geral' && <Geral e={e} pc={pc} />}
      {aba === 'pastas' && <Pastas e={e} pc={pc} />}
      {aba === 'servidor' && <Servidor e={e} pc={pc} />}
      {aba === 'atividade' && <Atividade e={e} />}
      {aba === 'app' && <OApp e={e} pc={pc} />}
    </>
  )
}

export function VersaoInstalada({ e }: { e: EstadoComputador }) {
  const { t } = useT()
  const p = partesDoBuild(e)
  const [copiado, setCopiado] = useState(false)
  const [falhou, setFalhou] = useState(false)
  if (!p) return null
  const copia = () => {
    navigator.clipboard
      ?.writeText(textoParaCopiar(p))
      .then(() => {
        setCopiado(true)
        setTimeout(() => setCopiado(false), 2000)
      })
      .catch(() => {
        setCopiado(false)
        setFalhou(true)
        setTimeout(() => setFalhou(false), 3000)
      })
  }
  return (
    <Linha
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
      <Botao pequeno onClick={copia}>
        <span className="computador-copiar" aria-live="polite">
          {copiado
            ? t('settings.computer.copied')
            : falhou
              ? t('settings.computer.copyFailed')
              : t('settings.computer.copy')}
        </span>
      </Botao>
    </Linha>
  )
}

export type Ponte = NonNullable<ReturnType<typeof ponteDoApp>>

const PAPEL: Record<string, { papel: 'pronto' | 'erro' | 'atencao'; texto: Chave }> = {
  sim: { papel: 'pronto', texto: 'settings.computer.perm.yes' },
  nao: { papel: 'erro', texto: 'settings.computer.perm.no' },
  talvez: { papel: 'atencao', texto: 'settings.computer.perm.maybe' },
}

const ALCANCE_ROTULO: Record<AlcanceApp['tipo'], Chave> = {
  local: 'settings.computer.reach.tag.local',
  tailscale: 'settings.computer.reach.tag.tailscale',
  funnel: 'settings.computer.reach.tag.funnel',
  endereco: 'settings.computer.reach.tag.address',
}

function Geral({ e, pc }: { e: EstadoComputador; pc: Ponte }) {
  const { t } = useT()
  const mac = e.plataforma === 'darwin'
  const rotuloDaPermissao = (estado: string) => {
    const chave = PAPEL[estado]?.texto
    return chave ? t(chave) : undefined
  }
  return (
    <>
      {e.permissoes.length > 0 && (
        <section className="grupo-ajustes">
          <h3>{mac ? t('settings.computer.perm.mac') : t('settings.computer.perm.screen')}</h3>
          <div className="lista-ajustes">
            {e.permissoes.map((p) => (
              <Linha
                key={p.id}
                titulo={p.nome}
                texto={p.dica && p.estado !== 'sim' ? `${p.para}. ${p.dica}` : p.para}
              >
                <span className="linha">
                  <Etiqueta papel={PAPEL[p.estado]?.papel ?? 'neutro'}>
                    {p.estado === 'sim' && !mac
                      ? t('settings.computer.perm.ready')
                      : rotuloDaPermissao(p.estado)}
                  </Etiqueta>
                  {mac && p.estado !== 'sim' && (
                    <Botao
                      pequeno
                      tipo={p.estado === 'nao' ? 'principal' : 'secundario'}
                      onClick={() => pc.pedePermissao(p.id)}
                    >
                      {p.id === 'notificacoes'
                        ? t('settings.computer.perm.test')
                        : t('settings.computer.perm.allow')}
                    </Botao>
                  )}
                </span>
              </Linha>
            ))}
          </div>
          {mac && <p className="discreto pequeno">{t('settings.computer.perm.macHint')}</p>}
        </section>
      )}
      <QuemUsa e={e} pc={pc} />
      <section className="grupo-ajustes">
        <h3>{t('settings.computer.ready')}</h3>
        <div className="lista-ajustes">
          {e.modo === 'local' && (
            <Linha
              titulo={t('settings.computer.reach.title')}
              texto={
                e.alcance.tipo === 'local'
                  ? t('settings.computer.reach.local')
                  : t('settings.computer.reach.at', { endereco: e.servidor?.publico ?? '' })
              }
            >
              <Etiqueta papel={e.alcance.tipo === 'local' ? 'neutro' : 'pronto'}>
                {t(ALCANCE_ROTULO[e.alcance.tipo])}
              </Etiqueta>
            </Linha>
          )}
          <Linha
            titulo={mac ? t('settings.computer.open.mac') : t('settings.computer.open.pc')}
            texto={t('settings.computer.open.hint')}
          >
            <Interruptor
              rotulo={t('settings.computer.open.label')}
              ligado={e.abreAoLigar}
              muda={(v) => pc.muda({ abreAoLigar: v })}
            />
          </Linha>
          {mac && (
            <Linha
              titulo={t('settings.computer.autologin.title')}
              texto={t('settings.computer.autologin.hint')}
            >
              <Botao pequeno onClick={() => pc.abreAjustesDoSistema('login')}>
                {t('settings.computer.autologin.open')}
              </Botao>
            </Linha>
          )}
          {e.modo === 'local' && (
            <Linha
              titulo={t('settings.computer.backup.title')}
              texto={
                e.copias.ultima
                  ? t('settings.computer.backup.last', { quando: quando(e.copias.ultima) })
                  : t('settings.computer.backup.none')
              }
            >
              <Interruptor
                rotulo={t('settings.computer.backup.title')}
                ligado={e.copias.ligadas}
                muda={(v) => pc.muda({ copias: { ligadas: v } })}
              />
            </Linha>
          )}
          <Linha titulo={t('settings.computer.auto.title')} texto={t('settings.computer.auto.hint')}>
            <Interruptor
              rotulo={t('settings.computer.auto.label')}
              ligado={e.atualizacao.automatica}
              muda={(v) => pc.muda({ atualizacao: { automatica: v } })}
            />
          </Linha>
          <Linha
            titulo={t('settings.computer.sleep.title')}
            texto={e.acordado ? t('settings.computer.sleep.awake') : t('settings.computer.sleep.normal')}
          >
            <Interruptor
              rotulo={t('settings.computer.sleep.label')}
              ligado={e.naoDormir}
              muda={(v) => pc.muda({ naoDormir: v })}
            />
          </Linha>
          {(mac || e.plataforma === 'win32') && e.notch?.disponivel && (
            <Linha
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
            </Linha>
          )}
          {(mac || e.plataforma === 'win32') && e.notch?.disponivel && e.notch.ligado && (
            <>
              <TamanhoDoNotch notch={e.notch} pc={pc} />
              <TelasDoNotch notch={e.notch} pc={pc} />
              <AppsSemChamada lista={e.notch.semChamada ?? []} pc={pc} />
            </>
          )}
        </div>
      </section>
    </>
  )
}

function AppsSemChamada({ lista, pc }: { lista: string[]; pc: Ponte }) {
  const { t } = useT()
  if (!lista.length) return null
  return (
    <Linha titulo={t('settings.computer.noAsk.title')} texto={t('settings.computer.noAsk.hint')}>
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
    </Linha>
  )
}

function QuemUsa({ e, pc }: { e: EstadoComputador; pc: Ponte }) {
  const { t } = useT()
  const painel = useEstado((s) => s.painel)
  const podeMaquinas = usePode('maquinas.gerenciar')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  if (!painel) return null
  const ws = painel.workspace
  const daqui = e.maquinas.find((m) => m.workspaceId === ws.id)
  const outros = e.maquinas.filter((m) => m.workspaceId !== ws.id)
  const nomeAgente = (id: string) =>
    painel.agentes.find((a) => a.id === id)?.nome ?? t('settings.computer.anAgent')
  const libera = async () => {
    setErro('')
    setOcupado(true)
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
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }
  return (
    <section className="grupo-ajustes">
      <h3>{t('settings.computer.who.title')}</h3>
      <div className="lista-ajustes">
        <Linha
          titulo={ws.nome}
          texto={
            daqui
              ? t('settings.computer.who.yes', {
                  conectando: daqui.ligada && !daqui.conectada ? t('settings.computer.who.connecting') : '',
                })
              : t('settings.computer.who.no')
          }
        >
          {daqui ? (
            <span className="linha">
              <Interruptor
                rotulo={t('settings.computer.who.agentsOf', { nome: ws.nome })}
                ligado={daqui.ligada}
                muda={(v) => pc.ligaMaquina({ ...daqui, ligada: v })}
              />
            </span>
          ) : (
            <Botao pequeno tipo="principal" disabled={!podeMaquinas || ocupado} onClick={libera}>
              {ocupado ? t('settings.computer.who.releasing') : t('settings.computer.who.release')}
            </Botao>
          )}
        </Linha>
        {outros.map((m) => (
          <Linha key={m.workspaceId} titulo={m.workspaceNome} texto={t('settings.computer.who.other')}>
            <span className="linha">
              <Interruptor
                rotulo={t('settings.computer.who.agentsOfOther', { nome: m.workspaceNome })}
                ligado={m.ligada}
                muda={(v) => pc.ligaMaquina({ ...m, ligada: v })}
              />
              <Botao pequeno tipo="fantasma" onClick={() => pc.esqueceMaquina(m.workspaceId)}>
                {t('settings.computer.who.forget')}
              </Botao>
            </span>
          </Linha>
        ))}
      </div>
      {!daqui && !podeMaquinas && <p className="discreto pequeno">{t('settings.computer.who.needPerm')}</p>}
      {erro && <p className="erro-texto pequeno">{erro}</p>}
      {e.emUso.length > 0 && (
        <div className="em-uso">
          <Broto cor="ouro" tamanho={22} estado="trabalhando" />
          <span>
            {e.emUso
              .map(
                (u) =>
                  `${u.workspaceId === ws.id ? nomeAgente(u.agente) : t('settings.computer.anAgent')}: ${u.acao}`,
              )
              .join(' · ')}
          </span>
          <Botao pequeno tipo="perigo" icone="parar" onClick={() => pc.paraTodas()}>
            {t('settings.computer.who.stopAll')}
          </Botao>
        </div>
      )}
    </section>
  )
}

function Pastas({ e, pc }: { e: EstadoComputador; pc: Ponte }) {
  const { t } = useT()
  const pastas: [string, string | null][] = [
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
          {pastas
            .filter((p): p is [string, string] => Boolean(p[1]))
            .map(([nome, caminho]) => (
              <Linha key={nome} titulo={nome} texto={caminho}>
                <Botao pequeno icone="pasta" onClick={() => pc.abre(caminho)}>
                  {t('settings.computer.folders.open')}
                </Botao>
              </Linha>
            ))}
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.computer.tools.title')}</h3>
        <div className="lista-ajustes ferramentas-pc">
          {e.ferramentas.map((f) => (
            <Linha key={f.nome} titulo={f.nome} texto={f.caminho ?? t('settings.computer.tools.missing')}>
              <Etiqueta papel={f.caminho ? 'pronto' : 'neutro'}>
                {f.caminho ? t('settings.computer.tools.has') : '—'}
              </Etiqueta>
            </Linha>
          ))}
        </div>
        <p className="discreto pequeno">{t('settings.computer.tools.hint')}</p>
      </section>
    </>
  )
}

function Servidor({ e, pc }: { e: EstadoComputador; pc: Ponte }) {
  const { t } = useT()
  const [tipo, setTipo] = useState<AlcanceApp['tipo']>(e.alcance.tipo)
  const [endereco, setEndereco] = useState(e.alcance.tipo === 'endereco' ? e.alcance.endereco : '')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [hora, setHora] = useState(e.copias.hora)
  const [copiando, setCopiando] = useState(false)
  const muda =
    tipo !== e.alcance.tipo ||
    (tipo === 'endereco' && endereco !== (e.alcance.tipo === 'endereco' ? e.alcance.endereco : ''))
  const aplica = async () => {
    setErro('')
    setOcupado(true)
    const r = await pc.alcance(tipo === 'endereco' ? { tipo, endereco } : { tipo })
    setOcupado(false)
    if (!r.ok) setErro(r.erro ?? t('settings.computer.failed'))
  }
  const s = e.servidor
  return (
    <>
      <section className="grupo-ajustes">
        <h3>{t('settings.computer.server.title')}</h3>
        <div className="lista-ajustes">
          <Linha
            titulo={s?.rodando ? t('settings.computer.server.on') : t('settings.computer.server.off')}
            texto={
              t('settings.computer.server.at', { endereco: e.endereco }) +
              (s?.porta ? t('settings.computer.server.port', { porta: s.porta }) : '')
            }
          >
            <span className="linha">
              <Etiqueta papel={s?.rodando ? 'pronto' : 'erro'}>
                {s?.rodando ? t('settings.computer.server.running') : t('settings.computer.server.stopped')}
              </Etiqueta>
              <Botao pequeno icone="reiniciar" onClick={() => pc.reinicia()}>
                {t('settings.computer.server.restart')}
              </Botao>
            </span>
          </Linha>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.computer.reach.section')}</h3>
        <div className="lista-ajustes alcance">
          <label className="opcao-alcance">
            <input type="radio" name="alcance" checked={tipo === 'local'} onChange={() => setTipo('local')} />
            <span>
              <strong>{t('settings.computer.reach.localOpt')}</strong>
              <small>{t('settings.computer.reach.localHint')}</small>
            </span>
          </label>
          <label className="opcao-alcance">
            <input
              type="radio"
              name="alcance"
              checked={tipo === 'tailscale'}
              onChange={() => setTipo('tailscale')}
            />
            <span>
              <strong>{t('settings.computer.reach.tailscale')}</strong>
              <small>
                {t('settings.computer.reach.tailscaleHint')}
                {e.tailscale.ligado && e.tailscale.nome
                  ? t('settings.computer.reach.tailscaleName', { nome: e.tailscale.nome })
                  : ''}
              </small>
              {!e.tailscale.instalado && tipo === 'tailscale' && (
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
                    <Icone nome="download" tamanho={14} />
                    {t('settings.computer.reach.getTailscale')}
                  </a>
                </>
              )}
              {e.tailscale.instalado && !e.tailscale.ligado && tipo === 'tailscale' && (
                <small className="atencao-texto">{t('settings.computer.reach.openTailscale')}</small>
              )}
            </span>
          </label>
          <label className="opcao-alcance">
            <input
              type="radio"
              name="alcance"
              checked={tipo === 'funnel'}
              onChange={() => setTipo('funnel')}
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
              checked={tipo === 'endereco'}
              onChange={() => setTipo('endereco')}
            />
            <span>
              <strong>{t('settings.computer.reach.mine')}</strong>
              <small>{t('settings.computer.reach.mineHint', { porta: s?.porta ?? '' })}</small>
              {tipo === 'endereco' && (
                <input
                  className="entrada"
                  placeholder={t('settings.example.tunnel')}
                  value={endereco}
                  onChange={(x) => setEndereco(x.target.value)}
                />
              )}
            </span>
          </label>
          {muda && (
            <div className="linha-ajuste fim">
              <Botao pequeno tipo="fantasma" onClick={() => setTipo(e.alcance.tipo)}>
                {t('settings.computer.reach.cancel')}
              </Botao>
              <Botao
                pequeno
                tipo="principal"
                disabled={ocupado || (tipo === 'endereco' && !endereco)}
                onClick={aplica}
              >
                {ocupado ? t('settings.computer.reach.linking') : t('settings.computer.reach.apply')}
              </Botao>
            </div>
          )}
        </div>
        {erro && <p className="erro-texto pequeno">{erro}</p>}
        <p className="discreto pequeno">{t('settings.computer.reach.otherDevice')}</p>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.computer.backups.title')}</h3>
        <div className="lista-ajustes">
          <Linha
            titulo={t('settings.computer.backups.night')}
            texto={
              e.copias.ultima
                ? t('settings.computer.backup.last', { quando: quando(e.copias.ultima) })
                : t('settings.computer.backup.none')
            }
          >
            <span className="linha">
              <select
                className="hora-copia"
                aria-label={t('settings.computer.backups.hourLabel')}
                value={hora}
                onChange={(x) => {
                  const h = Number(x.target.value)
                  setHora(h)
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
          </Linha>
          <Linha
            titulo={t('settings.computer.backups.also')}
            texto={e.copias.outraPasta ?? t('settings.computer.backups.onlyHere')}
          >
            <Botao pequeno onClick={() => pc.escolheOutraPasta()}>
              {t('settings.computer.backups.choose')}
            </Botao>
          </Linha>
          <Linha titulo={t('settings.computer.backups.now')} texto={t('settings.computer.backups.nowHint')}>
            <Botao
              pequeno
              icone="download"
              disabled={copiando}
              onClick={async () => {
                setCopiando(true)
                const r = await pc.copiaAgora().catch((x) => ({ ok: false, erro: (x as Error).message }))
                setCopiando(false)
                avisa(
                  r.ok
                    ? t('settings.computer.backups.done')
                    : t('settings.computer.backups.failed', {
                        erro: r.erro ?? t('settings.computer.backups.tryAgain'),
                      }),
                  { erro: !r.ok },
                )
              }}
            >
              {copiando ? t('settings.computer.backups.copying') : t('settings.computer.backups.copyNow')}
            </Botao>
          </Linha>
          {e.copias.lista.slice(0, 7).map((c) => (
            <Linha
              key={c.caminho}
              titulo={new Date(c.em).toLocaleString(localeDaTela())}
              texto={`${(c.bytes / 1024 / 1024).toFixed(1)} MB`}
            >
              <Botao
                pequeno
                tipo="fantasma"
                icone="desfazer"
                onClick={async () => {
                  const r = await pc
                    .restaura(c.caminho)
                    .catch((x) => ({ ok: false, erro: (x as Error).message }))
                  if (r.ok) avisa(t('settings.computer.backups.restored'))
                  else if (r.erro !== 'cancelado')
                    avisa(
                      t('settings.computer.backups.restoreFailed', {
                        erro: r.erro ?? t('settings.computer.backups.tryAgain'),
                      }),
                      { erro: true },
                    )
                }}
              >
                {t('settings.computer.backups.restore')}
              </Botao>
            </Linha>
          ))}
        </div>
      </section>
    </>
  )
}
