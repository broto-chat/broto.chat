import type { AppBridge, ComputerState } from '@broto/types'
import { machines } from './state'

if (new URLSearchParams(location.search).has('app')) {
  const now = Date.now()
  const listeners = new Set<() => void>()
  const notify = () => {
    for (const f of listeners) f()
  }
  const refusal = new URLSearchParams(location.search).get('recusada')
  const e: ComputerState = {
    plataforma: 'darwin',
    versao: '0.2.0',
    build: { commit: 'a1b2c3d', data: '2026-12-12T15:00:00.000Z' },
    nome: "Enrick's MacBook Pro",
    modo: 'local',
    endereco: 'http://localhost:47821',
    servidor: {
      rodando: true,
      porta: 47821,
      publico: 'http://localhost:47821',
      registro: '~/Library/Logs/broto.chat/servidor.log',
    },
    permissoes: [
      {
        id: 'tela',
        nome: 'Screen recording',
        para: 'Agents see the screen to use the apps on this Mac',
        estado: 'nao',
      },
      {
        id: 'acessibilidade',
        nome: 'Accessibility',
        para: 'Agents control the mouse and keyboard',
        estado: 'sim',
      },
      {
        id: 'disco',
        nome: 'Full disk access',
        para: 'Agents read files outside the folders you gave them',
        estado: 'nao',
      },
      {
        id: 'notificacoes',
        nome: 'Notifications',
        para: 'Alerts from whoever needs you, with the window closed',
        estado: 'talvez',
      },
      { id: 'microfone', nome: 'Microphone', para: 'Dictate messages to agents', estado: 'sim' },
    ],
    pendencias: 1,
    alcance: { tipo: 'local' },
    tailscale: { instalado: false, ligado: false, nome: null, download: 'https://tailscale.com/download' },
    abreAoLigar: true,
    copias: {
      ligadas: true,
      hora: 3,
      ultima: now - 9 * 3600_000,
      outraPasta: null,
      lista: [1, 2, 3].map((d) => ({
        nome: `broto-${d}.db`,
        caminho: `/copias/broto-${d}.db`,
        em: now - d * 86400_000 - 9 * 3600_000,
        bytes: 18_400_000 - d * 120_000,
      })),
    },
    atualizacao: {
      automatica: true,
      canal: 'estavel',
      ultimaVerificacao: now - 5 * 3600_000,
      disponivel: null,
      recusadas: [],
      desfeita: new URLSearchParams(location.search).has('desfeita')
        ? { de: '0.3.0', para: '0.2.0', em: now - 3600_000, avisada: false }
        : null,
    },
    naoDormir: true,
    acordado: true,
    notch: {
      disponivel: true,
      temNotch: true,
      ligado: true,
      telas: [
        { id: 1, nome: 'Built-in display', principal: true },
        { id: 2, nome: 'Top monitor', principal: false },
      ],
      escolhidas: null,
    },
    maquinas: [
      {
        servidor: 'http://localhost:47821',
        workspaceId: 'broto',
        workspaceNome: 'Broto Team',
        maquinaId: 'mq-mac',
        ligada: true,
        conectada: refusal === null || refusal === 'outro',
        recusada: refusal !== null && refusal !== 'outro',
      },
      ...(refusal === 'outro'
        ? [
            {
              servidor: 'http://localhost:47821',
              workspaceId: 'estudio',
              workspaceNome: 'Studio',
              maquinaId: 'mq-estudio',
              ligada: true,
              conectada: false,
              recusada: true,
            },
          ]
        : []),
    ],
    emUso: [],
    ferramentas: [
      { nome: 'claude', caminho: '/opt/homebrew/bin/claude' },
      { nome: 'git', caminho: '/usr/bin/git' },
      { nome: 'gh', caminho: '/opt/homebrew/bin/gh' },
      { nome: 'node', caminho: '/opt/homebrew/bin/node' },
      { nome: 'bun', caminho: '/Users/enrick/.bun/bin/bun' },
      { nome: 'python3', caminho: '/usr/bin/python3' },
      { nome: 'ollama', caminho: null },
      { nome: 'docker', caminho: null },
      { nome: 'tailscale', caminho: null },
    ],
    pastas: {
      dados: '/Users/enrick/Library/Application Support/broto.chat/dados',
      registros: '/Users/enrick/Library/Logs/broto.chat',
      copias: '/Users/enrick/Library/Application Support/broto.chat/copias',
      agentes: '/Users/enrick/Library/Application Support/broto.chat/computador/agentes',
    },
    atividade: [
      {
        em: now - 2 * 60_000,
        tipo: 'uso',
        texto: 'opened https://github.com/broto-chat/broto.chat/pulls',
        agente: '',
      },
      { em: now - 3 * 60_000, tipo: 'uso', texto: 'viewed the screen', agente: '' },
      { em: now - 9 * 3600_000, tipo: 'copia', texto: 'Nightly backup done' },
      { em: now - 26 * 3600_000, tipo: 'servidor', texto: 'Server running at http://localhost:47821' },
      {
        em: now - 26 * 3600_000,
        tipo: 'app',
        texto: 'The agents of Broto Team can use this computer',
      },
    ],
  }
  const countNeeds = () => {
    const missing = e.permissoes.filter(
      (x) => x.estado === 'nao' && ['tela', 'acessibilidade'].includes(x.id),
    )
    e.pendencias = missing.length + e.maquinas.filter((m) => m.ligada && m.recusada).length
  }
  countNeeds()
  const change = (f: () => void) => async () => {
    f()
    notify()
  }
  const servers = { atual: 'local' as string | null, lista: ['https://broto.masp.digital'] }
  const bridge: AppBridge = {
    plataforma: 'darwin',
    marca: () => {},
    servidor: {
      lista: async () => structuredClone(servers),
      troca: async (target) => {
        servers.atual = target
        return { ok: true }
      },
    },
    computador: {
      estado: async () => {
        const mine = e.maquinas.find((m) => m.maquinaId === 'mq-mac')
        const known = machines.find((m) => m.tipo === 'connected')
        if (mine && known && refusal !== 'apagada') mine.maquinaId = known.id
        return structuredClone(e)
      },
      ouve: (f) => {
        listeners.add(f)
        return () => listeners.delete(f)
      },
      pedePermissao: async (id) => {
        const p = e.permissoes.find((x) => x.id === id)
        if (p) p.estado = 'sim'
        countNeeds()
        notify()
      },
      abreAjustesDoSistema: async () => {},
      muda: async (a) => {
        if (a.abreAoLigar !== undefined) e.abreAoLigar = a.abreAoLigar
        if (a.naoDormir !== undefined) e.naoDormir = a.naoDormir
        if (a.notch !== undefined && e.notch) e.notch.ligado = a.notch
        if (a.copias) Object.assign(e.copias, a.copias)
        if (a.atualizacao) {
          const { desfeitaAvisada, ...resto } = a.atualizacao
          Object.assign(e.atualizacao, resto)
          if (desfeitaAvisada && e.atualizacao.desfeita) e.atualizacao.desfeita.avisada = true
        }
        notify()
      },
      alcance: async (a) => {
        e.alcance = a
        notify()
        return { ok: true }
      },
      copiaAgora: async () => {
        e.copias.ultima = Date.now()
        notify()
        return { ok: true }
      },
      restaura: async () => ({ ok: true }),
      escolheOutraPasta: change(() => {
        e.copias.outraPasta = '/Users/enrick/Library/Mobile Documents/iCloud Drive/broto'
      }),
      procuraAtualizacao: async () => ({ versao: null }),
      atualizaAgora: async () => ({ ok: false, erro: 'already on the latest version' }),
      tentaAtualizacaoDeNovo: async () => {
        e.atualizacao.desfeita = null
        notify()
        return { ok: true }
      },
      reinicia: async () => {},
      ligaMaquina: async (m) => {
        if (refusal === 'erro' && m.token) return { ok: false, erro: 'spawn EACCES' }
        const { token: _, ...saved } = m
        const x = e.maquinas.find((y) => y.workspaceId === m.workspaceId)
        const next = { ...saved, conectada: m.ligada, recusada: false }
        if (x) Object.assign(x, next)
        else e.maquinas.push({ servidor: e.endereco, ...next })
        countNeeds()
        notify()
        return { ok: true }
      },
      esqueceMaquina: async (workspaceId) => {
        e.maquinas = e.maquinas.filter((m) => m.workspaceId !== workspaceId)
        countNeeds()
        notify()
      },
      paraTodas: change(() => {
        for (const m of e.maquinas) m.ligada = false
        countNeeds()
      }),
      trocaModo: async () => {},
      abre: async () => {},
    },
  }
  ;(window as unknown as { brotoApp: AppBridge }).brotoApp = bridge
}
