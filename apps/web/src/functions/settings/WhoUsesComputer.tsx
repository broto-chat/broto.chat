import type { ComputerState } from '@broto/types'
import { useRef, useState } from 'react'
import { api, type Panel } from '../../client/api'
import { go } from '../../client/route'
import { useCan, useEstado } from '../../client/store'
import { useT } from '../../common/i18n'
import { useFocus } from '../../hooks/dom'
import { Broto } from '../../primitives/Broto'
import { Button, Interruptor } from '../../primitives/base'
import { Line } from '../../primitives/Line'
import { noticesNotify } from '../../primitives/Notices'
import type { Bridge } from './Computer'
import { failureReason, linePhase, reconnect } from './computerReconnect'
import { OtherWorkspace, RefusedControls } from './RefusedMachine'

type Props = { e: ComputerState; pc: Bridge; reload: () => Promise<void> }

export function WhoUsesComputer(props: Props) {
  const panel = useEstado((s) => s.painel)
  return panel && <WorkspaceUse key={panel.workspace.id} panel={panel} {...props} />
}

function WorkspaceUse({ e, pc, reload, panel }: Props & { panel: Panel }) {
  const { t } = useT()
  const canMachines = useCan('maquinas.gerenciar')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reconnecting, setReconnecting] = useState(false)
  const [failure, setFailure] = useState('')
  const [cameBackNew, setCameBackNew] = useState(false)
  const createdId = useRef<string | null>(null)
  const controls = useRef<HTMLSpanElement>(null)
  const focusNext = useRef(false)
  const ws = panel.workspace
  const fromHere = e.maquinas.find((m) => m.workspaceId === ws.id)
  const other = e.maquinas.filter((m) => m.workspaceId !== ws.id)
  const phase = linePhase(fromHere, reconnecting, failure !== '')
  const needsReconnect = phase !== 'normal'
  useFocus(() => {
    if (!focusNext.current || reconnecting) return null
    focusNext.current = false
    const now = document.activeElement
    if (now && now !== document.body && !controls.current?.contains(now)) return null
    return controls.current?.querySelector<HTMLElement>('button:not(:disabled)')
  }, [phase, Boolean(fromHere)])
  const agentName = (id: string) =>
    panel.agentes.find((a) => a.id === id)?.nome ?? t('settings.computer.anAgent')
  const createMachine = async () => {
    const r = await api.criaMaquina(ws.id, { nome: e.nome, tipo: 'connected' })
    if (!r.token) throw new Error(t('settings.computer.noToken'))
    return { machineId: r.maquina.id, token: r.token }
  }
  const connect = (machineId: string, token: string) =>
    pc.ligaMaquina({
      workspaceId: ws.id,
      workspaceNome: ws.nome,
      maquinaId: machineId,
      token,
      ligada: true,
    })
  const release = async () => {
    setError('')
    setBusy(true)
    try {
      const fresh = await createMachine()
      const x = await connect(fresh.machineId, fresh.token)
      if (!x.ok) throw new Error(x.erro)
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const tryReconnect = async (machineId: string) => {
    focusNext.current = true
    setReconnecting(true)
    try {
      await reconnect(createdId.current ?? machineId, {
        newToken: async (id) => (await api.novoTokenMaquina(ws.id, id)).token,
        exists: async (id) => (await api.maquinas(ws.id)).some((m) => m.id === id),
        create: createMachine,
        created: (id) => {
          createdId.current = id
        },
        connect: async (id, token) => (await connect(id, token)).ok,
      })
      await reload()
      setFailure('')
      setCameBackNew(createdId.current !== null)
      createdId.current = null
      noticesNotify(t('settings.computer.who.reconnected'))
    } catch (x) {
      await reload()
      setFailure(failureReason(x) ?? t('settings.computer.who.tryInternet'))
    } finally {
      setReconnecting(false)
    }
  }
  const forget = async () => {
    focusNext.current = true
    createdId.current = null
    await pc.esqueceMaquina(ws.id)
    await reload()
    setFailure('')
  }
  const text = () => {
    if (!fromHere) return t('settings.computer.who.no')
    if (phase === 'failed') return t('settings.computer.who.failed', { motivo: failure })
    if (needsReconnect) return t('settings.computer.who.refused')
    return t('settings.computer.who.yes', {
      conectando: fromHere.ligada && !fromHere.conectada ? t('settings.computer.who.connecting') : '',
    })
  }
  return (
    <section className="grupo-ajustes">
      <h3>{t('settings.computer.who.title')}</h3>
      <output className="so-leitor">{reconnecting ? t('settings.computer.who.reconnecting') : ''}</output>
      <div className="lista-ajustes">
        <Line titulo={ws.nome} texto={<span aria-live="polite">{text()}</span>}>
          <span className="linha" ref={controls}>
            {!fromHere && (
              <Button pequeno tipo="principal" disabled={!canMachines || busy} onClick={release}>
                {busy ? t('settings.computer.who.releasing') : t('settings.computer.who.release')}
              </Button>
            )}
            {fromHere && !needsReconnect && (
              <Interruptor
                rotulo={t('settings.computer.who.agentsOf', { nome: ws.nome })}
                ligado={fromHere.ligada}
                muda={(v) => pc.ligaMaquina({ ...fromHere, ligada: v })}
              />
            )}
            {fromHere && needsReconnect && (
              <RefusedControls
                phase={phase}
                allowed={canMachines}
                onReconnect={() => tryReconnect(fromHere.maquinaId)}
                onForget={forget}
              />
            )}
          </span>
        </Line>
        {other.map((m) => (
          <OtherWorkspace
            key={m.workspaceId}
            machine={m}
            onToggle={(v) => pc.ligaMaquina({ ...m, ligada: v })}
            onForget={() => pc.esqueceMaquina(m.workspaceId)}
          />
        ))}
      </div>
      {!fromHere && !canMachines && <p className="discreto pequeno">{t('settings.computer.who.needPerm')}</p>}
      {needsReconnect && !canMachines && (
        <p className="discreto pequeno">{t('settings.computer.who.reconnectPerm')}</p>
      )}
      {cameBackNew && fromHere && !needsReconnect && (
        <div className="linha">
          <p className="discreto pequeno" role="status">
            {t('settings.computer.who.cameBackNew')}
          </p>
          <Button pequeno tipo="fantasma" onClick={() => go(`/w/${ws.id}/ajustes/maquinas`)}>
            {t('settings.computer.who.openMachines')}
          </Button>
        </div>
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
