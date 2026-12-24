import type { Machine, Order, ScreenState } from '@broto/types'
import { agent, createDemoMachine, register } from '../criadores'
import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import { agents, assumed, DAY, eu, events, MIN, machines, notify, now, RequestError, vault } from '../state'

const demoScreenState = (machineId: string, agentId: string): ScreenState => ({
  maquinaId: machineId,
  agenteId: agentId,
  assumidaPor: assumed.get(`${machineId}:${agentId}`) ?? null,
  assistindo: 0,
})

const machineCommand = (token: string) =>
  `curl -fsSL http://localhost:3000/api/machine/install.sh | sh -s -- --token ${token}`

const DEMO_CLOUDS = [
  {
    id: 'digitalocean' as const,
    nome: 'DigitalOcean',
    chave: 'DIGITALOCEAN_TOKEN',
    regioes: [
      { id: 'nyc3', nome: 'New York' },
      { id: 'sfo3', nome: 'San Francisco' },
      { id: 'fra1', nome: 'Frankfurt' },
    ],
    tamanhos: [
      { id: 's-2vcpu-4gb', nome: '2 CPUs · 4 GB' },
      { id: 's-4vcpu-8gb', nome: '4 CPUs · 8 GB' },
    ],
  },
  {
    id: 'hetzner' as const,
    nome: 'Hetzner',
    chave: 'HCLOUD_TOKEN',
    regioes: [
      { id: 'ash', nome: 'Ashburn (USA)' },
      { id: 'nbg1', nome: 'Nuremberg' },
    ],
    tamanhos: [
      { id: 'cpx21', nome: '3 CPUs · 4 GB' },
      { id: 'cpx31', nome: '4 CPUs · 8 GB' },
    ],
  },
]

export function machinesRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4, r5, r6] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'nuvens':
      return [
        200,
        {
          publico: true,
          provedores: DEMO_CLOUDS.map((n) => ({ ...n, temChave: vault.some((c) => c.nome === n.chave) })),
        },
      ]

    case 'maquinas': {
      if (!r3) {
        if (m === 'POST' && b.tipo === 'nuvem') {
          const n = DEMO_CLOUDS.find((x) => x.id === b.provedor)
          if (!n) throw new RequestError(400, 'Choose the cloud provider.')
          if (!vault.some((c) => c.nome === n.chave))
            throw new RequestError(400, `Store the API key as ${n.chave} in the vault first.`)
          const mq = createDemoMachine(String(b.nome ?? '').trim() || `VPS on ${n.nome}`, 'cloud', false)
          mq.nuvem = {
            provedor: n.id,
            idExterno: String(Math.floor(Math.random() * 9e8)),
            regiao: String(b.regiao ?? n.regioes[0]?.id),
            tamanho: String(b.tamanho ?? n.tamanhos[0]?.id),
            ip: null,
          }
          notify({ tipo: 'maquina', maquina: mq })
          setTimeout(() => {
            if (!machines.includes(mq) || !mq.nuvem) return
            mq.nuvem = { ...mq.nuvem, ip: `203.0.113.${10 + machines.length}` }
            notify({ tipo: 'maquina', maquina: mq })
          }, 2500)
          setTimeout(() => {
            if (!machines.includes(mq)) return
            Object.assign(mq, {
              estado: 'ligada',
              ultimoSinal: now(),
              sistema: {
                so: 'Linux',
                host: `broto-vps`,
                cpus: 2,
                memoriaMb: 4096,
                tela: true,
                navegador: true,
                versao: '0.1.0',
              },
            })
            notify({ tipo: 'maquina', maquina: mq })
          }, 6000)
          return [201, { maquina: mq }]
        }
        if (m === 'POST') {
          const type = String(b.tipo ?? 'conectada') as Machine['tipo']
          const mq = createDemoMachine(String(b.nome ?? '').trim() || 'New machine', type, type === 'server')
          notify({ tipo: 'maquina', maquina: mq })
          const token = `bm_${Math.random().toString(36).slice(2, 14)}`
          return [
            201,
            type === 'connected' ? { maquina: mq, token, comando: machineCommand(token) } : { maquina: mq },
          ]
        }
        return [200, machines]
      }
      const mq = ensure(machines.find((x) => x.id === r3))
      if (r4 === 'token' && m === 'POST') {
        const token = `bm_${Math.random().toString(36).slice(2, 14)}`
        return [200, { token, comando: machineCommand(token) }]
      }
      if (r4 === 'tela' && r5 && r6 === 'uso') {
        ensure(agent(r5))
        const other = agents.find((a) => a.id !== r5)
        const t = now()
        const current = {
          conversaId: null,
          conversaTitulo: 'Review PR 149',
          agenteId: r5,
          em: t - 4_000,
          acoes: 6,
        }
        const recent = { conversaId: null, agenteId: other?.id ?? r5, em: t - 70_000, acoes: 3 }
        return [
          200,
          { agora: t, janelaMs: 120_000, atual: current, ultimo: current, recentes: [current, recent] },
        ]
      }
      if (r4 === 'tela' && r5) {
        ensure(agent(r5))
        return [200, demoScreenState(mq.id, r5)]
      }
      if (r4 === 'saude') {
        if (mq.estado !== 'connected') throw new RequestError(409, 'The machine is off.')
        const total = mq.sistema?.memoriaMb ?? 8192
        const active = agents.filter((a) => a.maquinaId === mq.id && a.estado !== 'idle').length
        return [
          200,
          {
            carga: Math.round((0.18 + active * 0.22 + Math.random() * 0.08) * 100) / 100,
            memoriaUsadaMb: Math.round(total * (0.34 + active * 0.12)),
            memoriaMb: total,
            disco: { usadoGb: 41.2, totalGb: 120 },
            ligadaHa: Math.round((now() - (mq.ultimoSinal ?? now()) + 3 * DAY) / 1000),
            telas: agents.filter((a) => a.maquinaId === mq.id).length,
          },
        ]
      }
      if (r4 === 'reiniciar') {
        register(
          'maquina.reiniciada',
          `Restarted ${mq.nome}`,
          { tipo: 'person', id: eu.id },
          { maquinaId: mq.id },
        )
        return [200, { ok: true }]
      }
      if (r4 === 'registro') {
        const hers = agents.filter((a) => a.maquinaId === mq.id)
        const actions: [string, Order['tipo'], number][] = [
          ['Opened github.com/broto-chat/broto/pulls', 'navegador', 4],
          ['Read the page', 'pagina', 5],
          ['Clicked "Files changed"', 'pagina', 7],
          ['Ran: bun test', 'exec', 22],
          ['Ran: git status', 'exec', 31],
          ['Pressed ctrl+l', 'teclado', 48],
          ['Typed 24 characters', 'teclado', 49],
        ]
        return [
          200,
          {
            eventos: events.filter((e) => e.dados.maquinaId === mq.id),
            ordens: hers.length
              ? actions.map(([summary, type, min], i) => ({
                  em: now() - min * MIN,
                  agenteId: hers[i % hers.length]?.id ?? null,
                  tipo: type,
                  resumo: summary,
                  ok: !(type === 'exec' && min === 22 && hers.length > 1),
                  erro: null,
                  ms: type === 'exec' ? 1800 + i * 300 : 240 + i * 40,
                }))
              : [],
          },
        ]
      }
      if (m === 'PATCH') {
        if (typeof b.nome === 'string' && b.nome.trim()) mq.nome = b.nome.trim()
        notify({ tipo: 'maquina', maquina: mq })
        return [200, mq]
      }
      if (m === 'DELETE') {
        machines.splice(machines.indexOf(mq), 1)
        for (const a of agents)
          if (a.maquinaId === mq.id) {
            a.maquinaId = null
            notify({ tipo: 'agente', agente: a })
          }
        return [200, { ok: true }]
      }
      return [200, mq]
    }
  }
  return undefined
}
