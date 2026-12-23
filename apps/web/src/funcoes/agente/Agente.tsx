import type { Execucao } from '@broto/tipos'
import { useState } from 'react'
import { api, type RotinaD } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { ComputadorAba } from '../../comum/ComputadorAba'
import { type Chave, useT } from '../../comum/i18n'
import { gerencio } from '../../comum/time'
import { useCarrega } from '../../ganchos/carga'
import { useDepois } from '../../ganchos/tempo'
import { Broto, reage } from '../../primitivas/Broto'
import { Botao, duracao, ESTADO_INFO, Vazio } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { AcessoAba } from './Acesso'
import { Aparencia } from './Aparencia'
import { CerebroAba } from './CerebroAba'
import { exportaAgente } from './exporta'
import { Instrucoes } from './Instrucoes'
import { MemoriaAba } from './Memoria'
import { RotinasDoAgente } from './Rotinas'
import { Visao } from './Visao'

const ABAS: [string, Chave][] = [
  ['visao', 'agent.tabs.overview'],
  ['instrucoes', 'agent.tabs.instructions'],
  ['aparencia', 'agent.tabs.appearance'],
  ['memoria', 'agent.tabs.memory'],
  ['acesso', 'agent.tabs.access'],
  ['cerebro', 'agent.tabs.brain'],
  ['computador', 'agent.tabs.computer'],
  ['rotinas', 'agent.tabs.routines'],
]

export function Agente({ id, aba }: { id: string; aba: string }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const agente = painel?.agentes.find((a) => a.id === id)
  const [execucoes, setExecucoes] = useState<Execucao[]>([])
  useDepois(() => reage(id, 'varre-sala', { prioridade: 'ocioso' }), 600, [id])
  const [rotinas, setRotinas] = useState<RotinaD[]>([])
  const [uso, setUso] = useState({ execucoes: 0, entrada: 0, saida: 0 })
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [menu, setMenu] = useState(false)
  const [confirmaArquivo, setConfirmaArquivo] = useState(false)

  useCarrega(
    () =>
      api
        .agente(ws, id)
        .then((d) => {
          setExecucoes(d.execucoes)
          setRotinas(d.rotinas)
          setUso(d.uso)
        })
        .catch(() => {}),
    [ws, id],
    {
      aviso: (a) =>
        (a.tipo === 'execucao' && a.execucao.agenteId === id) ||
        (a.tipo === 'rotina' && a.rotina.agenteId === id),
    },
  )

  if (!painel) return null
  if (!agente)
    return (
      <div className="pagina">
        <Vazio titulo={t('agent.notFound.title')} texto={t('agent.notFound.text')} />
      </div>
    )

  const conversar = async () => {
    const c = painel.conversas.find((x) => x.agenteId === agente.id) ?? (await api.conversaCom(ws, agente.id))
    vai(`/w/${ws}/c/${c.id}`)
  }
  const info = ESTADO_INFO[agente.estado]

  return (
    <div className="pagina perfil">
      <header className="perfil-topo">
        <Broto
          cor={agente.cor}
          estado={agente.estado}
          expressao={agente.expressao}
          agenteId={agente.id}
          nome={agente.nome}
          tamanho={112}
          seguir
          interativo
        />
        <div className="perfil-textos">
          <h1>{agente.nome}</h1>
          <p>
            {agente.funcao || t('agent.profile.defaultRole')} ·{' '}
            {agente.pausado ? (
              <span className="discreto">{t('agent.profile.paused')}</span>
            ) : (
              <span className={`papel-texto-${info.papel}`}>{info.texto}</span>
            )}
            {!agente.pausado && agente.estado !== 'parado' && agente.estado !== 'dormindo' && (
              <span className="discreto">
                {' '}
                {t('agent.profile.since', { time: duracao(agente.estadoDesde) })}
              </span>
            )}
          </p>
        </div>
        <span className="espaco" />
        <Botao icone="conversa" pequeno onClick={conversar}>
          {t('agent.profile.chat')}
        </Botao>
        <div className="menu-ancora">
          <button
            type="button"
            className="botao-icone botao-icone-borda"
            aria-label={t('agent.profile.moreActions')}
            onClick={() => {
              setMenu((v) => !v)
              setConfirmaArquivo(false)
            }}
          >
            <Icone nome="pontos" tamanho={17} />
          </button>
          {menu && (
            <div className="menu">
              <button
                type="button"
                onClick={async () => {
                  setMenu(false)
                  await api.mudaAgente(ws, agente.id, { pausado: !agente.pausado })
                }}
              >
                <Icone nome={agente.pausado ? 'play' : 'pausa'} tamanho={15} />{' '}
                {agente.pausado
                  ? t('agent.profile.resume', { name: agente.nome })
                  : t('agent.profile.pause', { name: agente.nome })}
              </button>
              <button
                type="button"
                onClick={async () => {
                  setMenu(false)
                  const d = await api.duplica(ws, agente.id)
                  vai(`/w/${ws}/a/${d.agente.id}`)
                }}
              >
                <Icone nome="duplicar" tamanho={15} /> {t('agent.profile.duplicate')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenu(false)
                  exportaAgente(agente)
                }}
              >
                <Icone nome="download" tamanho={15} /> {t('agent.profile.export')}
              </button>
              {gerencio(painel, eu, agente) && (
                <button
                  type="button"
                  className="perigo"
                  onClick={async () => {
                    if (!confirmaArquivo) {
                      setConfirmaArquivo(true)
                      return
                    }
                    setMenu(false)
                    await api.arquiva(ws, agente.id)
                    vai(`/w/${ws}`)
                  }}
                >
                  <Icone nome="lixo" tamanho={15} />{' '}
                  {confirmaArquivo
                    ? t('agent.profile.archiveConfirm')
                    : t('agent.profile.archive', { name: agente.nome })}
                </button>
              )}
            </div>
          )}
        </div>
      </header>
      <nav className="abas-pagina" aria-label={t('agent.tabs.label')}>
        {ABAS.map(([k, chave]) => (
          <button
            key={k}
            type="button"
            className={aba === k ? 'sel' : ''}
            aria-current={aba === k ? 'page' : undefined}
            onClick={() => vai(`/w/${ws}/a/${id}/${k}`)}
          >
            {t(chave)}
          </button>
        ))}
      </nav>
      {agente.pausado && (
        <p className="aviso-faixa">
          <Icone nome="pausa" tamanho={15} /> {t('agent.profile.pausedBanner', { name: agente.nome })}
          <button
            type="button"
            className="link-botao"
            onClick={() => api.mudaAgente(ws, agente.id, { pausado: false })}
          >
            {t('agent.profile.resumeShort')}
          </button>
        </p>
      )}
      {aba === 'visao' && <Visao agente={agente} execucoes={execucoes} uso={uso} />}
      {aba === 'instrucoes' && <Instrucoes agente={agente} />}
      {aba === 'aparencia' && <Aparencia agente={agente} />}
      {aba === 'memoria' && <MemoriaAba agente={agente} />}
      {aba === 'acesso' && <AcessoAba agente={agente} />}
      {aba === 'cerebro' && <CerebroAba agente={agente} />}
      {aba === 'computador' && <ComputadorAba agente={agente} />}
      {aba === 'rotinas' && <RotinasDoAgente agente={agente} rotinas={rotinas} />}
    </div>
  )
}
