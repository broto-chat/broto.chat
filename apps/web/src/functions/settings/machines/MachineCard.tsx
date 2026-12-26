import type { Agent, BrotoEvent, HealthResponse, Machine, RegisteredOrder } from '@broto/types'
import { useState } from 'react'
import { api } from '../../../client/api'
import { useAppState } from '../../../client/store'
import { AgentScreen } from '../../../common/AgentScreen'
import { useT } from '../../../common/i18n'
import { MachineState, TYPE_NAME } from '../../../common/machines'
import { useLoad } from '../../../hooks/load'
import { Broto } from '../../../primitives/Broto'
import { Button } from '../../../primitives/base'
import { Icon } from '../../../primitives/Icon'
import { MachineDetail } from './MachineDetail'
import { MachineMeters } from './MachineMeters'
import { agentOnScreen, lastOrderOf } from './machineUse'

const ICON: Record<Machine['tipo'], string> = {
  server: 'servidor',
  docker: 'pilha',
  connected: 'computador',
  cloud: 'ia',
}
const FACES = 5

export type MachineRecord = { eventos: BrotoEvent[]; ordens: RegisteredOrder[] }

export function MachineCard({
  maquina: m,
  agentes: use,
  pode,
  assume,
  novoComando,
}: {
  maquina: Machine
  agentes: Agent[]
  pode: boolean
  assume: (agent: Agent) => boolean
  novoComando: () => void
}) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [open, setOpen] = useState(false)
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [record, setRecord] = useState<MachineRecord | null>(null)
  const [screen, setScreen] = useState<{ agent: Agent; takeOver: boolean } | null>(null)
  const on = m.estado === 'connected'
  const busy = agentOnScreen(m, use)
  const readsRecord = open || Boolean(busy)
  useLoad(
    (alive) => {
      if (on)
        api
          .saudeMaquina(ws, m.id)
          .then((x) => alive() && setHealth(x))
          .catch(() => {})
      if (readsRecord)
        api
          .registroMaquina(ws, m.id)
          .then((x) => alive() && setRecord(x))
          .catch(() => {})
    },
    [ws, m.id, on, readsRecord],
    { aCada: open ? 5000 : 15_000 },
  )
  const last = busy && lastOrderOf(record?.ordens, busy.id)
  return (
    <article className="maquina-cartao">
      {screen && (
        <AgentScreen agent={screen.agent} assumido={screen.takeOver} close={() => setScreen(null)} />
      )}
      <div className="maquina-topo">
        <span className="maquina-icone">
          <Icon nome={ICON[m.tipo]} tamanho={18} />
        </span>
        <div className="item-textos">
          <h4>
            {m.nome} <MachineState m={m} />
          </h4>
          <span className="item-sub">
            {TYPE_NAME[m.tipo]}
            {m.nuvem && (
              <>
                {' '}
                · {m.nuvem.provedor === 'digitalocean' ? 'DigitalOcean' : 'Hetzner'} · {m.nuvem.regiao}
                {m.nuvem.ip ? ` · ${m.nuvem.ip}` : ''}
              </>
            )}
            {m.sistema && (
              <>
                {' '}
                · {m.sistema.host} · {m.sistema.cpus} CPUs · {Math.round(m.sistema.memoriaMb / 1024)} GB
                {m.sistema.tela ? t('settings.machines.screen') : t('settings.machines.noScreen')}
                {m.sistema.navegador ? t('settings.machines.browser') : ''}
              </>
            )}
          </span>
        </div>
        {use.length > 0 && (
          <span className="maquina-agentes">
            <span className="maquina-rostos">
              {use.slice(0, FACES).map((a) => (
                <span key={a.id} title={a.nome}>
                  <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={22} />
                </span>
              ))}
            </span>
            {plural('settings.machines.agentsHere', use.length)}
          </span>
        )}
        {pode && m.tipo === 'connected' && !on && (
          <Button pequeno tipo="fantasma" onClick={novoComando}>
            {t('settings.machines.newCommand')}
          </Button>
        )}
        <button
          type="button"
          className="botao-icone"
          aria-label={t('settings.machines.detailsOf', { nome: m.nome })}
          aria-expanded={open}
          title={t('settings.machines.detailsHint')}
          onClick={() => setOpen(!open)}
        >
          <Icon nome={open ? 'cima' : 'baixo'} tamanho={15} />
        </button>
      </div>
      {on && health && <MachineMeters saude={health} />}
      {busy && (
        <div className="maquina-em-uso">
          <Broto
            cor={busy.cor}
            agenteId={busy.id}
            estado={busy.estado}
            expressao={busy.expressao}
            tamanho={28}
          />
          <span className="item-textos">
            <strong>{t('settings.machines.busy', { nome: busy.nome })}</strong>
            {last && <span className="item-sub">{last.resumo}</span>}
          </span>
          <Button pequeno onClick={() => setScreen({ agent: busy, takeOver: false })}>
            {t('settings.machines.watch')}
          </Button>
          {assume(busy) && (
            <Button pequeno onClick={() => setScreen({ agent: busy, takeOver: true })}>
              {t('settings.machines.takeOver')}
            </Button>
          )}
        </div>
      )}
      {open && <MachineDetail maquina={m} pode={pode} saude={on ? health : null} registro={record} />}
    </article>
  )
}
