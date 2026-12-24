import { type Conversation as Conv, effectiveAccess, type Participant, type Run } from '@broto/types'
import { type ReactNode, useState } from 'react'
import { api, type RotinaD } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { DetalheExecucao } from '../../comum/DetalheExecucao'
import { useT } from '../../comum/i18n'
import { nomeDoModelo } from '../../comum/Modelo'
import { maquinaDoAgente } from '../../comum/maquinas'
import { useCarrega } from '../../ganchos/carga'
import { useDepois } from '../../ganchos/tempo'
import { Broto, reage } from '../../primitivas/Broto'
import { ESTADO_INFO, iniciais, quando } from '../../primitivas/base'
import { CartaoComPonteiro } from '../../primitivas/CartaoComPonteiro'
import { NOME_CARGO } from '../../primitivas/Gente'
import { Icone, type NomeIcone } from '../../primitivas/Icone'
import { ComputadorAba as Computador } from './ComputadorAba'
import { ComputadorDoAgente, MiniaturaTela } from './ComputadorDoAgente'
import { PermissoesCanal, resumoPermissoes } from './PermissoesCanal'

type Sub = 'raiz' | 'computador'

function Linha({
  icone,
  rotulo,
  valor,
  onClick,
}: {
  icone: NomeIcone
  rotulo: string
  valor: ReactNode
  onClick: () => void
}) {
  return (
    <button type="button" className="painel-linha" onClick={onClick}>
      <Icone nome={icone} tamanho={16} />
      <span className="linha-rotulo">{rotulo}</span>
      <span className="espaco" />
      <span className="linha-valor">{valor}</span>
      <Icone nome="direita" tamanho={14} />
    </button>
  )
}

function TopoDoPainel({ titulo, fecha, volta }: { titulo: string; fecha: () => void; volta?: () => void }) {
  const { t } = useT()
  return (
    <header className="painel-topo">
      {volta && (
        <button
          type="button"
          className="conversa-topo-botao"
          aria-label={t('chat.panel.back')}
          onClick={volta}
        >
          <Icone nome="esquerda" tamanho={16} />
        </button>
      )}
      <h2 className="painel-titulo">{titulo}</h2>
      <button
        type="button"
        className="conversa-topo-botao"
        aria-label={t('chat.panel.close')}
        onClick={fecha}
      >
        <Icone nome="x" tamanho={16} />
      </button>
    </header>
  )
}

export function PainelAgente({
  agenteId,
  fecha,
  naTela = false,
}: {
  agenteId: string
  fecha: () => void
  naTela?: boolean
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const agente = painel?.agentes.find((a) => a.id === agenteId)
  const [sub, setSub] = useState<Sub>('raiz')
  useDepois(() => reage(agenteId, 'varre-sala', { prioridade: 'ocioso' }), 600, [agenteId])
  const [rotinas, setRotinas] = useState<RotinaD[]>([])
  const [recentes, setRecentes] = useState<Run[]>([])
  const [memorias, setMemorias] = useState(0)
  const [detalhe, setDetalhe] = useState<string | null>(null)

  useCarrega(
    () => {
      api
        .agente(ws, agenteId)
        .then((d) => {
          setRotinas(d.rotinas)
          setRecentes(d.execucoes.slice(0, 5))
        })
        .catch(() => {})
      api
        .memorias(ws, agenteId)
        .then((ms) => setMemorias(ms.filter((m) => m.estado === 'active').length))
        .catch(() => {})
    },
    [ws, agenteId],
    {
      aviso: (a) =>
        (a.tipo === 'rotina' && a.rotina.agenteId === agenteId) ||
        (a.tipo === 'memoria' && a.memoria.agenteId === agenteId) ||
        (a.tipo === 'execucao' && a.execucao.agenteId === agenteId && a.execucao.estado === 'ready'),
    },
  )

  if (!agente || !painel) return null
  const perfil = (aba = '') => vai(`/w/${ws}/a/${agente.id}${aba ? `/${aba}` : ''}`)
  const liberados = painel.grupos.filter(
    (g) => effectiveAccess(agente, g.id, painel.workspace.ajustes.principalId) !== 'nenhum',
  ).length
  const maquina = painel.maquinas.find((m) => m.id === maquinaDoAgente(agente, painel.workspace))

  return (
    <aside className="painel-direito" aria-label={agente.nome}>
      <TopoDoPainel
        titulo={sub === 'raiz' ? t('chat.header.details') : t('chat.panel.computer')}
        fecha={fecha}
        {...(sub !== 'raiz' ? { volta: () => setSub('raiz') } : {})}
      />

      <div className={`painel-rolagem ${sub !== 'raiz' ? 'painel-sub' : ''}`}>
        {sub === 'raiz' && (
          <>
            <CartaoComPonteiro agente={agente} className="painel-quem">
              <Broto
                cor={agente.cor}
                estado={agente.estado}
                expressao={agente.expressao}
                agenteId={agente.id}
                tamanho={64}
                seguir
                interativo
              />
              <span className="painel-quem-textos">
                <strong>{agente.nome}</strong>
                <span>{agente.funcao || t('chat.panel.agent')}</span>
              </span>
              <button
                type="button"
                className="conversa-topo-botao"
                aria-label={t('chat.panel.edit')}
                title={t('chat.panel.edit')}
                onClick={() => perfil('aparencia')}
              >
                <Icone nome="lapis" tamanho={16} />
              </button>
            </CartaoComPonteiro>
            {agente.instrucoes && <p className="painel-sobre">{agente.instrucoes}</p>}
            {agente.atividade && agente.estado !== 'idle' && (
              <p className="painel-atividade">{agente.atividade}</p>
            )}

            <MiniaturaTela agente={agente} abre={() => setSub('computador')} />

            {detalhe && <DetalheExecucao id={detalhe} fecha={() => setDetalhe(null)} />}
            {recentes.length > 0 && (
              <section className="painel-secao">
                <header>
                  <h3>{t('chat.panel.recentWork')}</h3>
                  <button type="button" className="link-botao" onClick={() => perfil()}>
                    {t('chat.panel.seeAll')}
                  </button>
                </header>
                <ul className="painel-recentes">
                  {recentes.slice(0, 3).map((e) => (
                    <li key={e.id}>
                      <button
                        type="button"
                        className="painel-recente"
                        title={t('chat.panel.recentWhy')}
                        onClick={() => setDetalhe(e.id)}
                      >
                        {e.estado !== 'ready' && (
                          <Icone
                            nome={e.estado === 'failed' ? 'falhou' : 'relogio'}
                            tamanho={15}
                            className={`papel-texto-${e.estado === 'failed' ? 'erro' : e.estado === 'waiting' ? 'atencao' : 'neutro'}`}
                          />
                        )}
                        <span className="painel-recente-titulo">{e.titulo}</span>
                        <span className="painel-recente-quando">{quando(e.atualizadoEm)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="painel-secao">
              <header>
                <h3>{t('chat.panel.howWorks', { nome: agente.nome })}</h3>
              </header>
              <div className="painel-grupo">
                <Linha
                  icone="chip"
                  rotulo={t('chat.panel.brain')}
                  valor={nomeDoModelo(agente.provedor, agente.modelo)}
                  onClick={() => perfil('cerebro')}
                />
                <Linha
                  icone="escudo"
                  rotulo={t('chat.panel.access')}
                  valor={t('chat.panel.accessValue', { n: liberados, total: painel.grupos.length })}
                  onClick={() => perfil('acesso')}
                />
                <Linha
                  icone="computador"
                  rotulo={t('chat.panel.computer')}
                  valor={maquina ? maquina.nome : t('chat.panel.folderOnly')}
                  onClick={() => perfil('computador')}
                />
                <Linha
                  icone="memoria"
                  rotulo={t('chat.panel.memory')}
                  valor={memorias || t('chat.panel.memoryEmpty')}
                  onClick={() => perfil('memoria')}
                />
                <Linha
                  icone="relogio"
                  rotulo={t('chat.panel.routines')}
                  valor={rotinas.length || t('chat.panel.routinesNone')}
                  onClick={() => perfil('rotinas')}
                />
              </div>
            </section>
            <button type="button" className="botao botao-secundario painel-perfil" onClick={() => perfil()}>
              {t('chat.panel.openProfile')}
            </button>
          </>
        )}
        {sub === 'computador' && (
          <>
            <ComputadorDoAgente agente={agente} />
            <p className="painel-grupo-titulo">{t('chat.panel.files')}</p>
            <Computador agente={agente} />
          </>
        )}
      </div>
    </aside>
  )
}

export function PainelCanal({
  conversa,
  participantes,
  fecha,
}: {
  conversa: Conv
  participantes: Participant[]
  fecha: () => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [adiciona, setAdiciona] = useState(false)
  const [tirar, setTirar] = useState<string | null>(null)
  const [permissoes, setPermissoes] = useState(false)
  if (!painel) return null
  const agentes = participantes
    .filter((p) => p.tipo === 'agent')
    .map((p) => painel.agentes.find((a) => a.id === p.id))
    .filter((a) => a !== undefined)
  const pessoas = participantes
    .filter((p) => p.tipo === 'person')
    .map((p) => painel.membros.find((m) => m.id === p.id))
    .filter((m) => m !== undefined)
  const fora = painel.agentes.filter((a) => !agentes.some((x) => x.id === a.id))
  return (
    <aside className="painel-direito" aria-label={t('chat.panel.channelDetails')}>
      <TopoDoPainel titulo={t('chat.header.details')} fecha={fecha} />
      <div className="painel-rolagem">
        <div className="painel-identidade">
          <span className="canal-icone enorme">
            <Icone nome="hash" tamanho={30} />
          </span>
          <h2 className="painel-nome">#{conversa.nome}</h2>
          <p className="discreto centro">{conversa.descricao || t('chat.panel.noDescription')}</p>
        </div>
        <p className="painel-grupo-titulo">{t('chat.panel.agents', { n: agentes.length })}</p>
        <div className="painel-grupo">
          {agentes.map((a) => (
            <div key={a.id} className="painel-linha">
              <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={30} />
              <span className="linha-rotulo">{a.nome}</span>
              <span className={`linha-valor papel-texto-${ESTADO_INFO[a.estado].papel}`}>
                {ESTADO_INFO[a.estado].texto}
              </span>
              <button
                type="button"
                className={`botao-icone so-no-hover ${tirar === a.id ? 'perigo visivel' : ''}`}
                aria-label={
                  tirar === a.id
                    ? t('chat.panel.removeConfirmLabel', { nome: a.nome })
                    : t('chat.panel.removeLabel', { nome: a.nome })
                }
                title={tirar === a.id ? t('chat.panel.removeConfirmTitle') : t('chat.panel.removeTitle')}
                onClick={() => {
                  if (tirar !== a.id) {
                    setTirar(a.id)
                    setTimeout(() => setTirar((x) => (x === a.id ? null : x)), 3000)
                    return
                  }
                  api.participante(ws, conversa.id, { tipo: 'agent', id: a.id, remover: true })
                }}
              >
                <Icone nome="x" tamanho={14} />
              </button>
            </div>
          ))}
          {adiciona ? (
            fora.length ? (
              fora.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className="painel-linha"
                  onClick={() => {
                    api.participante(ws, conversa.id, { tipo: 'agent', id: a.id })
                    setAdiciona(false)
                  }}
                >
                  <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
                  <span className="linha-rotulo">{a.nome}</span>
                  <span className="espaco" />
                  <Icone nome="mais" tamanho={14} />
                </button>
              ))
            ) : (
              <p className="painel-linha discreto">{t('chat.panel.allIn')}</p>
            )
          ) : (
            <button type="button" className="painel-linha" onClick={() => setAdiciona(true)}>
              <Icone nome="mais" tamanho={16} />
              <span className="linha-rotulo">{t('chat.panel.addAgent')}</span>
            </button>
          )}
        </div>
        <p className="painel-grupo-titulo">{t('chat.panel.permissions')}</p>
        <div className="painel-grupo">
          <button type="button" className="painel-linha" onClick={() => setPermissoes(true)}>
            <Icone nome="escudo" tamanho={16} />
            <span className="linha-rotulo">{t('chat.panel.advancedPermissions')}</span>
            <span className="linha-valor">{resumoPermissoes(conversa)}</span>
            <Icone nome="direita" tamanho={14} />
          </button>
        </div>
        <p className="painel-grupo-titulo">{t('chat.panel.people', { n: pessoas.length })}</p>
        <div className="painel-grupo">
          {pessoas.map((p) => (
            <div key={p.id} className="painel-linha">
              <span className="avatar-pessoa pequeno">{iniciais(p.nome)}</span>
              <span className="linha-rotulo">{p.nome}</span>
              <span className="linha-valor">{NOME_CARGO[p.cargo]}</span>
            </div>
          ))}
        </div>
      </div>
      {permissoes && <PermissoesCanal conversa={conversa} fecha={() => setPermissoes(false)} />}
    </aside>
  )
}
