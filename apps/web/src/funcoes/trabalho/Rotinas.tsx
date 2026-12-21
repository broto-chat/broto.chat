import type { Execucao } from '@broto/tipos'
import { proxima } from '@broto/tipos/cron'
import { useState } from 'react'
import { api, type RotinaD } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { idiomaAtual, useT } from '../../comum/i18n'
import { EditorHorario, NovaRotina, UrlUmaVez } from '../../comum/NovaRotina'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { Botao, Campo, Etiqueta, hora, Interruptor, quando, Segmentado, Vazio } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { Modal } from '../../primitivas/Modal'
import { fraseDoAviso } from './rotinaAviso'

export function Rotinas() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [rotinas, setRotinas] = useState<RotinaD[]>([])
  const [nova, setNova] = useState(false)
  const [apagar, setApagar] = useState<string | null>(null)
  const [vista, setVista] = useState<'lista' | 'semana'>('lista')
  const [aberta, setAberta] = useState<string | null>(null)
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
  const linha = (r: RotinaD) => {
    const a = agentes.find((x) => x.id === r.agenteId)
    return (
      <li key={r.id} className={`rotina-cartao ${aberta === r.id ? 'aberta' : ''}`}>
        {a && <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={28} />}
        <span className="item-textos">
          <span className="item-nome">{r.nome}</span>
          <span className="item-sub">
            {a?.nome} · {r.descricao}
            {r.ativa && r.proximaEm ? ` · ${t('work.routines.next', { when: quando(r.proximaEm) })}` : ''}
            {r.ultimaEm ? ` · ${t('work.routines.last', { when: quando(r.ultimaEm) })}` : ''}
          </span>
          {r.gatilho === 'webhook' && r.temEndereco && <EnderecoWebhook rotina={r} />}
          {r.aviso && <span className="item-sub aviso-rotina">{fraseDoAviso(r.aviso)}</span>}
        </span>
        <span className="rotina-selo">
          {r.ultimoEstado === 'falhou' && (
            <Etiqueta papel="erro" icone="aviso">
              {t('work.routines.failed')}
            </Etiqueta>
          )}
        </span>
        <span className="linha acao-ao-passar">
          <Botao pequeno tipo="fantasma" icone="play" onClick={() => api.rodaRotina(ws, r.id)}>
            {t('work.routines.runNow')}
          </Botao>
          <button
            type="button"
            className="botao-icone"
            aria-label={t('work.routines.editLabel', { name: r.nome })}
            aria-expanded={aberta === r.id}
            title={t('work.routines.editTitle')}
            onClick={() => setAberta(aberta === r.id ? null : r.id)}
          >
            <Icone nome={aberta === r.id ? 'cima' : 'historico'} tamanho={15} />
          </button>
        </span>
        <span className="rotina-interruptor">
          {r.quando !== 'uma vez' && r.gatilho !== 'webhook' && (
            <Interruptor
              rotulo={t('work.routines.on', { name: r.nome })}
              ligado={r.ativa}
              muda={(v) => api.mudaRotina(ws, r.id, { ativa: v })}
            />
          )}
        </span>
        <button
          type="button"
          className={`botao-icone ${apagar === r.id ? 'perigo' : ''}`}
          aria-label={
            apagar === r.id
              ? t('work.routines.confirmDelete', { name: r.nome })
              : t('work.routines.delete', { name: r.nome })
          }
          title={apagar === r.id ? t('work.routines.clickAgain') : t('work.routines.deleteTitle')}
          onClick={async () => {
            if (apagar !== r.id) {
              setApagar(r.id)
              setTimeout(() => setApagar((x) => (x === r.id ? null : x)), 3000)
              return
            }
            await api.apagaRotina(ws, r.id)
            setRotinas((l) => l.filter((x) => x.id !== r.id))
          }}
        >
          <Icone nome="lixo" tamanho={15} />
        </button>
        {aberta === r.id && <DetalheRotina rotina={r} fecha={() => setAberta(null)} />}
      </li>
    )
  }
  return (
    <section>
      <div className="linha margem-baixo">
        <Segmentado
          rotulo={t('work.routines.view')}
          valor={vista}
          muda={setVista}
          opcoes={[
            { valor: 'lista', texto: t('work.routines.list') },
            { valor: 'semana', texto: t('work.routines.week') },
          ]}
        />
        <span className="espaco" />
        <Botao tipo="principal" pequeno icone="mais" onClick={() => setNova(true)}>
          {t('work.routines.new')}
        </Botao>
      </div>
      {nova && (
        <section className="cartao">
          <NovaRotina fecha={() => setNova(false)} />
        </section>
      )}
      {rotinas.length === 0 && !nova ? (
        <Vazio titulo={t('work.routines.empty.title')} texto={t('work.routines.empty.text')}>
          <Botao tipo="principal" icone="mais" onClick={() => setNova(true)}>
            {t('work.routines.new')}
          </Botao>
        </Vazio>
      ) : vista === 'semana' ? (
        <SemanaRotinas rotinas={rotinas} fuso={fuso} />
      ) : (
        <>
          {ativas.length > 0 && <ul className="lista-rotinas-grande">{ativas.map(linha)}</ul>}
          {paradas.length > 0 && (
            <>
              <p className="secao-titulo">{t('work.routines.paused')}</p>
              <ul className="lista-rotinas-grande">{paradas.map(linha)}</ul>
            </>
          )}
        </>
      )}
    </section>
  )
}

function DetalheRotina({ rotina: r, fecha }: { rotina: RotinaD; fecha: () => void }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [nome, setNome] = useState(r.nome)
  const [quandoR, setQuandoR] = useState(r.quando === 'uma vez' || r.gatilho !== 'agenda' ? '' : r.quando)
  const [instrucao, setInstrucao] = useState(r.instrucao)
  const [vezes, setVezes] = useState<Execucao[] | null>(null)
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
        {quandoR && <EditorHorario valor={quandoR} muda={setQuandoR} />}
        <Campo rotulo={t('work.routines.whatToDo')}>
          <textarea value={instrucao} onChange={(e) => setInstrucao(e.target.value)} rows={3} required />
        </Campo>
        {erro && <p className="erro-texto">{erro}</p>}
        {mudou && (
          <div className="linha">
            <span className="espaco" />
            <Botao pequeno tipo="principal" type="submit">
              {t('work.routines.save')}
            </Botao>
          </div>
        )}
      </form>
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
                nome={e.estado === 'pronta' ? 'feito' : e.estado === 'falhou' ? 'falhou' : 'relogio'}
                tamanho={14}
                className={`papel-texto-${e.estado === 'falhou' ? 'erro' : e.estado === 'pronta' ? 'pronto' : 'neutro'}`}
              />
              <span className="item-textos">
                <span className="item-nome">
                  {quando(e.criadoEm)} · {hora(e.criadoEm)}
                </span>
                <span className="item-sub">
                  {e.erro ??
                    (e.estado === 'pronta'
                      ? t(
                          e.passos.length === 1
                            ? 'work.routines.runSummary.one'
                            : 'work.routines.runSummary.other',
                          {
                            n: e.passos.length,
                            tokens: (e.tokensEntrada + e.tokensSaida).toLocaleString(idiomaAtual()),
                          },
                        )
                      : e.estado)}
                </span>
              </span>
              {e.conversaId && (
                <button
                  type="button"
                  className="link-botao pequeno"
                  onClick={() => vai(`/w/${ws}/c/${e.conversaId}`)}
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

function SemanaRotinas({ rotinas, fuso }: { rotinas: RotinaD[]; fuso: string }) {
  const { t } = useT()
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const hoje = new Date()
  hoje.setHours(0, 0, 0, 0)
  const ini = hoje.getTime()
  const fim = ini + 7 * 86_400_000
  type Vez = { r: RotinaD; em: number; feita: boolean }
  const vezes: Vez[] = []
  for (const r of rotinas) {
    if (r.ultimaEm && r.ultimaEm >= ini) vezes.push({ r, em: r.ultimaEm, feita: true })
    if (!r.ativa || r.gatilho !== 'agenda') continue
    if (r.quando === 'uma vez') {
      if (r.proximaEm && r.proximaEm < fim) vezes.push({ r, em: r.proximaEm, feita: false })
      continue
    }
    let ts = Date.now()
    for (let i = 0; i < 40; i++) {
      try {
        ts = proxima(r.quando, ts, fuso)
      } catch {
        break
      }
      if (ts >= fim) break
      vezes.push({ r, em: ts, feita: false })
    }
  }
  const dias = Array.from({ length: 7 }, (_, i) => ini + i * 86_400_000)
  return (
    <div className="semana-rotinas">
      {dias.map((d, i) => {
        const doDia = vezes.filter((v) => v.em >= d && v.em < d + 86_400_000).sort((a, b) => a.em - b.em)
        const data = new Date(d)
        return (
          <section key={d} className={`semana-dia ${i === 0 ? 'hoje' : ''}`}>
            <header>
              <span>
                {i === 0
                  ? t('work.routines.today')
                  : data.toLocaleDateString(idiomaAtual(), { weekday: 'short' })}
              </span>
              <strong>{data.getDate()}</strong>
            </header>
            {doDia.length === 0 ? (
              <p className="discreto pequeno">{t('work.routines.nothing')}</p>
            ) : (
              doDia.map((v) => {
                const a = agentes.find((x) => x.id === v.r.agenteId)
                const falhou = v.feita && v.r.ultimoEstado === 'falhou'
                return (
                  <div
                    key={`${v.r.id}-${v.em}`}
                    className={`semana-vez ${v.feita ? 'feita' : ''} ${falhou ? 'falhou' : ''}`}
                    title={`${v.r.nome} · ${a?.nome ?? ''}`}
                  >
                    <span className="semana-hora">{hora(v.em)}</span>
                    {a && (
                      <Broto
                        cor={a.cor}
                        agenteId={a.id}
                        estado={a.estado}
                        expressao={a.expressao}
                        tamanho={20}
                      />
                    )}
                    <span className="semana-nome">{v.r.nome}</span>
                  </div>
                )
              })
            )}
          </section>
        )
      })}
    </div>
  )
}

function EnderecoWebhook({ rotina }: { rotina: RotinaD }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [confirma, setConfirma] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const gera = async () => {
    setErro('')
    setConfirma(false)
    try {
      setUrl((await api.novaUrlRotina(ws, rotina.id)).url)
    } catch (x) {
      setErro(t('work.routines.urlKept', { message: (x as Error).message }))
    }
  }
  if (url) return <UrlUmaVez url={url} aviso={t('work.routines.oldUrl')} fecha={() => setUrl(null)} />
  return (
    <span className="webhook">
      <Icone nome="link" tamanho={13} />
      <span>{t('work.routines.secretSaved')}</span>
      <button type="button" className="link-botao pequeno" onClick={() => setConfirma(true)}>
        {t('work.routines.newUrl')}
      </button>
      {erro && <span className="erro-texto">{erro}</span>}
      {confirma && (
        <Modal
          titulo={t('work.routines.newUrlTitle')}
          texto={t('work.routines.newUrlText')}
          fecha={() => setConfirma(false)}
          rodape={
            <>
              <Botao tipo="fantasma" onClick={() => setConfirma(false)}>
                {t('work.routines.cancel')}
              </Botao>
              <Botao tipo="principal" onClick={gera}>
                {t('work.routines.newUrl')}
              </Botao>
            </>
          }
        />
      )}
    </span>
  )
}
