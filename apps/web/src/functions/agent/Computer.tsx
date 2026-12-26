import type { Agent as Ag } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { AgentScreen } from '../../common/AgentScreen'
import { useT } from '../../common/i18n'
import { LiveScreen } from '../../common/LiveScreen'
import { agentMachine } from '../../common/machines'
import { useFetched } from '../../hooks/fetched'
import { Broto } from '../../primitives/Broto'
import { Choice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { Failure } from '../../primitives/States'
import { computerView } from './computerView'
import { ViewSkeleton } from './View'

export function Computer({ agente, readOnly }: { agente: Ag; readOnly: boolean }) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const [openItem, setOpenItem] = useState(false)
  const [notice, setNotice] = useState('')
  if (!panel) return null
  const ws = panel.workspace.id
  const machine = panel.maquinas.find((m) => m.id === agentMachine(agente, panel.workspace))
  const defaultValue = panel.maquinas.find((m) => m.id === panel.workspace.ajustes.maquinaPadraoId)
  const view = computerView(machine)
  const hasScreen = view === 'screen'
  const working = agente.estado === 'working' || agente.estado === 'thinking'
  const situation =
    view === 'none'
      ? t('agent.computer.none', { name: agente.nome })
      : view === 'off'
        ? t('agent.computer.off')
        : view === 'noScreen'
          ? t('agent.computer.noScreen')
          : working
            ? t('agent.computer.using', { name: agente.nome })
            : t('agent.computer.on')
  return (
    <div className="pf-grade">
      <div className="pf-principal">
        <section className="pf-secao">
          <div className="pf-titulo">
            <h2>{t('agent.computer.screen')}</h2>
            <span className="tm-folga" />
            {view !== 'none' && (
              <button
                type="button"
                className="tm-btn claro"
                disabled={!hasScreen}
                onClick={() => setOpenItem(true)}
              >
                {t('agent.computer.open')}
              </button>
            )}
          </div>
          {view === 'none' ? (
            <div className="pf-sem-computador">
              <Broto cor={agente.cor} agenteId={agente.id} expressao={agente.expressao} tamanho={96} />
              <p>{t('agent.computer.noneYet', { name: agente.nome })}</p>
              {panel.permissoes.includes('maquinas.gerenciar') && (
                <button
                  type="button"
                  className="botao botao-principal botao-p"
                  onClick={() => go(`/w/${ws}/settings/machines`)}
                >
                  {t('settings.machines.addOne')}
                </button>
              )}
            </div>
          ) : (
            <div className="pf-tela">
              {machine && hasScreen && !openItem && (
                <LiveScreen
                  maquinaId={machine.id}
                  agenteId={agente.id}
                  assumir={false}
                  aoCair={(m) => setNotice(m)}
                />
              )}
              {hasScreen && openItem && <ViewSkeleton />}
              {!hasScreen && <p className="pf-sem-tela">{situation}</p>}
              {hasScreen && working && <span className="pf-vivo">{t('agent.overview.live')}</span>}
            </div>
          )}
          {notice && <p className="erro-texto pequeno">{notice}</p>}
        </section>
        <div className="pf-maquina">
          <span className="pf-item-textos">
            <span>{t('agent.computer.machine')}</span>
            <small>{situation}</small>
          </span>
          <Choice
            rotulo={t('agent.computer.machine')}
            desativado={readOnly || panel.cargo === 'member'}
            valor={agente.maquinaId ?? ''}
            opcoes={[
              {
                valor: '',
                rotulo: defaultValue
                  ? t('agent.computer.teamDefaultNamed', { name: defaultValue.nome })
                  : t('agent.computer.teamDefault'),
              },
              ...panel.maquinas.map((m) => ({
                valor: m.id,
                rotulo: m.nome,
                sub: m.estado === 'connected' ? t('agent.computer.on') : t('agent.computer.off'),
              })),
            ]}
            muda={(v) => api.mudaAgente(ws, agente.id, { maquinaId: v || null })}
          />
        </div>
      </div>
      <Folder agente={agente} />
      {openItem && <AgentScreen agent={agente} close={() => setOpenItem(false)} />}
    </div>
  )
}

function Folder({ agente }: { agente: Ag }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [folder, setFolder] = useState('.')
  const files = useFetched(() => api.arquivos(ws, agente.id, folder), [ws, agente.id, folder])
  const items = files.data
  const path = (n: string) => (folder === '.' ? n : `${folder}/${n}`)
  return (
    <div className="pf-lado estreito">
      <section className="pf-secao">
        <div className="pf-titulo">
          <h2>
            {t('agent.computer.folder', { name: agente.nome })}
            {folder !== '.' && <span className="pf-fraco"> / {folder}</span>}
          </h2>
          <span className="tm-folga" />
          {folder === '.' ? (
            <span className="pf-fraco">{t('agent.computer.onlyIt')}</span>
          ) : (
            <button
              type="button"
              className="tm-btn mini"
              onClick={() => setFolder(folder.split('/').slice(0, -1).join('/') || '.')}
            >
              <Icon nome="esquerda" tamanho={14} />
              {t('common.computer.back')}
            </button>
          )}
        </div>
        {!items ? (
          files.failed ? (
            <Failure nivel="h3" aoTentar={files.retry} />
          ) : (
            <p className="pf-fraco">{t('common.computer.opening')}</p>
          )
        ) : items.length === 0 ? (
          <p className="pf-fraco">{t('common.computer.emptyText', { name: agente.nome })}</p>
        ) : (
          <div className="pf-lista">
            {items.map((f) =>
              f.pasta ? (
                <button
                  key={f.nome}
                  type="button"
                  className="pf-arquivo"
                  onClick={() => setFolder(path(f.nome))}
                >
                  <Icon nome="pasta" tamanho={15} />
                  <code className="tm-corta">{f.nome}</code>
                </button>
              ) : (
                <a
                  key={f.nome}
                  className="pf-arquivo"
                  href={api.urlArquivo(ws, agente.id, path(f.nome))}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Icon nome="arquivo" tamanho={15} />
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
