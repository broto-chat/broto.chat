import { agentColor } from '@broto/tokens'
import type { Run } from '@broto/types'
import { useState } from 'react'
import { api, type RotinaD } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { pedidosPorAgente } from '../../comum/pedidos'
import { situacaoDoAgente } from '../../comum/situacaoDoAgente'
import { gerencio } from '../../comum/time'
import { useCarrega } from '../../ganchos/carga'
import { useDepois } from '../../ganchos/tempo'
import { Broto, reage } from '../../primitivas/Broto'
import { duracao, Vazio } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { AcessoAba } from './Acesso'
import { Aparencia } from './Aparencia'
import { CerebroAba } from './CerebroAba'
import { Computador } from './Computador'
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
  const [execucoes, setExecucoes] = useState<Run[]>([])
  useDepois(() => reage(id, 'varre-sala', { prioridade: 'ocioso' }), 600, [id])
  const [rotinas, setRotinas] = useState<RotinaD[]>([])
  const [uso, setUso] = useState({ execucoes: 0, entrada: 0, saida: 0 })
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const caixa = useEstado((e) => e.caixa)
  const vivas = useEstado((e) => e.execucoes)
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
  const emCurso = Object.values(vivas).find((e) => e.agenteId === id && e.estado === 'running')
  const situacao = situacaoDoAgente(
    agente,
    pedidosPorAgente(caixa?.itens, painel.aprovacoes).get(agente.id),
    emCurso?.titulo,
  )

  return (
    <div
      className="tm-pagina pf"
      style={{ '--cor-agente': agentColor[agente.cor as keyof typeof agentColor] } as never}
    >
      <header className="pf-topo">
        <span className="pf-broto">
          <Broto
            cor={agente.cor}
            estado={agente.estado}
            expressao={agente.expressao}
            agenteId={agente.id}
            tamanho={124}
            seguir
            interativo
          />
        </span>
        <div className="pf-linha-nome">
          <div className="pf-textos">
            <button type="button" className="pf-volta" onClick={() => vai(`/w/${ws}/equipe`)}>
              <Icone nome="esquerda" tamanho={12} />
              {t('agent.profile.back')}
            </button>
            <h1>{agente.nome}</h1>
            <p>
              <span>{agente.funcao || t('agent.profile.defaultRole')}</span>
              <span aria-hidden="true">·</span>
              <span className={`pf-situacao ${situacao.tom}`}>
                {situacao.tom !== 'quieto' && <i />}
                {situacao.tom === 'ao-vivo'
                  ? t('agent.profile.workingFor', { time: duracao(agente.estadoDesde) })
                  : t(situacao.chave, { title: situacao.titulo ?? '' })}
              </span>
            </p>
          </div>
          <button type="button" className="tm-btn claro" onClick={conversar}>
            <Icone nome="conversa" tamanho={15} />
            {t('agent.profile.chat')}
          </button>
          <div className="menu-ancora">
            <button
              type="button"
              className="tm-btn pf-mais"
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
        </div>
        <nav className="pf-abas" aria-label={t('agent.tabs.label')}>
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
      </header>
      <div className="tm-rolagem">
        <div className="pf-corpo">
          {agente.pausado && (
            <p className="aviso-faixa pf-largo">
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
          {aba === 'visao' && (
            <Visao agente={agente} execucoes={execucoes} rotinas={rotinas.length} uso={uso} />
          )}
          {aba === 'instrucoes' && <Instrucoes agente={agente} />}
          {aba === 'aparencia' && <Aparencia agente={agente} />}
          {aba === 'memoria' && <MemoriaAba agente={agente} />}
          {aba === 'acesso' && <AcessoAba agente={agente} />}
          {aba === 'cerebro' && <CerebroAba agente={agente} />}
          {aba === 'computador' && <Computador agente={agente} />}
          {aba === 'rotinas' && <RotinasDoAgente agente={agente} rotinas={rotinas} />}
        </div>
      </div>
    </div>
  )
}
