import { DEFAULT_SSO } from '@broto/types'
import { createAgent, createDemoDepartment, createDemoMachine, createDemoVaultItem } from '../criadores'
import { DAY, eu, HOUR, now, people, ws } from '../state'

export function seedTeam() {
  const t0 = now()
  const seiva = createAgent(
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
    t0 - 40 * DAY,
  )
  const teo = createAgent(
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
    t0 - 35 * DAY,
  )
  const ana = createAgent(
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
    t0 - 30 * DAY,
  )
  const rui = createAgent(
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
    t0 - 20 * DAY,
  )
  const bia = createAgent(
    {
      id: 'ag-bia',
      nome: 'Bia',
      funcao: 'QA',
      cor: 'rose',
      expressao: 'timide',
      instrucoes:
        'Test every new screen on mobile and on desktop. Open a task for each problem, with the steps to reproduce.',
      provedor: 'openai',
      modelo: 'gpt-6.1-terra',
      acessos: { comandos: 'ler' },
    },
    t0 - 10 * DAY,
  )
  const max = createAgent(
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
    t0 - 6 * DAY,
  )

  ws.ajustes.principalId = seiva.id

  const productDepartment = createDemoDepartment('Product', 'violet', eu.id, t0 - 25 * DAY)
  productDepartment.substitutoId = 'p-marina'
  productDepartment.supervisorId = teo.id
  const operations = createDemoDepartment('Operations', 'vert', 'p-marina', t0 - 18 * DAY)
  for (const a of [teo, ana, bia]) a.setorId = productDepartment.id
  for (const a of [rui, max]) a.setorId = operations.id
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
  operations.autonomia = { modo: 'autonomo', regras: [], temporario: null }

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
    grupos: [{ grupo: 'time-produto', cargoTimeId: null, setorId: productDepartment.id }],
  }
  for (const pe of people) {
    if (pe.id === 'p-caio') pe.setores = [productDepartment.id]
    if (pe.id === 'p-marina') pe.setores = [operations.id]
    if (pe.id === 'p-julia') pe.escopo = 'proprio'
  }
  ana.autonomia = { modo: 'escrita', regras: [], temporario: null }
  const dayEnd = new Date()
  dayEnd.setHours(23, 59, 0, 0)
  seiva.autonomia = { modo: null, regras: [], temporario: { modo: 'autonomo', ate: dayEnd.getTime() } }
  max.autonomia = { modo: null, regras: [{ alvo: 'cat:apagar', decisao: 'negar' }], temporario: null }

  const fromServer = createDemoMachine('This server', 'server', true, t0 - 20 * DAY)
  const notebook = createDemoMachine("Enrick's laptop", 'connected', true, t0 - 9 * DAY)
  teo.maquinaId = notebook.id
  ana.maquinaId = fromServer.id
  seiva.maquinaId = fromServer.id
  createDemoVaultItem(
    {
      tipo: 'chave',
      nome: 'GITHUB_TOKEN',
      descricao: 'GitHub token for push and PRs',
      agentes: [teo.id],
      usadoEm: t0 - 3 * HOUR,
    },
    t0 - 18 * DAY,
  )
  createDemoVaultItem(
    {
      tipo: 'login',
      nome: 'Stripe dashboard',
      site: 'https://dashboard.stripe.com',
      usuario: 'financeiro@broto.chat',
      descricao: 'Read-only access to reports',
      agentes: [rui.id],
    },
    t0 - 12 * DAY,
  )
  createDemoVaultItem(
    { tipo: 'chave', nome: 'OPENAI_API_KEY', descricao: 'For test scripts', expiraEm: t0 + 5 * DAY },
    t0 - 7 * DAY,
  )
  ana.sitesLiberados = ['nimbo.dev', 'orbita.dev', 'github.com']
  rui.reserva = { provedor: 'anthropic', modelo: 'claude-haiku-5-5' }
  return { ana, bia, max, operacoes: operations, rui, seiva, setorProduto: productDepartment, t0, teo }
}
