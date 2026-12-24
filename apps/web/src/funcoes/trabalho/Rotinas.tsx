import type { Run } from '@broto/types'
import { useState } from 'react'
import { api, type RoutineDetail } from '../../cliente/api'
import { go } from '../../cliente/route'
import { useEstado } from '../../cliente/store'
import { currentLanguage, useT } from '../../comum/i18n'
import { NewRoutine, OneTimeUrl, ScheduleEditor } from '../../comum/NewRoutine'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { Botao, Campo, Etiqueta, hora, Interruptor, quando, Segmentado, Vazio } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { Menu } from '../../primitivas/Menu'
import { Modal } from '../../primitivas/Modal'
import { AcoesDaPagina } from '../../primitivas/Pagina'
import { proximaVez, ultimaVez } from './momento'
import { RoutineTrust } from './RoutineTrust'
import { fraseDoAviso } from './rotinaAviso'
import { SemanaRotinas } from './SemanaRotinas'

export function Rotinas() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [rotinas, setRotinas] = useState<RoutineDetail[]>([])
  const [nova, setNova] = useState(false)
  const [vista, setVista] = useState<'lista' | 'semana'>('lista')
  const [aberta, setAberta] = useState<string | null>(null)
  const [apagar, setApagar] = useState<RoutineDetail | null>(null)
  const [novaUrl, setNovaUrl] = useState<RoutineDetail | null>(null)
  const [url, setUrl] = useState<{ id: string; url: string } | null>(null)
  const [erro, setErro] = useState('')
  const fuso = useEstado((e) => e.painel?.workspace.ajustes.fuso) ?? 'America/Sao_Paulo'
  useCarrega(
    () =>
      api
        .rotinas(ws)
        .then(setRotinas)
        .catch(() => {}),
    [ws],
    { aviso: (a) => a.tipo === 'rotina' },
  )
  const ativas = rotinas.filter((r) => r.ativa)
  const paradas = rotinas.filter((r) => !r.ativa)
  const geraUrl = async (r: RoutineDetail) => {
    setErro('')
    setNovaUrl(null)
    try {
      setUrl({ id: r.id, url: (await api.novaUrlRotina(ws, r.id)).url })
    } catch (x) {
      setErro(t('work.routines.urlKept', { message: (x as Error).message }))
    }
  }
  const linha = (r: RoutineDetail) => {
    const a = agentes.find((x) => x.id === r.agenteId)
    const falhou = r.ultimoEstado === 'failed'
    const webhook = r.gatilho === 'webhook'
    const liga = r.quando !== 'once' && !webhook
    return (
      <li key={r.id} className={`rotina-linha ${r.ativa ? '' : 'parada'}`}>
        <span className="rotina-broto">
          {a && <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={28} />}
        </span>
        <div className="rotina-nome">
          <h3>{r.nome}</h3>
          <span>
            {a?.nome} · {r.descricao}
          </span>
          {r.trustedSource && (
            <div>
              <Etiqueta papel="neutro" icone="escudo">
                {t('work.routines.trust.badge')}
              </Etiqueta>
            </div>
          )}
          {(falhou || r.aviso) && (
            <div className="rotina-alerta">
              {falhou && (
                <span className="rotina-falhou">
                  {r.ultimaEm
                    ? t('work.routines.failedWhen', { when: quando(r.ultimaEm) })
                    : t('work.routines.failedLabel')}
                </span>
              )}
              {r.aviso && <span>{fraseDoAviso(r.aviso)}</span>}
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
              <Icone nome="relogio" tamanho={13} />
              {proximaVez(r.proximaEm)}
            </>
          ) : (
            t('work.routines.noTime')
          )}
        </span>
        <span className="rotina-ultima">
          {!r.ativa ? null : falhou ? (
            <button type="button" className="secoes-botao mini" onClick={() => api.rodaRotina(ws, r.id)}>
              {t('work.routines.retry')}
            </button>
          ) : r.ultimaEm ? (
            ultimaVez(r.ultimaEm)
          ) : (
            t('work.routines.notRunYet')
          )}
        </span>
        <span className="rotina-liga">
          {liga && (
            <Interruptor
              rotulo={t('work.routines.on', { name: r.nome })}
              ligado={r.ativa}
              muda={(v) => api.mudaRotina(ws, r.id, { ativa: v })}
            />
          )}
        </span>
        <Menu
          rotulo={t('work.routines.more', { name: r.nome })}
          classeBase="secoes-icone"
          itens={[
            { rotulo: t('work.routines.runNow'), faz: () => api.rodaRotina(ws, r.id) },
            { rotulo: t('work.routines.edit'), faz: () => setAberta(aberta === r.id ? null : r.id) },
            ...(webhook && r.temEndereco
              ? [{ rotulo: t('work.routines.newUrl'), faz: () => setNovaUrl(r) }]
              : []),
            { rotulo: t('work.routines.delete'), perigo: true, faz: () => setApagar(r) },
          ]}
        />
        {url?.id === r.id && (
          <div className="rotina-extra">
            <OneTimeUrl url={url.url} aviso={t('work.routines.oldUrl')} fecha={() => setUrl(null)} />
          </div>
        )}
        {aberta === r.id && (
          <DetalheRotina
            rotina={r}
            fecha={() => setAberta(null)}
            changed={(fresh) =>
              setRotinas((l) =>
                l.map((x) =>
                  x.id === fresh.id ? { ...x, ...fresh, trustedSource: !!fresh.trustedSource } : x,
                ),
              )
            }
          />
        )}
      </li>
    )
  }
  const grupo = (titulo: string, lista: RoutineDetail[], colunas: boolean) =>
    lista.length > 0 && (
      <section className="rotinas-grupo" aria-label={titulo}>
        <header>
          <h2>{titulo}</h2>
          <span>{lista.length}</span>
        </header>
        {colunas && (
          <div className="rotinas-colunas" aria-hidden="true">
            <span>{t('work.routines.colRoutine')}</span>
            <span>{t('work.routines.colNext')}</span>
            <span>{t('work.routines.colLast')}</span>
            <span />
          </div>
        )}
        <ul className="secoes-lista">{lista.map(linha)}</ul>
      </section>
    )
  const vazio = rotinas.length === 0 && !nova
  return (
    <>
      <AcoesDaPagina>
        <Segmentado
          rotulo={t('work.routines.view')}
          valor={vista}
          muda={setVista}
          opcoes={[
            { valor: 'lista', texto: t('work.routines.list') },
            { valor: 'semana', texto: t('work.routines.week') },
          ]}
        />
        <button type="button" className="secoes-botao principal" onClick={() => setNova(true)}>
          <Icone nome="mais" tamanho={15} />
          {t('work.routines.new')}
        </button>
      </AcoesDaPagina>
      <div className={vista === 'semana' && !vazio ? 'rotinas-semana-area' : 'secoes-coluna rotinas'}>
        {nova && (
          <section className="cartao">
            <NewRoutine fecha={() => setNova(false)} />
          </section>
        )}
        {erro && <p className="erro-texto">{erro}</p>}
        {vazio ? (
          <Vazio titulo={t('work.routines.empty.title')} texto={t('work.routines.empty.text')}>
            <Botao tipo="principal" icone="mais" onClick={() => setNova(true)}>
              {t('work.routines.new')}
            </Botao>
          </Vazio>
        ) : vista === 'semana' ? (
          <SemanaRotinas rotinas={rotinas} fuso={fuso} verLista={() => setVista('lista')} />
        ) : (
          <>
            {grupo(t('work.routines.active'), ativas, true)}
            {grupo(t('work.routines.paused'), paradas, false)}
          </>
        )}
      </div>
      {apagar && (
        <Modal
          titulo={t('work.routines.deleteQuestion', { name: apagar.nome })}
          texto={t('work.routines.deleteText')}
          fecha={() => setApagar(null)}
          rodape={
            <>
              <Botao tipo="fantasma" onClick={() => setApagar(null)}>
                {t('work.routines.cancel')}
              </Botao>
              <Botao
                tipo="perigo"
                onClick={async () => {
                  const r = apagar
                  setApagar(null)
                  await api.apagaRotina(ws, r.id)
                  setRotinas((l) => l.filter((x) => x.id !== r.id))
                }}
              >
                {t('work.routines.delete')}
              </Botao>
            </>
          }
        />
      )}
      {novaUrl && (
        <Modal
          titulo={t('work.routines.newUrlTitle')}
          texto={t('work.routines.newUrlText')}
          fecha={() => setNovaUrl(null)}
          rodape={
            <>
              <Botao tipo="fantasma" onClick={() => setNovaUrl(null)}>
                {t('work.routines.cancel')}
              </Botao>
              <Botao tipo="principal" onClick={() => geraUrl(novaUrl)}>
                {t('work.routines.newUrl')}
              </Botao>
            </>
          }
        />
      )}
    </>
  )
}

function DetalheRotina({
  rotina: r,
  fecha,
  changed,
}: {
  rotina: RoutineDetail
  fecha: () => void
  changed: (fresh: RoutineDetail) => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [nome, setNome] = useState(r.nome)
  const [quandoR, setQuandoR] = useState(r.quando === 'once' || r.gatilho !== 'schedule' ? '' : r.quando)
  const [instrucao, setInstrucao] = useState(r.instrucao)
  const [vezes, setVezes] = useState<Run[] | null>(null)
  const [erro, setErro] = useState('')
  useCarrega(() => {
    api
      .execucoesDaRotina(ws, r.id)
      .then(setVezes)
      .catch(() => setVezes([]))
  }, [ws, r.id])
  const mudou = nome !== r.nome || instrucao !== r.instrucao || (quandoR && quandoR !== r.quando)
  return (
    <div className="rotina-detalhe">
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setErro('')
          try {
            await api.mudaRotina(ws, r.id, {
              nome,
              instrucao,
              ...(quandoR && quandoR !== r.quando ? { quando: quandoR } : {}),
            })
            fecha()
          } catch (x) {
            setErro((x as Error).message)
          }
        }}
      >
        <Campo rotulo={t('work.routines.name')}>
          <input value={nome} onChange={(e) => setNome(e.target.value)} required />
        </Campo>
        {quandoR && <ScheduleEditor valor={quandoR} muda={setQuandoR} />}
        <Campo rotulo={t('work.routines.whatToDo')}>
          <textarea value={instrucao} onChange={(e) => setInstrucao(e.target.value)} rows={3} required />
        </Campo>
        {r.trustedSource && instrucao.trim() !== r.instrucao && (
          <p className="discreto pequeno" role="status">
            {t('work.routines.trust.willAsk')}
          </p>
        )}
        {erro && <p className="erro-texto">{erro}</p>}
        <div className="linha">
          <span className="espaco" />
          <Botao pequeno tipo="fantasma" onClick={fecha}>
            {t('work.routines.close')}
          </Botao>
          {mudou && (
            <Botao pequeno tipo="principal" type="submit">
              {t('work.routines.save')}
            </Botao>
          )}
        </div>
      </form>
      {r.gatilho !== 'schedule' && <RoutineTrust routine={r} changed={changed} />}
      <p className="campo-rotulo">{t('work.routines.lastRuns')}</p>
      {vezes === null ? (
        <p className="discreto pequeno">{t('work.routines.loading')}</p>
      ) : vezes.length === 0 ? (
        <p className="discreto pequeno">{t('work.routines.neverRan')}</p>
      ) : (
        <ul className="historico-rotina">
          {vezes.map((e) => (
            <li key={e.id}>
              <Icone
                nome={e.estado === 'ready' ? 'done' : e.estado === 'failed' ? 'failed' : 'relogio'}
                tamanho={14}
                className={`papel-texto-${e.estado === 'failed' ? 'erro' : e.estado === 'ready' ? 'pronto' : 'neutro'}`}
              />
              <span className="item-textos">
                <span className="item-nome">
                  {quando(e.criadoEm)} · {hora(e.criadoEm)}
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
      )}
    </div>
  )
}
