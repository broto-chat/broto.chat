import type { EstadoComputador, PonteApp } from '@broto/tipos'

if (new URLSearchParams(location.search).has('app')) {
  const agora = Date.now()
  const ouvintes = new Set<() => void>()
  const avisa = () => {
    for (const f of ouvintes) f()
  }
  const e: EstadoComputador = {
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
      ultima: agora - 9 * 3600_000,
      outraPasta: null,
      lista: [1, 2, 3].map((d) => ({
        nome: `broto-${d}.db`,
        caminho: `/copias/broto-${d}.db`,
        em: agora - d * 86400_000 - 9 * 3600_000,
        bytes: 18_400_000 - d * 120_000,
      })),
    },
    atualizacao: {
      automatica: true,
      canal: 'estavel',
      ultimaVerificacao: agora - 5 * 3600_000,
      disponivel: null,
      recusadas: [],
      desfeita: new URLSearchParams(location.search).has('desfeita')
        ? { de: '0.3.0', para: '0.2.0', em: agora - 3600_000, avisada: false }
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
        conectada: true,
      },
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
        em: agora - 2 * 60_000,
        tipo: 'uso',
        texto: 'opened https://github.com/broto-chat/broto.chat/pulls',
        agente: '',
      },
      { em: agora - 3 * 60_000, tipo: 'uso', texto: 'viewed the screen', agente: '' },
      { em: agora - 9 * 3600_000, tipo: 'copia', texto: 'Nightly backup done' },
      { em: agora - 26 * 3600_000, tipo: 'servidor', texto: 'Server running at http://localhost:47821' },
      {
        em: agora - 26 * 3600_000,
        tipo: 'app',
        texto: 'The agents of Broto Team can use this computer',
      },
    ],
  }
  const muda = (f: () => void) => async () => {
    f()
    avisa()
  }
  const servidores = { atual: 'local' as string | null, lista: ['https://broto.masp.digital'] }
  const ponte: PonteApp = {
    plataforma: 'darwin',
    marca: () => {},
    servidor: {
      lista: async () => structuredClone(servidores),
      troca: async (alvo) => {
        servidores.atual = alvo
        return { ok: true }
      },
    },
    computador: {
      estado: async () => structuredClone(e),
      ouve: (f) => {
        ouvintes.add(f)
        return () => ouvintes.delete(f)
      },
      pedePermissao: async (id) => {
        const p = e.permissoes.find((x) => x.id === id)
        if (p) p.estado = 'sim'
        e.pendencias = e.permissoes.filter(
          (x) => x.estado === 'nao' && ['tela', 'acessibilidade'].includes(x.id),
        ).length
        avisa()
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
        avisa()
      },
      alcance: async (a) => {
        e.alcance = a
        avisa()
        return { ok: true }
      },
      copiaAgora: async () => {
        e.copias.ultima = Date.now()
        avisa()
        return { ok: true }
      },
      restaura: async () => ({ ok: true }),
      escolheOutraPasta: muda(() => {
        e.copias.outraPasta = '/Users/enrick/Library/Mobile Documents/iCloud Drive/broto'
      }),
      procuraAtualizacao: async () => ({ versao: null }),
      atualizaAgora: async () => ({ ok: false, erro: 'already on the latest version' }),
      tentaAtualizacaoDeNovo: async () => {
        e.atualizacao.desfeita = null
        avisa()
        return { ok: true }
      },
      reinicia: async () => {},
      ligaMaquina: async (m) => {
        const x = e.maquinas.find((y) => y.workspaceId === m.workspaceId)
        if (x) x.ligada = m.ligada
        else e.maquinas.push({ servidor: e.endereco, ...m, conectada: true })
        avisa()
        return { ok: true }
      },
      esqueceMaquina: muda(() => {}),
      paraTodas: muda(() => {
        for (const m of e.maquinas) m.ligada = false
      }),
      trocaModo: async () => {},
      abre: async () => {},
    },
  }
  ;(window as unknown as { brotoApp: PonteApp }).brotoApp = ponte
}
