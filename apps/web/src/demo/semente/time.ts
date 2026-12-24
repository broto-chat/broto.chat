import { DEFAULT_SSO } from '@broto/types'
import { criaAgente, criaItemCofreDemo, criaMaquinaDemo, criaSetorDemo } from '../criadores'
import { agora, DIA, eu, HORA, pessoas, ws } from '../estado'

export function semeiaTime() {
  const t0 = agora()
  const seiva = criaAgente(
    {
      id: 'ag-seiva',
      nome: 'Seiva',
      funcao: 'Right hand',
      cor: 'ouro',
      expressao: 'heureux',
      instrucoes:
        'Help with whatever is needed. Organize the week, write short documents and call the right teammate when the request belongs to another area.',
      provedor: 'anthropic',
      modelo: 'claude-sonnet-5-5',
    },
    t0 - 40 * DIA,
  )
  const teo = criaAgente(
    {
      id: 'ag-teo',
      nome: 'Teo',
      funcao: 'Dev',
      cor: 'bleu',
      expressao: 'curieux',
      instrucoes:
        'Take care of the broto.chat code. Run the tests before saying you are done. Never push without asking.',
      provedor: 'claude-code',
      modelo: 'default',
      esforco: 'high',
      acessos: { comandos: 'escrever', web: 'ler' },
      sempreAprovado: [],
      reserva: { provedor: 'anthropic', modelo: 'claude-sonnet-5-5' },
    },
    t0 - 35 * DIA,
  )
  const ana = criaAgente(
    {
      id: 'ag-ana',
      nome: 'Ana',
      funcao: 'Research',
      cor: 'violet',
      expressao: 'fier',
      instrucoes: 'Research competitors and references. Always cite sources and separate fact from opinion.',
      provedor: 'anthropic',
      modelo: 'claude-opus-5-5',
      esforco: 'high',
      acessos: { web: 'escrever' },
    },
    t0 - 30 * DIA,
  )
  const rui = criaAgente(
    {
      id: 'ag-rui',
      nome: 'Rui',
      funcao: 'Finance',
      cor: 'vert',
      expressao: 'attentif',
      instrucoes: 'Track AI costs and subscriptions. Every Friday, send the weekly summary in #general.',
      provedor: 'ollama',
      modelo: 'qwen2.5',
      acessos: { web: 'nenhum' },
    },
    t0 - 20 * DIA,
  )
  const bia = criaAgente(
    {
      id: 'ag-bia',
      nome: 'Bia',
      funcao: 'QA',
      cor: 'rose',
      expressao: 'timide',
      instrucoes:
        'Test every new screen on mobile and on desktop. Open a task for each problem, with the steps to reproduce.',
      provedor: 'openai',
      modelo: 'gpt-5-mini',
      acessos: { comandos: 'ler' },
    },
    t0 - 10 * DIA,
  )
  const max = criaAgente(
    {
      id: 'ag-max',
      nome: 'Max',
      funcao: 'Sales',
      cor: 'orange',
      expressao: 'excite',
      instrucoes: "Prepare proposals and follow up on this month's contacts.",
      provedor: 'anthropic',
      modelo: 'claude-haiku-5-5',
      estado: 'sleeping',
    },
    t0 - 6 * DIA,
  )

  ws.ajustes.principalId = seiva.id

  const setorProduto = criaSetorDemo('Product', 'violet', eu.id, t0 - 25 * DIA)
  setorProduto.substitutoId = 'p-marina'
  setorProduto.supervisorId = teo.id
  const operacoes = criaSetorDemo('Operations', 'vert', 'p-marina', t0 - 18 * DIA)
  for (const a of [teo, ana, bia]) a.setorId = setorProduto.id
  for (const a of [rui, max]) a.setorId = operacoes.id
  bia.respondeA = teo.id
  ana.respondeA = teo.id
  teo.respondeA = seiva.id
  max.respondeA = rui.id
  rui.responsavelId = 'p-marina'
  rui.criadoPor = 'p-marina'
  bia.responsavelId = 'p-caio'
  bia.criadoPor = 'p-caio'
  max.responsavelId = 'p-julia'
  max.criadoPor = 'p-julia'
  max.quemFala = { todos: false, cargos: ['ct-vendas'], pessoas: [] }

  ws.ajustes.autonomia = {
    modo: 'arriscado',
    teto: 'autonomo',
    regras: [
      { alvo: 'cat:dinheiro', decisao: 'perguntar' },
      { alvo: 'cat:mensagens', decisao: 'perguntar' },
    ],
    temporario: null,
    expiraEm: 1440,
  }
  operacoes.autonomia = { modo: 'autonomo', regras: [], temporario: null }

  ws.ajustes.visibilidade = 'setores'
  ws.ajustes.sso = {
    ...DEFAULT_SSO,
    ativo: false,
    emissor: 'https://login.microsoftonline.com/estudionorte/v2.0',
    clienteId: '8f1c2d3e-broto',
    dominios: ['estudionorte.com.br'],
    exigir: false,
    provisionar: true,
    cargoPadrao: 'member',
    grupos: [{ grupo: 'time-produto', cargoTimeId: null, setorId: setorProduto.id }],
  }
  for (const pe of pessoas) {
    if (pe.id === 'p-caio') pe.setores = [setorProduto.id]
    if (pe.id === 'p-marina') pe.setores = [operacoes.id]
    if (pe.id === 'p-julia') pe.escopo = 'proprio'
  }
  ana.autonomia = { modo: 'escrita', regras: [], temporario: null }
  const fimDoDia = new Date()
  fimDoDia.setHours(23, 59, 0, 0)
  seiva.autonomia = { modo: null, regras: [], temporario: { modo: 'autonomo', ate: fimDoDia.getTime() } }
  max.autonomia = { modo: null, regras: [{ alvo: 'cat:apagar', decisao: 'negar' }], temporario: null }

  const doServidor = criaMaquinaDemo('This server', 'server', true, t0 - 20 * DIA)
  const notebook = criaMaquinaDemo("Enrick's laptop", 'connected', true, t0 - 9 * DIA)
  teo.maquinaId = notebook.id
  ana.maquinaId = doServidor.id
  seiva.maquinaId = doServidor.id
  criaItemCofreDemo(
    {
      tipo: 'chave',
      nome: 'GITHUB_TOKEN',
      descricao: 'GitHub token for push and PRs',
      agentes: [teo.id],
      usadoEm: t0 - 3 * HORA,
    },
    t0 - 18 * DIA,
  )
  criaItemCofreDemo(
    {
      tipo: 'login',
      nome: 'Stripe dashboard',
      site: 'https://dashboard.stripe.com',
      usuario: 'financeiro@broto.chat',
      descricao: 'Read-only access to reports',
      agentes: [rui.id],
    },
    t0 - 12 * DIA,
  )
  criaItemCofreDemo(
    { tipo: 'chave', nome: 'OPENAI_API_KEY', descricao: 'For test scripts', expiraEm: t0 + 5 * DIA },
    t0 - 7 * DIA,
  )
  ana.sitesLiberados = ['nimbo.dev', 'orbita.dev', 'github.com']
  rui.reserva = { provedor: 'anthropic', modelo: 'claude-haiku-5-5' }
  return { ana, bia, max, operacoes, rui, seiva, setorProduto, t0, teo }
}
