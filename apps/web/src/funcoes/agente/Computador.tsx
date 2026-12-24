import type { Agent as Ag } from '@broto/types'
import { useState } from 'react'
import { type Arquivo, api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { maquinaDoAgente } from '../../comum/maquinas'
import { TelaAoVivo } from '../../comum/TelaAoVivo'
import { aprovo } from '../../comum/time'
import { useCarrega } from '../../ganchos/carga'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { Modal } from '../../primitivas/Modal'
import { Esqueleto } from './Visao'

export function Computador({ agente }: { agente: Ag }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [aberta, setAberta] = useState(false)
  const [assumir, setAssumir] = useState(false)
  const [aviso, setAviso] = useState('')
  if (!painel) return null
  const ws = painel.workspace.id
  const maquina = painel.maquinas.find((m) => m.id === maquinaDoAgente(agente, painel.workspace))
  const padrao = painel.maquinas.find((m) => m.id === painel.workspace.ajustes.maquinaPadraoId)
  const ligada = maquina?.estado === 'connected'
  const temTela = ligada && Boolean(maquina?.sistema?.tela)
  const trabalhando = agente.estado === 'working' || agente.estado === 'thinking'
  const possoAssumir = painel.permissoes.includes('maquinas.gerenciar') || aprovo(painel, eu, agente)
  const situacao = !maquina
    ? t('agent.computer.none', { name: agente.nome })
    : !ligada
      ? t('agent.computer.off')
      : !temTela
        ? t('agent.computer.noScreen')
        : trabalhando
          ? t('agent.computer.using', { name: agente.nome })
          : t('agent.computer.on')
  return (
    <div className="pf-grade">
      <div className="pf-principal">
        <section className="pf-secao">
          <div className="pf-titulo">
            <h2>{t('agent.computer.screen')}</h2>
            <span className="tm-folga" />
            <button
              type="button"
              className="tm-btn claro"
              disabled={!temTela}
              onClick={() => setAberta(true)}
            >
              {t('agent.computer.open')}
            </button>
          </div>
          <div className="pf-tela">
            {temTela && maquina && !aberta ? (
              <TelaAoVivo
                maquinaId={maquina.id}
                agenteId={agente.id}
                assumir={false}
                aoCair={(m) => setAviso(m)}
              />
            ) : (
              <Esqueleto />
            )}
            {temTela && trabalhando && <span className="pf-vivo">{t('agent.overview.live')}</span>}
          </div>
          {aviso && <p className="erro-texto pequeno">{aviso}</p>}
        </section>
        <div className="pf-maquina">
          <span className="pf-item-textos">
            <span>{t('agent.computer.machine')}</span>
            <small>{situacao}</small>
          </span>
          <Escolha
            rotulo={t('agent.computer.machine')}
            desativado={painel.cargo === 'member'}
            valor={agente.maquinaId ?? ''}
            opcoes={[
              {
                valor: '',
                rotulo: padrao
                  ? t('agent.computer.teamDefaultNamed', { name: padrao.nome })
                  : t('agent.computer.teamDefault'),
              },
              ...painel.maquinas.map((m) => ({
                valor: m.id,
                rotulo: m.nome,
                sub: m.estado === 'connected' ? t('agent.computer.on') : t('agent.computer.off'),
              })),
            ]}
            muda={(v) => api.mudaAgente(ws, agente.id, { maquinaId: v || null })}
          />
        </div>
      </div>
      <Pasta agente={agente} />
      {aberta && maquina && (
        <Modal
          titulo={t('agent.computer.screenOf', { name: agente.nome })}
          largura="largo"
          fecha={() => {
            setAberta(false)
            setAssumir(false)
          }}
        >
          <div className="pf-tela-grande">
            <TelaAoVivo key={String(assumir)} maquinaId={maquina.id} agenteId={agente.id} assumir={assumir} />
          </div>
          <div className="pf-botoes">
            <button
              type="button"
              className="tm-btn"
              disabled={!possoAssumir}
              onClick={() => setAssumir((v) => !v)}
            >
              {assumir ? t('agent.computer.handBack') : t('agent.overview.takeOver')}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function Pasta({ agente }: { agente: Ag }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const [pasta, setPasta] = useState('.')
  const [itens, setItens] = useState<Arquivo[] | null>(null)
  useCarrega(() => {
    setItens(null)
    api
      .arquivos(ws, agente.id, pasta)
      .then(setItens)
      .catch(() => setItens([]))
  }, [ws, agente.id, pasta])
  const caminho = (n: string) => (pasta === '.' ? n : `${pasta}/${n}`)
  return (
    <div className="pf-lado estreito">
      <section className="pf-secao">
        <div className="pf-titulo">
          <h2>
            {t('agent.computer.folder', { name: agente.nome })}
            {pasta !== '.' && <span className="pf-fraco"> / {pasta}</span>}
          </h2>
          <span className="tm-folga" />
          {pasta === '.' ? (
            <span className="pf-fraco">{t('agent.computer.onlyIt')}</span>
          ) : (
            <button
              type="button"
              className="tm-btn mini"
              onClick={() => setPasta(pasta.split('/').slice(0, -1).join('/') || '.')}
            >
              <Icone nome="esquerda" tamanho={14} />
              {t('common.computer.back')}
            </button>
          )}
        </div>
        {itens === null ? (
          <p className="pf-fraco">{t('common.computer.opening')}</p>
        ) : itens.length === 0 ? (
          <p className="pf-fraco">{t('common.computer.emptyText', { name: agente.nome })}</p>
        ) : (
          <div className="pf-lista">
            {itens.map((f) =>
              f.pasta ? (
                <button
                  key={f.nome}
                  type="button"
                  className="pf-arquivo"
                  onClick={() => setPasta(caminho(f.nome))}
                >
                  <Icone nome="pasta" tamanho={15} />
                  <code className="tm-corta">{f.nome}</code>
                </button>
              ) : (
                <a
                  key={f.nome}
                  className="pf-arquivo"
                  href={api.urlArquivo(ws, agente.id, caminho(f.nome))}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Icone nome="arquivo" tamanho={15} />
                  <code className="tm-corta">{f.nome}</code>
                  <small>{f.tamanho < 1024 ? `${f.tamanho} B` : `${Math.round(f.tamanho / 1024)} KB`}</small>
                </a>
              ),
            )}
          </div>
        )}
      </section>
    </div>
  )
}
