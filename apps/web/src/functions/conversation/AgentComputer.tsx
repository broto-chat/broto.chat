import type { Agent } from '@broto/types'
import { useRef, useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { LiveScreen } from '../../common/LiveScreen'
import { agentMachine, MachineState } from '../../common/machines'
import { approve } from '../../common/team'
import { useVisible } from '../../hooks/dom'
import { useScreenThumbnail } from '../../hooks/remoteScreen'
import { Broto } from '../../primitives/Broto'
import { Button } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { UsoDaTela } from './ScreenUsage'

export function AgentComputer({ agent }: { agent: Agent }) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const account = useAppState((e) => e.conta)
  const machineId = useAppState((e) => agentMachine(agent, e.painel?.workspace))
  const screen = useAppState((e) => (machineId ? e.telas[`${machineId}:${agent.id}`] : undefined))
  const [mode, setMode] = useState<'nada' | 'assistir' | 'assumir'>('assistir')
  const [notice, setNotice] = useState('')
  const [large, setLarge] = useState(false)
  if (!panel) return null
  const ws = panel.workspace.id
  const m = panel.maquinas.find((x) => x.id === machineId)
  const otherPerson = screen?.assumidaPor && screen.assumidaPor !== account?.pessoa?.id
  const eu = account?.pessoa?.id ?? ''
  const canAssume = panel.permissoes.includes('maquinas.gerenciar') || approve(panel, eu, agent)
  const defaultValue = panel.maquinas.find((x) => x.id === panel.workspace.ajustes.maquinaPadraoId)
  const nameOf = (id: string) => panel.membros.find((p) => p.id === id)?.nome ?? t('chat.computer.someone')

  return (
    <div className="computador-agente">
      <label className="campo-painel">
        <span>{t('chat.computer.machine')}</span>
        <Choice
          label={t('chat.computer.machine')}
          full
          disabled={panel.cargo === 'member'}
          value={agent.maquinaId ?? ''}
          options={[
            {
              valor: '',
              rotulo: defaultValue
                ? t('chat.computer.teamDefaultNamed', { nome: defaultValue.nome })
                : t('chat.computer.teamDefault'),
              sub: defaultValue ? t('chat.computer.changeIn') : t('chat.computer.noneYet'),
            },
            ...panel.maquinas.map((x) => ({
              valor: x.id,
              rotulo: x.nome,
              sub: x.estado === 'connected' ? t('chat.computer.on') : t('chat.computer.off'),
              marca: <span className={`ponto-estado ${x.estado === 'connected' ? 'ligado' : ''}`} />,
            })),
          ]}
          onChange={(v) => api.mudaAgente(ws, agent.id, { maquinaId: v || null })}
        />
      </label>
      {panel.maquinas.length === 0 && <p className="discreto pequeno">{t('chat.computer.noMachines')}</p>}

      {m && (
        <>
          <div className="linha computador-topo">
            <MachineState m={m} />
            <span className="espaco" />
            {screen && screen.assistindo > 0 && (
              <span className="discreto pequeno">
                {t('chat.computer.watching', { n: screen.assistindo })}
              </span>
            )}
          </div>
          {m.estado === 'connected' && m.sistema?.tela ? (
            <>
              <UsoDaTela machineId={m.id} agentId={agent.id} />
              {mode !== 'nada' && !(otherPerson && mode === 'assumir') ? (
                <LiveScreen
                  key={mode}
                  machineId={m.id}
                  agentId={agent.id}
                  assume={mode === 'assumir'}
                  onDrop={(t) => setNotice(t)}
                />
              ) : (
                <button type="button" className="tela-parada" onClick={() => setMode('assistir')}>
                  <Icon name="play" size={18} /> {t('chat.computer.watchScreen', { nome: agent.nome })}
                </button>
              )}
              {otherPerson && screen?.assumidaPor && (
                <p className="papel-texto-atencao pequeno">
                  {t('chat.computer.someoneUsing', { nome: nameOf(screen.assumidaPor) })}
                </p>
              )}
              <div className="linha computador-acoes">
                {mode === 'assumir' ? (
                  <Button pequeno tipo="principal" icone="desfazer" onClick={() => setMode('assistir')}>
                    {t('chat.computer.handBackTo', { nome: agent.nome })}
                  </Button>
                ) : (
                  <Button
                    pequeno
                    tipo="secundario"
                    icone="lapis"
                    disabled={Boolean(otherPerson) || !canAssume}
                    title={canAssume ? undefined : t('chat.computer.onlyCaretakers', { nome: agent.nome })}
                    onClick={() => {
                      setNotice('')
                      setMode('assumir')
                    }}
                  >
                    {t('chat.computer.takeOver')}
                  </Button>
                )}
                {mode !== 'nada' && (
                  <>
                    <Button pequeno tipo="fantasma" icone="externo" onClick={() => setLarge(true)}>
                      {t('chat.computer.enlarge')}
                    </Button>
                    <Button pequeno tipo="fantasma" onClick={() => setMode('nada')}>
                      {t('chat.computer.close')}
                    </Button>
                  </>
                )}
              </div>
              {large && mode !== 'nada' && (
                // biome-ignore lint/a11y/noStaticElementInteractions: clicking outside closes; Esc too
                <div
                  className="fundo-modal"
                  onMouseDown={(e) => e.target === e.currentTarget && setLarge(false)}
                >
                  <div className="tela-grande">
                    <div className="linha tela-grande-topo">
                      <Broto
                        color={agent.cor}
                        agentId={agent.id}
                        state={agent.estado}
                        expression={agent.expressao}
                        size={24}
                      />
                      <strong>{t('chat.computer.screenOf', { nome: agent.nome })}</strong>
                      <span className="discreto pequeno">
                        {mode === 'assumir'
                          ? t('chat.computer.youControl')
                          : t('chat.computer.watchingShort')}
                      </span>
                      <span className="espaco" />
                      {mode === 'assumir' ? (
                        <Button pequeno tipo="principal" icone="desfazer" onClick={() => setMode('assistir')}>
                          {t('chat.computer.handBack')}
                        </Button>
                      ) : (
                        <Button
                          pequeno
                          icone="lapis"
                          disabled={Boolean(otherPerson) || !canAssume}
                          onClick={() => setMode('assumir')}
                        >
                          {t('chat.computer.takeOver')}
                        </Button>
                      )}
                      <button
                        type="button"
                        className="topo-botao"
                        aria-label={t('chat.computer.close')}
                        onClick={() => setLarge(false)}
                      >
                        <Icon name="x" size={16} />
                      </button>
                    </div>
                    <LiveScreen
                      key={`g${mode}`}
                      machineId={m.id}
                      agentId={agent.id}
                      assume={mode === 'assumir'}
                    />
                  </div>
                </div>
              )}
              <p className="discreto pequeno">
                {mode === 'assumir'
                  ? t('chat.computer.controlNote', { nome: agent.nome })
                  : t('chat.computer.watchNote')}
              </p>
              {notice && <p className="erro-texto pequeno">{notice}</p>}
            </>
          ) : m.estado === 'connected' ? (
            <p className="discreto pequeno">{t('chat.computer.noScreen')}</p>
          ) : (
            <p className="discreto pequeno">{t('chat.computer.machineOff')}</p>
          )}
        </>
      )}
    </div>
  )
}

async function hasContent(image: HTMLImageElement) {
  const c = document.createElement('canvas')
  c.width = 16
  c.height = 10
  const g = c.getContext('2d')
  if (!g) return true
  g.drawImage(image, 0, 0, 16, 10)
  const px = g.getImageData(0, 0, 16, 10).data
  let min = 255
  let max = 0
  for (let i = 0; i < px.length; i += 4) {
    const l = ((px[i] ?? 0) + (px[i + 1] ?? 0) + (px[i + 2] ?? 0)) / 3
    if (l < min) min = l
    if (l > max) max = l
  }
  return max - min > 6
}

export function ScreenThumbnail({ agent, onOpen }: { agent: Agent; onOpen: () => void }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const m = useAppState((e) =>
    e.painel?.maquinas.find((x) => x.id === agentMachine(agent, e.painel?.workspace)),
  )
  const inbox = useRef<HTMLButtonElement>(null)
  const visible = useVisible(inbox)
  const working = agent.estado === 'working' || agent.estado === 'thinking' || agent.estado === 'waiting'
  const enabled = Boolean(m && m.estado === 'connected' && m.sistema?.tela)
  const machineId = m?.id

  const photo = useScreenThumbnail({
    url: enabled && machineId && visible ? api.urlMiniaturaTela(ws, machineId, agent.id) : null,
    aCada: working ? 2500 : 15_000,
    temConteudo: hasContent,
  })

  if (!enabled) return null
  return (
    <button
      ref={inbox}
      type="button"
      className="miniatura-tela"
      onClick={onOpen}
      aria-label={t('chat.computer.openScreen', { nome: agent.nome })}
    >
      <span className="miniatura-repouso" aria-hidden="true">
        <span className="repouso-barra" />
        <span className="repouso-doca">
          <span />
          <span />
          <span />
        </span>
      </span>
      {photo && <img src={photo} alt="" className="miniatura-foto" />}
      <span className="miniatura-rotulo">
        {working && <span className="ponto-vivo" />} {t('chat.computer.screenOf', { nome: agent.nome })}
      </span>
    </button>
  )
}
