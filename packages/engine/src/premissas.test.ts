import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { verifyByRules } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { readCuration, readEvaluation } from './curation'
import { Engine } from './engine'
import { SILENCE } from './engine/common'
import { memoryIndex } from './engine/context'
import type { Call, Provider, RequestRecord, ResponseRecord } from './history'
import { anthropic } from './providers/anthropic'

const folders: string[] = []
const fetchOriginal = globalThis.fetch
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
  globalThis.fetch = fetchOriginal
})

/** Um provedor roteirizado: cada chamada devolve a próxima resposta da lista. */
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

function scene(
  provider: Provider,
  extra: Partial<ConstructorParameters<typeof Engine>[0]> = {},
  localOnly = false,
) {
  const dataDir = temporaryFolder('broto-premissas-')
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
    ...extra,
  })
  const agent = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { comandos: 'escrever', tarefas: 'escrever', memoria: 'escrever' },
    responsavelId: p.id,
  })
  if (localOnly) db.updateAgent(agent.id, { somenteLocal: true })
  const conversation = engine.direct(w.id, p.id, agent)
  const request = (text: string) => {
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: agent.id,
      conversaId: conversation.id,
      pedido: text,
    })
    engine.enqueue(e)
    return e
  }
  return { db, p, w, motor: engine, agente: agent, conversa: conversation, pede: request }
}

describe('modo automático', () => {
  test('the rules verifier blocks the destructive and what the request did not ask for', () => {
    const cmd = {
      ferramenta: 'rodar_comando',
      categoria: 'comandos',
      risco: 'high',
      nivel: 'escrever',
    } as const
    expect(verifyByRules(cmd, 'rodar_comando Comando: rm -rf build', 'limpe o build').permitir).toBe(false)
    expect(verifyByRules(cmd, 'rodar_comando Comando: ls -la', 'veja os arquivos').permitir).toBe(true)
    const email = {
      ferramenta: 'gmail_send',
      categoria: 'mensagens',
      risco: 'medium',
      nivel: 'escrever',
    } as const
    expect(verifyByRules(email, 'gmail_send para: x', 'resuma minha caixa').permitir).toBe(false)
    expect(verifyByRules(email, 'gmail_send para: x', 'responda o e-mail do Rui').permitir).toBe(true)
  })

  test('a blocked action returns to the agent, which takes another path without asking for ok', async () => {
    const provider = script([
      call('rodar_comando', { comando: 'rm -rf /tmp/broto-teste' }),
      call('rodar_comando', { comando: 'echo seguro' }),
      speech('feito pelo caminho seguro'),
    ])
    const { db, w, motor, agente, pede } = scene(provider)
    db.updateAgent(agente.id, { autonomia: { modo: 'automatico', regras: [], temporario: null } })
    const e = pede('limpe a pasta temporária')
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('ready')
    expect(db.approvals(w.id, 'pending')).toHaveLength(0)
    const result = JSON.stringify(provider.pedidos[1]?.turnos.at(-1))
    expect(result).toContain('auto-mode verifier blocked')
    expect(db.getRun(e.id)?.passos.some((x) => x.texto.includes('barrado pelo verificador'))).toBe(true)
  })

  test('the model verifier sees only the request and the action, never what the tools returned', async () => {
    const allow = speech('PERMITIR: pedido')
    const provider = script([
      call('rodar_comando', { comando: 'echo DEVOLVIDO_$((40+2))' }),
      allow,
      call('rodar_comando', { comando: 'echo fim' }),
      allow,
      speech('pronto'),
    ])
    const { db, w, motor, agente, pede } = scene(provider)
    const settings = db.workspace(w.id)?.ajustes
    if (!settings) throw new Error('sem workspace')
    db.updateWorkspace(w.id, { ajustes: { autonomia: { ...settings.autonomia, verificador: 'modelo' } } })
    db.updateAgent(agente.id, { autonomia: { modo: 'automatico', regras: [], temporario: null } })
    const e = pede('rode os dois comandos')
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('ready')
    const ofAgent = provider.pedidos.filter((p) => p.ferramentas.length > 0)
    const ofVerifier = provider.pedidos.filter((p) => p.ferramentas.length === 0)
    expect(ofVerifier).toHaveLength(2)
    expect(JSON.stringify(ofAgent.at(-1)?.turnos)).toContain('DEVOLVIDO_42')
    for (const p of ofVerifier) {
      expect(p.turnos).toHaveLength(1)
      expect(p).toMatchObject({ leve: true, keepModel: true })
      expect(JSON.stringify(p.turnos)).not.toContain('DEVOLVIDO_42')
    }
  })

  const askModel = ({ db, w, agente }: ReturnType<typeof scene>) => {
    const settings = db.workspace(w.id)?.ajustes
    if (!settings) throw new Error('sem workspace')
    db.updateWorkspace(w.id, { ajustes: { autonomia: { ...settings.autonomia, verificador: 'modelo' } } })
    db.updateAgent(agente.id, { autonomia: { modo: 'automatico', regras: [], temporario: null } })
  }
  const unavailable = (): ResponseRecord => {
    throw new Error('usage limit reached')
  }

  test('a model verifier that does not answer stops the action and asks for ok', async () => {
    const provider = script([
      call('rodar_comando', { comando: 'echo SAIDA_$((40+2))' }),
      unavailable,
      speech('pronto'),
    ])
    const s = scene(provider)
    askModel(s)
    const e = s.pede('rode o comando')
    await s.motor.idle()
    expect(s.db.getRun(e.id)?.estado).toBe('waiting')
    expect(JSON.stringify(provider.pedidos.map((p) => p.turnos))).not.toContain('SAIDA_42')
    const [app] = s.db.approvals(s.w.id, 'pending')
    expect(app?.motivo).toContain('conferência de segurança não respondeu')
    expect(app?.motivo).not.toContain('usage limit')
    expect(app?.liberavel).toBe(false)

    s.motor.decide(app?.id ?? '', 'approved', s.p.id)
    await s.motor.idle()
    expect(s.db.getRun(e.id)?.estado).toBe('ready')
    expect(JSON.stringify(provider.pedidos.at(-1)?.turnos)).toContain('SAIDA_42')
  })

  test('under the bridge, a verifier that does not answer also asks for ok', async () => {
    let answer = ''
    const provider: Provider = {
      async responde(p) {
        if (!p.ponte) return unavailable()
        const bridge = s.motor.bridge(p.ponte.token)
        const r = await bridge?.chama('rodar_comando', { comando: 'echo SAIDA_$((40+2))' })
        answer = r?.texto ?? ''
        return speech('pronto')()
      },
    }
    const s = scene(provider, { enderecoPonte: () => 'http://localhost:1' })
    askModel(s)
    s.db.updateAgent(s.agente.id, { provedor: 'claude-code', modelo: 'default' })
    s.pede('rode o comando')
    while (!s.db.approvals(s.w.id, 'pending').length && !answer) await Bun.sleep(5)
    const [app] = s.db.approvals(s.w.id, 'pending')
    expect(app?.motivo).toContain('conferência de segurança não respondeu')
    expect(answer).toBe('')

    s.motor.decide(app?.id ?? '', 'declined', s.p.id)
    await s.motor.idle()
    expect(answer).not.toContain('SAIDA_42')
  })

  test('three blocks in a row become an ok request, without stalling the agent', async () => {
    const provider = script([call('rodar_comando', { comando: 'rm -rf /' })])
    const { db, w, motor, agente, pede } = scene(provider)
    db.updateAgent(agente.id, { autonomia: { modo: 'automatico', regras: [], temporario: null } })
    const e = pede('arrume o servidor')
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('waiting')
    const [app] = db.approvals(w.id, 'pending')
    expect(app?.motivo).toContain('verificador barrou 3 vezes')
    expect(app?.liberavel).toBe(false)
  })
})

describe('rotina silenciosa', () => {
  test('with nothing new, the routine ends without posting', async () => {
    const { db, w, motor, agente, conversa } = scene(script([speech(SILENCE)]))
    const before = db.messages(conversa.id).length
    db.createRoutine({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Ronda',
      quando: '0 8 * * *',
      instrucao: 'olhe',
      proximaEm: 1,
    })
    motor.verifyRoutines()
    await motor.idle()
    expect(db.runs(w.id)[0]?.estado).toBe('ready')
    expect(db.messages(conversa.id)).toHaveLength(before)
  })
})

describe('memory', () => {
  test('large memory becomes an index of the most recent', () => {
    const texts = Array.from(
      { length: 80 },
      (_, i) => `Memory number ${i} with a medium-sized text to take up space`,
    )
    const { mostra, fora } = memoryIndex(texts)
    expect(fora).toBeGreaterThan(0)
    expect(mostra.at(-1)).toBe(texts.at(-1))
    expect(mostra.length + fora).toBe(80)
  })

  test('memorizing the same thing does not duplicate; buscar_memoria finds the old ones', async () => {
    const provider = script([
      call('memorizar', { texto: 'The report goes out on Fridays.' }),
      call('memorizar', { texto: 'the report goes out on Fridays' }),
      call('buscar_memoria', { busca: 'report fridays' }),
      speech('ok'),
    ])
    const { db, motor, agente, pede } = scene(provider)
    pede('remember that the report goes out on Fridays')
    await motor.idle()
    expect(db.memories(agente.id)).toHaveLength(1)
    expect(JSON.stringify(provider.pedidos[3]?.turnos.at(-1))).toContain('The report goes out on Fridays.')
  })

  test('an older memory that matches the request comes with the turn, and the system text stays the same', async () => {
    const provider = script([speech('ok'), speech('ok')])
    const { db, motor, agente, pede } = scene(provider)
    const save = (text: string) =>
      db.createMemory({ workspaceId: agente.workspaceId, agenteId: agente.id, texto: text, origem: 'agent' })
    save('Deploy to staging always goes through the release branch, never main.')
    for (let i = 0; i < 40; i++) save(`Note number ${i} about the weekly meeting agenda and its timetable.`)
    pede('how do I deploy this branch to staging?')
    await motor.idle()
    pede('what is the capital of France?')
    await motor.idle()
    const [withDeploy, withoutDeploy] = provider.pedidos
    expect(withDeploy?.sistema).not.toContain('release branch')
    expect(JSON.stringify(withDeploy?.turnos.at(-1))).toContain('release branch, never main')
    expect(JSON.stringify(withoutDeploy?.turnos.at(-1))).not.toContain('older memories')
    expect(withoutDeploy?.sistema).toBe(withDeploy?.sistema)
  })

  describe('similarity search in memory', () => {
    const vector = (t: string) => [t.includes('coffee') || t.includes('drink') ? 1 : 0, 0.01]
    const factory = (calls: string[]) => () => ({
      async vectorize(t: string) {
        calls.push(t)
        return vector(t)
      },
    })
    const exec = async (
      extra: Partial<ConstructorParameters<typeof Engine>[0]>,
      options: { somenteLocal?: boolean } = {},
    ) => {
      const provider = script([call('buscar_memoria', { busca: 'which drink' }), speech('ok')])
      const x = scene(provider, extra, options.somenteLocal)
      x.db.createMemory({
        workspaceId: x.agente.workspaceId,
        agenteId: x.agente.id,
        texto: 'Prefers coffee without sugar',
        origem: 'agent',
      })
      x.pede('o que ela bebe?')
      await x.motor.idle()
      return JSON.stringify(provider.pedidos[1]?.turnos.at(-1))
    }

    test('finds the memory with no word in common', async () => {
      const calls: string[] = []
      const output = await exec({ embeddings: { fabrica: factory(calls) } })
      expect(output).toContain('Prefers coffee without sugar')
      expect(calls.length).toBeGreaterThan(0)
    })

    test('without embeddings on, the search is textual and does not find it', async () => {
      expect(await exec({})).toContain('Nothing in memory')
    })

    test('local model down: falls back to textual search without error', async () => {
      const output = await exec({
        embeddings: {
          fabrica: () => ({
            async vectorize() {
              throw new Error('fetch failed')
            },
          }),
        },
      })
      expect(output).toContain('Nothing in memory')
    })

    test('local-only agent does not vectorize at an address outside the local network', async () => {
      const calls: string[] = []
      await exec(
        { embeddings: { fabrica: factory(calls) }, chave: () => 'https://ollama.exemplo.com' },
        { somenteLocal: true },
      )
      expect(calls).toHaveLength(0)
    })
  })
})

describe('tarefa longa', () => {
  test('with an open item, the agent comes back on its own; with everything done, it goes to review', async () => {
    const provider = script([
      call('planejar', { itens: ['collect data', 'write report'] }),
      call('marcar_item', { numero: 1, verificacao: 'abri o arquivo e conferi as 40 linhas' }),
      call('registrar_progresso', { texto: 'data collected; the report is missing' }),
      speech('parte 1 pronta'),
      call('marcar_item', { numero: 2, verificacao: 'the report opens and has the 3 sections' }),
      speech('tudo pronto'),
    ])
    const { db, w, motor, agente, conversa } = scene(provider)
    const t = db.createTask({
      workspaceId: w.id,
      titulo: 'Report',
      descricao: '',
      agenteId: agente.id,
      conversaId: conversa.id,
    })
    motor.enqueue(
      db.createRun({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        tarefaId: t.id,
        pedido: 'Tarefa #1: Report',
      }),
    )
    await motor.idle()
    const end = db.task(t.id)
    expect(end?.plano.every((i) => i.feito)).toBe(true)
    expect(end?.voltas).toBe(1)
    expect(end?.estado).toBe('review')
    expect(db.runs(w.id)).toHaveLength(2)
    // a segunda sessão começa pelo plano e pelo diário
    const second = JSON.stringify(provider.pedidos[4]?.turnos[0])
    expect(second).toContain('[x] 1. collect data')
    expect(second).toContain('data collected; the report is missing')
  })

  test('moved to the background: the task waits for the work, without spending turns', async () => {
    let phase = 0
    let marked1 = false
    let marked2 = false
    const provider: Provider = {
      async responde(p) {
        const everything = JSON.stringify(p.turnos)
        if (everything.includes('Background job')) {
          // o trabalho em segundo plano anda o primeiro item do plano da tarefa
          if (!marked1) {
            marked1 = true
            return call('marcar_item', { numero: 1, verificacao: 'li os 3 arquivos e anotei' })()
          }
          return speech('item 1 feito; falta change and test')()
        }
        if (everything.includes('Continue from where you stopped')) {
          if (!marked2) {
            marked2 = true
            return call('marcar_item', { numero: 2, verificacao: 'os testes passaram, 12 de 12' })()
          }
          return speech('tudo feito')()
        }
        phase++
        if (phase === 1) return call('planejar', { itens: ['read the code', 'change and test'] })()
        if (phase === 2)
          return call('trabalhar_em_segundo_plano', { titulo: 'fazer a issue', pedido: 'o primeiro item' })()
        return speech('deixei em segundo plano')()
      },
    }
    const { db, w, motor, agente, conversa } = scene(provider)
    const t = db.createTask({
      workspaceId: w.id,
      titulo: 'Issue',
      descricao: '',
      agenteId: agente.id,
      conversaId: conversa.id,
    })
    motor.enqueue(
      db.createRun({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        tarefaId: t.id,
        pedido: 'Tarefa #1: Issue',
      }),
    )
    await motor.idle()
    const end = db.task(t.id)
    const work = db.runs(w.id).find((x) => x.segundoPlano)
    // o trabalho é da tarefa e andou o plano dela
    expect(work?.tarefaId).toBe(t.id)
    expect(end?.plano.every((i) => i.feito)).toBe(true)
    // enquanto o trabalho rodava, a tarefa esperou: uma volta só, a do fim do trabalho
    expect(end?.voltas).toBe(1)
  })

  test('marcar item exige dizer como conferiu', async () => {
    const provider = script([
      call('planejar', { itens: ['a'] }),
      call('marcar_item', { numero: 1, verificacao: 'ok' }),
      speech('fim'),
    ])
    const { db, w, motor, agente, conversa } = scene(provider)
    const t = db.createTask({
      workspaceId: w.id,
      titulo: 'X',
      descricao: '',
      agenteId: agente.id,
      conversaId: conversa.id,
    })
    db.updateTask(t.id, { continuar: false })
    motor.enqueue(db.createRun({ workspaceId: w.id, agenteId: agente.id, tarefaId: t.id, pedido: 'x' }))
    await motor.idle()
    expect(db.task(t.id)?.plano[0]?.feito).toBe(false)
    expect(db.task(t.id)?.estado).toBe('review')
  })
})

describe('cache de prompt', () => {
  test('Anthropic: system, tools and last turn marked; cache reads cost less', async () => {
    let body: Record<string, unknown> = {}
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      body = JSON.parse(String(init.body))
      return new Response(
        JSON.stringify({
          content: [{ type: 'text', text: 'oi' }],
          usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 1000 },
        }),
      )
    }) as typeof fetch
    const r = await anthropic('k').responde({
      sistema: 'sou o Teo',
      turnos: [{ papel: 'usuario', texto: 'oi' }],
      ferramentas: [
        { nome: 'a', descricao: '', parametros: {} },
        { nome: 'b', descricao: '', parametros: {} },
      ] as never,
      modelo: 'claude',
      esforco: 'medium',
      pasta: '/tmp',
    })
    const s = JSON.stringify(body)
    expect((body.system as { cache_control?: unknown }[])[0]?.cache_control).toEqual({ type: 'ephemeral' })
    expect((body.tools as { cache_control?: unknown }[])[1]?.cache_control).toEqual({ type: 'ephemeral' })
    expect(s).toContain('"text":"oi","cache_control"')
    expect(r.uso.entrada).toBe(110)
  })
})

describe('avaliador e curadoria', () => {
  test('reading the answers: only what makes sense passes', () => {
    expect(
      readCuration('{"juntar":[{"de":[1,2],"texto":"X"},{"de":[2,3],"texto":"Y"}],"remover":[1,4,9]}', 4),
    ).toEqual({
      juntar: [{ de: [1, 2], texto: 'X' }],
      remover: [4],
    })
    expect(readCuration('nada a fazer', 3)).toEqual({ juntar: [], remover: [] })
    expect(readEvaluation('REFAZER: 2, 3 — faltou rodar os testes', ['1', '2', '3'])).toEqual({
      aprovado: false,
      refazer: ['2', '3'],
      motivo: 'faltou rodar os testes',
    })
    expect(readEvaluation('APROVADO: tudo conferido', ['1']).aprovado).toBe(true)
    expect(readEvaluation('REFAZER: tudo — ruim', ['1']).aprovado).toBe(true)
  })

  test('the evaluator asks to redo an item: back to open, the agent continues and then approves', async () => {
    const provider = script([
      call('planejar', { itens: ['coletar', 'escrever'] }),
      call('marcar_item', { numero: 1, verificacao: 'conferi as 40 linhas do arquivo' }),
      call('marcar_item', { numero: 2, verificacao: 'opened the report and read it' }),
      speech('pronto'),
      speech('REFAZER: 2 — a conferência não diz o que foi checado'),
      call('marcar_item', {
        numero: 2,
        verificacao: 'the report has the 3 sections and the totals match the spreadsheet',
      }),
      speech('pronto de novo'),
      speech('APROVADO: cada item tem conferência concreta'),
    ])
    const { db, w, motor, agente, conversa } = scene(provider)
    db.updateAgent(agente.id, { provedor: 'anthropic' })
    const t = db.createTask({
      workspaceId: w.id,
      titulo: 'Report',
      descricao: '',
      agenteId: agente.id,
      conversaId: conversa.id,
    })
    motor.enqueue(
      db.createRun({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        tarefaId: t.id,
        pedido: 'Tarefa #1',
      }),
    )
    await motor.idle()
    await Bun.sleep(50)
    await motor.idle()
    const end = db.task(t.id)
    expect(end?.estado).toBe('review')
    expect(end?.comentarios.map((c) => c.texto)).toEqual([
      'Avaliação: refazer 2: a conferência não diz o que foi checado',
      'Avaliação: aprovado: cada item tem conferência concreta',
    ])
    // o avaliador não viu a conversa da sessão, só o resumo da tarefa
    expect(provider.pedidos[4]?.sistema).toContain('skepticism')
    expect(provider.pedidos[4]?.ferramentas).toHaveLength(0)
    expect(provider.pedidos[4]).toMatchObject({ leve: true, keepModel: true })
  })

  test('curation: merges repeats without a model and what the model asks, without touching what a person wrote', async () => {
    const provider = script([
      speech('{"juntar":[{"de":[1,2],"texto":"Reports go out on Fridays, in PDF"}],"remover":[]}'),
    ])
    const { db, w, motor, agente } = scene(provider)
    db.updateAgent(agente.id, { provedor: 'anthropic' })
    const m = (text: string, origin: 'agent' | 'person' = 'agent') =>
      db.createMemory({ workspaceId: w.id, agenteId: agente.id, texto: text, origem: origin })
    m('Reports go out on Fridays')
    m('Reports go in PDF')
    m('O cliente prefere e-mail curto.')
    m('o cliente prefere e-mail curto')
    m('Never talk about price without Ana', 'person')
    const r = await motor.curateMemory(agente.id, true)
    expect(r).toMatchObject({ antes: 5, depois: 3 })
    const texts = db.memories(agente.id, 'active').map((x) => x.texto)
    expect(texts).toContain('Reports go out on Fridays, in PDF')
    expect(texts).toContain('Never talk about price without Ana')
    expect(provider.pedidos[0]?.leve).toBe(true)
    expect(provider.pedidos[0]?.keepModel).toBeUndefined()
    // a pessoa não foi para o modelo
    expect(JSON.stringify(provider.pedidos[0]?.turnos)).not.toContain('Ana')
    // sem forçar, só cura quando passa do tamanho e uma vez por dia
    expect(await motor.curateMemory(agente.id)).toBeNull()
  })
})

describe('agent run limit', () => {
  test("counts the month's runs, warns at 80%, blocks at the cap with a trace and shows usage per agent", () => {
    const { db, w, motor, agente, conversa } = scene(script([speech('ok')]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    db.updateAgent(agente.id, { provedor: 'anthropic', modelo: 'claude-sonnet-5-5', limiteExecucoes: 5 })
    const agentEntry = db.agent(agente.id) as NonNullable<ReturnType<typeof db.agent>>
    expect(agentEntry.limiteExecucoes).toBe(5)
    const does = () => {
      const e = db.createRun({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        pedido: 'x',
      })
      db.updateRun(e.id, { estado: 'ready', tokens: { entrada: 1000, saida: 0 } })
    }
    const levels = () => db.events(w.id, 50, { tipo: 'limite.agente' }).map((x) => x.dados.nivel)
    for (let i = 0; i < 3; i++) does()
    expect(motor.block(agentEntry, ws)).toBeNull()
    expect(levels()).toEqual([])
    does() // 4 de 5: 80%
    expect(motor.block(agentEntry, ws)).toBeNull()
    expect(motor.block(agentEntry, ws)).toBeNull()
    expect(levels()).toEqual(['80'])
    does() // 5 de 5
    expect(motor.block(agentEntry, ws)).toContain('5 execuções')
    expect(motor.block(agentEntry, ws)).toContain('5 execuções')
    expect(levels().sort()).toEqual(['100', '80'])
    const usage = motor.usageByAgent(ws).find((u) => u.agenteId === agente.id)
    expect(usage?.execucoes).toBe(5)
    expect(usage?.gasto).toBeGreaterThan(0)
    expect(usage?.limiteExecucoes).toBe(5)
    // sem teto, nada barra
    db.updateAgent(agente.id, { limiteExecucoes: null })
    expect(motor.block(db.agent(agente.id) as never, ws)).toBeNull()
  })
})
