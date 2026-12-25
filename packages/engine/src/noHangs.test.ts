import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { type Part, receivedDeliveryPath } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { resultText } from './apps'
import { Engine } from './engine'
import { requestText } from './engine/common'
import { attachmentLine, oServerOThatHas } from './engine/context'
import type { Call, Provider, RequestRecord, ResponseRecord } from './history'
import { applyItem } from './management/apply'
import { missingProgramHint } from './tools/commands'
import { agentFolder, localEnvironment } from './tools/common'

// O que travava o time do MASP (14 a 16/12/2026) e não pode voltar (ADR 0135).

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

function script(
  responses: ((p: RequestRecord) => ResponseRecord)[],
): Provider & { pedidos: RequestRecord[] } {
  const requests: RequestRecord[] = []
  return {
    pedidos: requests,
    async responde(p) {
      requests.push({ ...p, turnos: structuredClone(p.turnos) })
      const r = responses[Math.min(requests.length - 1, responses.length - 1)]
      return r ? r(p) : { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
}
const speech = (text: string) => () => ({ texto: text, chamadas: [], uso: { entrada: 1, saida: 1 } })
const call = (name: string, args: Record<string, unknown>) => (): ResponseRecord => ({
  texto: '',
  chamadas: [{ id: `c${Math.random().toString(36).slice(2, 7)}`, nome: name, argumentos: args } as Call],
  uso: { entrada: 1, saida: 1 },
})

function scene(provider: Provider, accesses: Record<string, 'nenhum' | 'ler' | 'escrever'> = {}) {
  const dataDir = temporaryFolder('broto-naotravam-')
  folders.push(dataDir)
  const db = new Db()
  const p = db.createPerson('a@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => provider,
    juntaMs: 0,
  })
  const agent = db.createAgent(w.id, {
    nome: 'Rui',
    funcao: 'Dev full stack',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { comandos: 'escrever', tarefas: 'escrever', memoria: 'escrever', ...accesses },
    responsavelId: p.id,
  })
  const conversation = engine.direct(w.id, p.id, agent)
  const task = () =>
    db.createTask({
      workspaceId: w.id,
      titulo: 'DEV-703',
      descricao: '',
      agenteId: agent.id,
      conversaId: conversation.id,
    })
  const inTask = (taskId: string) =>
    engine.enqueue(
      db.createRun({
        workspaceId: w.id,
        agenteId: agent.id,
        conversaId: conversation.id,
        tarefaId: taskId,
        pedido: 'Tarefa #1: DEV-703',
      }),
    )
  return {
    db,
    p,
    w,
    motor: engine,
    agente: agent,
    conversa: conversation,
    tarefa: task,
    naTarefa: inTask,
    dataDir,
  }
}

describe('a task waiting on someone does not loop back on its own', () => {
  test('the agent said it will come back later: a single session, task in progress and the return scheduled', async () => {
    const provider = script([
      call('planejar', { itens: ['ler a api', 'abrir os PRs'] }),
      speech('Estou esperando o Enrick liberar o GitHub. Volto a olhar daqui a uma hora.'),
    ])
    const { db, w, motor, tarefa, naTarefa } = scene(provider)
    const t = tarefa()
    naTarefa(t.id)
    await motor.idle()
    expect(db.runs(w.id)).toHaveLength(1)
    const end = db.task(t.id)
    expect(end?.estado).toBe('doing')
    expect(end?.voltas).toBe(0)
    expect(db.routines(w.id).some((r) => r.nome.startsWith('Retorno:'))).toBe(true)
  })

  test('with no plan and waiting on someone: stays in progress, does not become "ready for review"', async () => {
    const provider = script([
      speech('Preciso que o Enrick libere o terminal. Te aviso quando ele responder.'),
    ])
    const { db, w, motor, tarefa, naTarefa } = scene(provider)
    const t = tarefa()
    naTarefa(t.id)
    await motor.idle()
    expect(db.task(t.id)?.estado).toBe('doing')
    // o retorno marcado pela promessa lembra o número da tarefa
    const result = db.routines(w.id).find((r) => r.nome.startsWith('Retorno:'))
    expect(result?.instrucao).toContain(`tarefa: ${t.numero}`)
  })

  test('with no plan and waiting on nobody: goes to review, as before', async () => {
    const provider = script([speech('Feito, os PRs estão abertos.')])
    const { db, motor, tarefa, naTarefa } = scene(provider)
    const t = tarefa()
    naTarefa(t.id)
    await motor.idle()
    expect(db.task(t.id)?.estado).toBe('review')
  })

  test('came back on its own and did not advance: stops after one round, without landing in an empty review', async () => {
    const provider = script([call('planejar', { itens: ['a', 'b'] }), speech('Sigo travado no mesmo ponto.')])
    const { db, w, motor, tarefa, naTarefa } = scene(provider)
    const t = tarefa()
    naTarefa(t.id)
    await motor.idle()
    // a primeira volta é de graça; a segunda sem avanço para o laço (antes eram oito)
    expect(db.runs(w.id)).toHaveLength(2)
    const end = db.task(t.id)
    expect(end?.estado).toBe('doing')
    expect(end?.comentarios.at(-1)?.texto).toContain('não avancei')
  })

  test('whoever advances keeps coming back on their own until done', async () => {
    const provider = script([
      call('planejar', { itens: ['a', 'b'] }),
      call('marcar_item', { numero: 1, verificacao: 'rodei o teste e passou 3 de 3' }),
      speech('item 1 pronto'),
      call('marcar_item', { numero: 2, verificacao: 'abri a tela e conferi o aviso' }),
      speech('tudo pronto'),
    ])
    const { db, motor, tarefa, naTarefa } = scene(provider)
    const t = tarefa()
    naTarefa(t.id)
    await motor.idle()
    expect(db.task(t.id)?.plano.every((i) => i.feito)).toBe(true)
    expect(db.task(t.id)?.estado).toBe('review')
  })
})

describe('plan and proof by task number', () => {
  test('outside the task run, the proof goes to the task the agent said', async () => {
    const provider = script([
      call('anexar_prova', { tarefa: 1, titulo: 'os testes passaram', saida: '810 passaram' }),
      call('registrar_progresso', { tarefa: 1, texto: 'PRs abertos, falta a QA' }),
      speech('prova guardada'),
    ])
    const { db, w, motor, agente, conversa, tarefa } = scene(provider)
    const t = tarefa()
    motor.enqueue(
      db.createRun({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        pedido: 'guarde a prova',
      }),
    )
    await motor.idle()
    const end = db.task(t.id)
    expect(end?.provas).toHaveLength(1)
    expect(end?.progresso.at(-1)?.texto).toBe('PRs abertos, falta a QA')
  })

  test('without a number and outside the task, the error says how to send it', async () => {
    const provider = script([call('anexar_prova', { titulo: 'x', saida: 'y' }), speech('fim')])
    const { db, w, motor, agente, conversa } = scene(provider)
    motor.enqueue(
      db.createRun({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'prova' }),
    )
    await motor.idle()
    expect(JSON.stringify(provider.pedidos.at(-1)?.turnos)).toContain('tarefa: 3')
  })
})

describe('a request to a person does not expire', () => {
  test('on-screen help stays open past the deadline; a risk approval expires', () => {
    const { db, w, motor, agente, conversa } = scene(script([]))
    const ws = db.workspace(w.id)
    if (ws)
      db.updateWorkspace(w.id, {
        ajustes: { ...ws.ajustes, autonomia: { ...ws.ajustes.autonomia, expiraEm: 5 } },
      })
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'x',
    })
    const base = {
      workspaceId: w.id,
      execucaoId: e.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      argumentos: {},
      resumo: '',
      risco: 'low' as const,
      motivo: '',
      liberavel: false,
      irreversivel: false,
    }
    const screen = db.createApproval({
      ...base,
      ferramenta: 'pedir_ajuda_na_tela',
      chamadaId: 'c1',
      titulo: 'tela',
    })
    const cmd = db.createApproval({ ...base, ferramenta: 'rodar_comando', chamadaId: 'c2', titulo: 'cmd' })
    motor.verifyDeadlines(Date.now() + 60 * 60_000)
    expect(db.approval(screen.id)?.estado).toBe('pending')
    expect(db.approval(cmd.id)?.estado).toBe('expired')
  })
})

describe('pedidos de ok', () => {
  test('they say what, and consecutive ones from the same run go in the same message', () => {
    const { db, w, motor, agente, conversa } = scene(script([]))
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'x',
    })
    const post = (motor as unknown as Record<string, (...a: unknown[]) => void>).postRequest?.bind(motor)
    post?.(e, agente, 'ap1', 'Rodar `git clone`')
    post?.(e, agente, 'ap2', 'Rodar `gh pr create`')
    const ms = db.messages(conversa.id)
    expect(ms).toHaveLength(1)
    expect(ms[0]?.partes.filter((p) => p.tipo === 'approval')).toHaveLength(2)
    expect(ms[0]?.texto).toBe('Preciso do seu ok em 2 pedidos. O último: Rodar `gh pr create`.')
    // alguém escreveu depois: o próximo pedido vira mensagem nova
    db.createMessage({ conversaId: conversa.id, autorTipo: 'person', autorId: null, texto: 'ok' })
    post?.(e, agente, 'ap3', 'Rodar `ls`')
    expect(db.messages(conversa.id).at(-1)?.texto).toBe('Preciso do seu ok: Rodar `ls`.')
  })

  test('a hostile title (thousands of spaces or hyphens) does not stall the text or the file name', () => {
    const t0 = performance.now()
    expect(requestText(1, `a${' \t'.repeat(50_000)}b${' '.repeat(50_000)}.`)).toStartWith('I need your OK: a')
    expect(
      receivedDeliveryPath({
        entregaId: 'abcdef123456',
        titulo: `-x${'-'.repeat(50_000)}`,
        formato: 'zip',
      }),
    ).toBe('recebidos/123456-x.zip')
    expect(performance.now() - t0).toBeLessThan(500)
  })

  test('request text', () => {
    expect(requestText(1, 'Rodar `ls`.')).toBe('I need your OK: Rodar `ls`.')
    expect(requestText(1, '')).toBe('I need your OK to continue.')
    expect(requestText(3, '')).toBe('I need your OK on 3 requests.')
    expect(requestText(1, 'Rodar `ls`.', 'pt-BR')).toBe('Preciso do seu ok: Rodar `ls`.')
    expect(requestText(1, '', 'pt-BR')).toBe('Preciso do seu ok para continuar.')
    expect(requestText(3, '', 'pt-BR')).toBe('Preciso do seu ok em 3 pedidos.')
  })
})

describe('deliveries reach whoever reads the conversation', () => {
  test('the zip the colleague delivered goes to received/ and shows up in the turn', async () => {
    const provider = script([speech('vi o zip')])
    const { db, w, motor, agente, conversa, dataDir } = scene(provider)
    const colleague = db.createAgent(w.id, {
      nome: 'Lia',
      funcao: 'QA',
      cor: 'rose',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      acessos: {},
      responsavelId: null,
    })
    const colleagueFolder = agentFolder(dataDir, colleague.id)
    mkdirSync(join(colleagueFolder, 'teste'), { recursive: true })
    writeFileSync(join(colleagueFolder, 'teste', 'prints.zip'), 'PK-conteudo')
    const entry = db.createDelivery({
      workspaceId: w.id,
      agenteId: colleague.id,
      execucaoId: null,
      titulo: 'DEV-703: prints do teste',
      formato: 'zip',
      caminho: 'teste/prints.zip',
      tamanho: 11,
    })
    const part: Part = {
      tipo: 'delivery',
      entregaId: entry.id,
      titulo: entry.titulo,
      formato: 'zip',
      resumo: '',
    }
    db.createMessage({
      conversaId: conversa.id,
      autorTipo: 'agent',
      autorId: colleague.id,
      texto: 'segue',
      partes: [part],
    })
    motor.enqueue(
      db.createRun({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'confira' }),
    )
    await motor.idle()
    const received = join(agentFolder(dataDir, agente.id), receivedDeliveryPath(part))
    expect(existsSync(received)).toBe(true)
    expect(readFileSync(received, 'utf8')).toBe('PK-conteudo')
    expect(JSON.stringify(provider.pedidos[0]?.turnos)).toContain(receivedDeliveryPath(part))
  })

  test("does not copy from outside the author's folder", async () => {
    const provider = script([speech('ok')])
    const { db, w, motor, agente, conversa, dataDir } = scene(provider)
    writeFileSync(join(dataDir, 'segredo.txt'), 'nada')
    const entry = db.createDelivery({
      workspaceId: w.id,
      agenteId: agente.id,
      execucaoId: null,
      titulo: 'fuga',
      formato: 'txt',
      caminho: '../../segredo.txt',
      tamanho: 4,
    })
    const part: Part = { tipo: 'delivery', entregaId: entry.id, titulo: 'fuga', formato: 'txt', resumo: '' }
    db.createMessage({
      conversaId: conversa.id,
      autorTipo: 'agent',
      autorId: agente.id,
      texto: 'x',
      partes: [part],
    })
    motor.enqueue(
      db.createRun({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'y' }),
    )
    await motor.idle()
    expect(existsSync(join(agentFolder(dataDir, agente.id), receivedDeliveryPath(part)))).toBe(false)
  })

  test('the conversation line says where the delivery landed', () => {
    const line = attachmentLine([
      { tipo: 'delivery', entregaId: 'abcdef123456', titulo: 'Gravação aba 1', formato: 'webm', resumo: '' },
    ])
    expect(line).toBe('[Deliveries in your folder: recebidos/123456-Gravacao-aba-1.webm (Gravação aba 1)]')
  })
})

describe('the agent knows what it has and what is missing', () => {
  test.each([
    ['pt-BR', 'Equipe › Rui › Acesso', '"Terminal" to "Ler e escrever"', 'Caixa › Problemas'],
    ['en', 'Team › Rui › Access', '"Terminal" to "Read and write"', 'Inbox › Problems'],
  ] as const)(
    'without commands, names the menus of the %s screen and who grants the access',
    async (language, menu, level, problems) => {
      const provider = script([speech('ok')])
      const { db, w, motor, agente, conversa } = scene(provider, { comandos: 'nenhum' })
      db.updatePerson(agente.responsavelId as string, { idioma: language })
      motor.enqueue(
        db.createRun({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'oi' }),
      )
      await motor.idle()
      const system = provider.pedidos[0]?.sistema ?? ''
      expect(system).toContain('You do not run terminal commands')
      expect(system).toContain(`Ana, in ${menu}`)
      expect(system).toContain(level)
      expect(system).toContain(problems)
      expect(system).not.toContain('Your commands run on the broto server')
    },
  )

  test('with commands and no machine, hears what the server has and what it can install without asking', async () => {
    const provider = script([speech('ok')])
    const { db, w, motor, agente, conversa } = scene(provider)
    motor.enqueue(
      db.createRun({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'oi' }),
    )
    await motor.idle()
    const system = provider.pedidos[0]?.sistema ?? ''
    expect(system).toContain('Your commands run on the broto server')
    expect(system).toContain('Install it without asking permission')
    expect(system).not.toContain('You do not run terminal commands')
    expect(JSON.stringify(provider.pedidos[0]?.turnos)).toContain('in the timezone America/Sao_Paulo')
  })

  test('the server text lists what it has and what is missing', () => {
    const t = oServerOThatHas((p) => p === 'git' || p === 'bun')
    expect(t).toMatch(/already has (git, bun|[\w, ]+)/)
  })
})

describe('agent terminal', () => {
  test('what the agent installs in its folder goes into PATH, and npm -g lands there', () => {
    const env = localEnvironment('/dados/agentes/a1', { PATH: '/usr/bin', SEGREDO: 'x' }, { GH_TOKEN: 't' })
    expect(env.PATH?.split(/[:;]/).slice(0, 4)).toEqual([
      join('/dados/agentes/a1', '.ferramentas', 'bin'),
      join('/dados/agentes/a1', '.ferramentas', 'node_modules', '.bin'),
      join('/dados/agentes/a1', 'compartilhada', '.ferramentas', 'bin'),
      '/usr/bin',
    ])
    expect(env.NPM_CONFIG_PREFIX).toBe(join('/dados/agentes/a1', '.ferramentas'))
    expect(env.GH_TOKEN).toBe('t')
    expect(env.SEGREDO).toBeUndefined()
  })

  test('a missing program comes with how to install it', () => {
    expect(missingProgramHint(127, 'sh: 1: gh: not found')).toContain('github.com/cli/cli/releases')
    expect(missingProgramHint(127, 'sh: line 1: node: command not found')).toContain('bun')
    expect(missingProgramHint(127, 'sh: pnpm: not found')).toContain('npm i -g')
    expect(missingProgramHint(1, 'gh: not found')).toBe('')
    expect(missingProgramHint(127, 'outro erro')).toBe('')
  })
})

describe('resultado de app MCP', () => {
  test('the GitHub file comes whole, not just "downloaded"', () => {
    const t = resultText({
      content: [
        { type: 'text', text: 'successfully downloaded text file (SHA: abc)' },
        {
          type: 'resource',
          resource: { uri: 'repo://x/page.tsx', mimeType: 'text/plain', text: 'export default 1' },
        },
      ],
    })
    expect(t).toContain('export default 1')
    expect(t).toContain('repo://x/page.tsx')
  })

  test('a binary resource and a link are described', () => {
    const t = resultText({
      content: [
        { type: 'resource', resource: { uri: 'repo://x/logo.png', mimeType: 'image/png', blob: 'AAA' } },
        { type: 'resource_link', uri: 'repo://x/a.md', name: 'a.md' },
      ],
    })
    expect(t).toContain('[file repo://x/logo.png (image/png), no text]')
    expect(t).toContain('[link: a.md repo://x/a.md]')
  })
})

describe('team created through the conversation', () => {
  test('dev and QA are born with a terminal; PM is not; what was requested wins', () => {
    const db = new Db()
    const owner = db.createPerson('d@x.y', 'Dona', 'x')
    const w = db.createWorkspace('MASP', owner.id)
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const author = { tipo: 'person' as const, id: owner.id, emNomeDe: owner.id }
    const create = (name: string, fn: string, accesses?: Record<string, 'nenhum' | 'ler' | 'escrever'>) =>
      applyItem(
        db,
        ws,
        {
          tipo: 'criar_agente',
          dados: { nome: name, funcao: fn, ...(accesses ? { acessos: accesses } : {}) },
        },
        author,
        () => {},
      )
    create('Nina', 'Dev full stack: implementa as tarefas')
    create('Lia', 'QA: testa e aprova')
    create('Max', 'PM: refina e distribui entre os devs')
    create('Tutu', 'Dev', { comandos: 'nenhum' })
    expect(db.agentByName(w.id, 'Nina')?.acessos.comandos).toBe('escrever')
    expect(db.agentByName(w.id, 'Lia')?.acessos.comandos).toBe('escrever')
    expect(db.agentByName(w.id, 'Max')?.acessos.comandos).toBe('nenhum')
    expect(db.agentByName(w.id, 'Tutu')?.acessos.comandos).toBe('nenhum')
  })

  test('changing access returns what ended up in force, read from the database', async () => {
    const provider = script([
      call('alterar_agente', {
        agente: 'Rui',
        mudancas: { acessos: { comandos: 'escrever' } },
        motivo: 'para testar',
      }),
      speech('pronto'),
    ])
    const { db, p, w, motor, agente, conversa } = scene(provider)
    db.updateAgent(agente.id, { acessos: { ...agente.acessos, gestao: 'escrever', comandos: 'nenhum' } })
    motor.enqueue(
      db.createRun({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        pedido: 'libere',
        pessoaId: p.id,
      }),
    )
    await motor.idle()
    const [app] = db.approvals(w.id, 'pending')
    if (app) {
      motor.decide(app.id, 'approved', p.id)
      await motor.idle()
    }
    expect(JSON.stringify(provider.pedidos.at(-1)?.turnos)).toContain('Access of Rui now: comandos escrever')
    expect(db.agent(agente.id)?.acessos.comandos).toBe('escrever')
  })
})
