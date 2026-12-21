import type { EstadoTela, Maquina, Ordem } from '@broto/tipos'
import { agente, criaMaquinaDemo, registra } from '../criadores'
import {
  agentes,
  agora,
  assumidas,
  avisa,
  cofre,
  DIA,
  ErroPedido,
  eu,
  eventos,
  MIN,
  maquinas,
} from '../estado'
import { exige, type Pedido, type Resposta } from '../servidor'

const estadoTelaDemo = (maquinaId: string, agenteId: string): EstadoTela => ({
  maquinaId,
  agenteId,
  assumidaPor: assumidas.get(`${maquinaId}:${agenteId}`) ?? null,
  assistindo: 0,
})

const comandoMaquina = (token: string) =>
  `curl -fsSL http://localhost:3000/api/maquina/instalar.sh | sh -s -- --token ${token}`

const NUVENS_DEMO = [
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

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3, r4, r5, r6] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'nuvens':
      return [
        200,
        {
          publico: true,
          provedores: NUVENS_DEMO.map((n) => ({ ...n, temChave: cofre.some((c) => c.nome === n.chave) })),
        },
      ]

    case 'maquinas': {
      if (!r3) {
        if (m === 'POST' && b.tipo === 'nuvem') {
          const n = NUVENS_DEMO.find((x) => x.id === b.provedor)
          if (!n) throw new ErroPedido(400, 'Choose the cloud provider.')
          if (!cofre.some((c) => c.nome === n.chave))
            throw new ErroPedido(400, `Store the API key as ${n.chave} in the vault first.`)
          const mq = criaMaquinaDemo(String(b.nome ?? '').trim() || `VPS on ${n.nome}`, 'nuvem', false)
          mq.nuvem = {
            provedor: n.id,
            idExterno: String(Math.floor(Math.random() * 9e8)),
            regiao: String(b.regiao ?? n.regioes[0]?.id),
            tamanho: String(b.tamanho ?? n.tamanhos[0]?.id),
            ip: null,
          }
          avisa({ tipo: 'maquina', maquina: mq })
          setTimeout(() => {
            if (!maquinas.includes(mq) || !mq.nuvem) return
            mq.nuvem = { ...mq.nuvem, ip: `203.0.113.${10 + maquinas.length}` }
            avisa({ tipo: 'maquina', maquina: mq })
          }, 2500)
          setTimeout(() => {
            if (!maquinas.includes(mq)) return
            Object.assign(mq, {
              estado: 'ligada',
              ultimoSinal: agora(),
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
            avisa({ tipo: 'maquina', maquina: mq })
          }, 6000)
          return [201, { maquina: mq }]
        }
        if (m === 'POST') {
          const tipo = String(b.tipo ?? 'conectada') as Maquina['tipo']
          const mq = criaMaquinaDemo(String(b.nome ?? '').trim() || 'New machine', tipo, tipo === 'servidor')
          avisa({ tipo: 'maquina', maquina: mq })
          const token = `bm_${Math.random().toString(36).slice(2, 14)}`
          return [
            201,
            tipo === 'conectada' ? { maquina: mq, token, comando: comandoMaquina(token) } : { maquina: mq },
          ]
        }
        return [200, maquinas]
      }
      const mq = exige(maquinas.find((x) => x.id === r3))
      if (r4 === 'token' && m === 'POST') {
        const token = `bm_${Math.random().toString(36).slice(2, 14)}`
        return [200, { token, comando: comandoMaquina(token) }]
      }
      if (r4 === 'tela' && r5 && r6 === 'uso') {
        exige(agente(r5))
        const outro = agentes.find((a) => a.id !== r5)
        const t = agora()
        const atual = {
          conversaId: null,
          conversaTitulo: 'Review PR 149',
          agenteId: r5,
          em: t - 4_000,
          acoes: 6,
        }
        const recente = { conversaId: null, agenteId: outro?.id ?? r5, em: t - 70_000, acoes: 3 }
        return [200, { agora: t, janelaMs: 120_000, atual, ultimo: atual, recentes: [atual, recente] }]
      }
      if (r4 === 'tela' && r5) {
        exige(agente(r5))
        return [200, estadoTelaDemo(mq.id, r5)]
      }
      if (r4 === 'saude') {
        if (mq.estado !== 'ligada') throw new ErroPedido(409, 'The machine is off.')
        const total = mq.sistema?.memoriaMb ?? 8192
        const ativos = agentes.filter((a) => a.maquinaId === mq.id && a.estado !== 'parado').length
        return [
          200,
          {
            carga: Math.round((0.18 + ativos * 0.22 + Math.random() * 0.08) * 100) / 100,
            memoriaUsadaMb: Math.round(total * (0.34 + ativos * 0.12)),
            memoriaMb: total,
            disco: { usadoGb: 41.2, totalGb: 120 },
            ligadaHa: Math.round((agora() - (mq.ultimoSinal ?? agora()) + 3 * DIA) / 1000),
            telas: agentes.filter((a) => a.maquinaId === mq.id).length,
          },
        ]
      }
      if (r4 === 'reiniciar') {
        registra(
          'maquina.reiniciada',
          `Restarted ${mq.nome}`,
          { tipo: 'pessoa', id: eu.id },
          { maquinaId: mq.id },
        )
        return [200, { ok: true }]
      }
      if (r4 === 'registro') {
        const dela = agentes.filter((a) => a.maquinaId === mq.id)
        const acoes: [string, Ordem['tipo'], number][] = [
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
            eventos: eventos.filter((e) => e.dados.maquinaId === mq.id),
            ordens: dela.length
              ? acoes.map(([resumo, tipo, min], i) => ({
                  em: agora() - min * MIN,
                  agenteId: dela[i % dela.length]?.id ?? null,
                  tipo,
                  resumo,
                  ok: !(tipo === 'exec' && min === 22 && dela.length > 1),
                  erro: null,
                  ms: tipo === 'exec' ? 1800 + i * 300 : 240 + i * 40,
                }))
              : [],
          },
        ]
      }
      if (m === 'PATCH') {
        if (typeof b.nome === 'string' && b.nome.trim()) mq.nome = b.nome.trim()
        avisa({ tipo: 'maquina', maquina: mq })
        return [200, mq]
      }
      if (m === 'DELETE') {
        maquinas.splice(maquinas.indexOf(mq), 1)
        for (const a of agentes)
          if (a.maquinaId === mq.id) {
            a.maquinaId = null
            avisa({ tipo: 'agente', agente: a })
          }
        return [200, { ok: true }]
      }
      return [200, mq]
    }
  }
  return undefined
}
