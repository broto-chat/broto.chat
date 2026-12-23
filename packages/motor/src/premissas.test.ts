import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Banco } from '@broto/db'
import { verificaPorRegras } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { leAvaliacao, leCuradoria } from './curadoria'
import type { Chamada, Pedido, Provedor, Resposta } from './historico'
import { Motor } from './motor'
import { SILENCIO } from './motor/comum'
import { indiceDaMemoria } from './motor/contexto'
import { anthropic } from './provedores/anthropic'

const pastas: string[] = []
const fetchOriginal = globalThis.fetch
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
  globalThis.fetch = fetchOriginal
})

/** Um provedor roteirizado: cada chamada devolve a próxima resposta da lista. */
function roteiro(respostas: ((p: Pedido) => Resposta)[]): Provedor & { pedidos: Pedido[] } {
  const pedidos: Pedido[] = []
  return {
    pedidos,
    async responde(p) {
      pedidos.push({ ...p, turnos: structuredClone(p.turnos) })
      const r = respostas[Math.min(pedidos.length - 1, respostas.length - 1)]
      return r ? r(p) : { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
}
const fala = (texto: string) => () => ({ texto, chamadas: [], uso: { entrada: 1, saida: 1 } })
const chama = (nome: string, argumentos: Record<string, unknown>) => (): Resposta => ({
  texto: '',
  chamadas: [{ id: `c${Math.random().toString(36).slice(2, 7)}`, nome, argumentos } as Chamada],
  uso: { entrada: 1, saida: 1 },
})

function cena(
  provedor: Provedor,
  extra: Partial<ConstructorParameters<typeof Motor>[0]> = {},
  somenteLocal = false,
) {
  const dataDir = pastaTemporaria('broto-premissas-')
  pastas.push(dataDir)
  const db = new Banco()
  const p = db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const motor = new Motor({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => provedor,
    juntaMs: 0,
    ...extra,
  })
  const agente = db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { comandos: 'escrever', tarefas: 'escrever', memoria: 'escrever' },
    responsavelId: p.id,
  })
  if (somenteLocal) db.atualizaAgente(agente.id, { somenteLocal: true })
  const conversa = motor.direta(w.id, p.id, agente)
  const pede = (texto: string) => {
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: texto,
    })
    motor.enfileira(e)
    return e
  }
  return { db, p, w, motor, agente, conversa, pede }
}

describe('modo automático', () => {
  test('the rules verifier blocks the destructive and what the request did not ask for', () => {
    const cmd = {
      ferramenta: 'rodar_comando',
      categoria: 'comandos',
      risco: 'high',
      nivel: 'escrever',
    } as const
    expect(verificaPorRegras(cmd, 'rodar_comando Comando: rm -rf build', 'limpe o build').permitir).toBe(
      false,
    )
    expect(verificaPorRegras(cmd, 'rodar_comando Comando: ls -la', 'veja os arquivos').permitir).toBe(true)
    const email = {
      ferramenta: 'gmail_send',
      categoria: 'mensagens',
      risco: 'medium',
      nivel: 'escrever',
    } as const
    expect(verificaPorRegras(email, 'gmail_send para: x', 'resuma minha caixa').permitir).toBe(false)
    expect(verificaPorRegras(email, 'gmail_send para: x', 'responda o e-mail do Rui').permitir).toBe(true)
  })

  test('a blocked action returns to the agent, which takes another path without asking for ok', async () => {
    const prov = roteiro([
      chama('rodar_comando', { comando: 'rm -rf /tmp/broto-teste' }),
      chama('rodar_comando', { comando: 'echo seguro' }),
      fala('feito pelo caminho seguro'),
    ])
    const { db, w, motor, agente, pede } = cena(prov)
    db.atualizaAgente(agente.id, { autonomia: { modo: 'automatico', regras: [], temporario: null } })
    const e = pede('limpe a pasta temporária')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('ready')
    expect(db.aprovacoes(w.id, 'pending')).toHaveLength(0)
    const resultado = JSON.stringify(prov.pedidos[1]?.turnos.at(-1))
    expect(resultado).toContain('auto-mode verifier blocked')
    expect(db.execucao(e.id)?.passos.some((x) => x.texto.includes('barrado pelo verificador'))).toBe(true)
  })

  test('the model verifier sees only the request and the action, never what the tools returned', async () => {
    const permite = fala('PERMITIR: pedido')
    const prov = roteiro([
      chama('rodar_comando', { comando: 'echo DEVOLVIDO_$((40+2))' }),
      permite,
      chama('rodar_comando', { comando: 'echo fim' }),
      permite,
      fala('pronto'),
    ])
    const { db, w, motor, agente, pede } = cena(prov)
    const ajustes = db.workspace(w.id)?.ajustes
    if (!ajustes) throw new Error('sem workspace')
    db.atualizaWorkspace(w.id, { ajustes: { autonomia: { ...ajustes.autonomia, verificador: 'modelo' } } })
    db.atualizaAgente(agente.id, { autonomia: { modo: 'automatico', regras: [], temporario: null } })
    const e = pede('rode os dois comandos')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('ready')
    const doAgente = prov.pedidos.filter((p) => p.ferramentas.length > 0)
    const doVerificador = prov.pedidos.filter((p) => p.ferramentas.length === 0)
    expect(doVerificador).toHaveLength(2)
    expect(JSON.stringify(doAgente.at(-1)?.turnos)).toContain('DEVOLVIDO_42')
    for (const p of doVerificador) {
      expect(p.turnos).toHaveLength(1)
      expect(JSON.stringify(p.turnos)).not.toContain('DEVOLVIDO_42')
    }
  })

  test('three blocks in a row become an ok request, without stalling the agent', async () => {
    const prov = roteiro([chama('rodar_comando', { comando: 'rm -rf /' })])
    const { db, w, motor, agente, pede } = cena(prov)
    db.atualizaAgente(agente.id, { autonomia: { modo: 'automatico', regras: [], temporario: null } })
    const e = pede('arrume o servidor')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('waiting')
    const [ap] = db.aprovacoes(w.id, 'pending')
    expect(ap?.motivo).toContain('verificador barrou 3 vezes')
    expect(ap?.liberavel).toBe(false)
  })
})

describe('rotina silenciosa', () => {
  test('with nothing new, the routine ends without posting', async () => {
    const { db, w, motor, agente, conversa } = cena(roteiro([fala(SILENCIO)]))
    const antes = db.mensagens(conversa.id).length
    db.criaRotina({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Ronda',
      quando: '0 8 * * *',
      instrucao: 'olhe',
      proximaEm: 1,
    })
    motor.verificaRotinas()
    await motor.ocioso()
    expect(db.execucoes(w.id)[0]?.estado).toBe('ready')
    expect(db.mensagens(conversa.id)).toHaveLength(antes)
  })
})

describe('memory', () => {
  test('large memory becomes an index of the most recent', () => {
    const textos = Array.from(
      { length: 80 },
      (_, i) => `Memory number ${i} with a medium-sized text to take up space`,
    )
    const { mostra, fora } = indiceDaMemoria(textos)
    expect(fora).toBeGreaterThan(0)
    expect(mostra.at(-1)).toBe(textos.at(-1))
    expect(mostra.length + fora).toBe(80)
  })

  test('memorizing the same thing does not duplicate; buscar_memoria finds the old ones', async () => {
    const prov = roteiro([
      chama('memorizar', { texto: 'The report goes out on Fridays.' }),
      chama('memorizar', { texto: 'the report goes out on Fridays' }),
      chama('buscar_memoria', { busca: 'report fridays' }),
      fala('ok'),
    ])
    const { db, motor, agente, pede } = cena(prov)
    pede('remember that the report goes out on Fridays')
    await motor.ocioso()
    expect(db.memorias(agente.id)).toHaveLength(1)
    expect(JSON.stringify(prov.pedidos[3]?.turnos.at(-1))).toContain('The report goes out on Fridays.')
  })

  test('an older memory that matches the request comes with the turn, and the system text stays the same', async () => {
    const prov = roteiro([fala('ok'), fala('ok')])
    const { db, motor, agente, pede } = cena(prov)
    const guarda = (texto: string) =>
      db.criaMemoria({ workspaceId: agente.workspaceId, agenteId: agente.id, texto, origem: 'agente' })
    guarda('Deploy to staging always goes through the release branch, never main.')
    for (let i = 0; i < 40; i++) guarda(`Note number ${i} about the weekly meeting agenda and its timetable.`)
    pede('how do I deploy this branch to staging?')
    await motor.ocioso()
    pede('what is the capital of France?')
    await motor.ocioso()
    const [comDeploy, semDeploy] = prov.pedidos
    expect(comDeploy?.sistema).not.toContain('release branch')
    expect(JSON.stringify(comDeploy?.turnos.at(-1))).toContain('release branch, never main')
    expect(JSON.stringify(semDeploy?.turnos.at(-1))).not.toContain('older memories')
    expect(semDeploy?.sistema).toBe(comDeploy?.sistema)
  })

  describe('similarity search in memory', () => {
    const vetor = (t: string) => [t.includes('coffee') || t.includes('drink') ? 1 : 0, 0.01]
    const fabrica = (chamadas: string[]) => () => ({
      async vetoriza(t: string) {
        chamadas.push(t)
        return vetor(t)
      },
    })
    const roda = async (
      extra: Partial<ConstructorParameters<typeof Motor>[0]>,
      opcoes: { somenteLocal?: boolean } = {},
    ) => {
      const prov = roteiro([chama('buscar_memoria', { busca: 'which drink' }), fala('ok')])
      const x = cena(prov, extra, opcoes.somenteLocal)
      x.db.criaMemoria({
        workspaceId: x.agente.workspaceId,
        agenteId: x.agente.id,
        texto: 'Prefers coffee without sugar',
        origem: 'agente',
      })
      x.pede('o que ela bebe?')
      await x.motor.ocioso()
      return JSON.stringify(prov.pedidos[1]?.turnos.at(-1))
    }

    test('finds the memory with no word in common', async () => {
      const chamadas: string[] = []
      const saida = await roda({ embeddings: { fabrica: fabrica(chamadas) } })
      expect(saida).toContain('Prefers coffee without sugar')
      expect(chamadas.length).toBeGreaterThan(0)
    })

    test('without embeddings on, the search is textual and does not find it', async () => {
      expect(await roda({})).toContain('Nothing in memory')
    })

    test('local model down: falls back to textual search without error', async () => {
      const saida = await roda({
        embeddings: {
          fabrica: () => ({
            async vetoriza() {
              throw new Error('fetch failed')
            },
          }),
        },
      })
      expect(saida).toContain('Nothing in memory')
    })

    test('local-only agent does not vectorize at an address outside the local network', async () => {
      const chamadas: string[] = []
      await roda(
        { embeddings: { fabrica: fabrica(chamadas) }, chave: () => 'https://ollama.exemplo.com' },
        { somenteLocal: true },
      )
      expect(chamadas).toHaveLength(0)
    })
  })
})

describe('tarefa longa', () => {
  test('with an open item, the agent comes back on its own; with everything done, it goes to review', async () => {
    const prov = roteiro([
      chama('planejar', { itens: ['collect data', 'write report'] }),
      chama('marcar_item', { numero: 1, verificacao: 'abri o arquivo e conferi as 40 linhas' }),
      chama('registrar_progresso', { texto: 'data collected; the report is missing' }),
      fala('parte 1 pronta'),
      chama('marcar_item', { numero: 2, verificacao: 'the report opens and has the 3 sections' }),
      fala('tudo pronto'),
    ])
    const { db, w, motor, agente, conversa } = cena(prov)
    const t = db.criaTarefa({
      workspaceId: w.id,
      titulo: 'Report',
      descricao: '',
      agenteId: agente.id,
      conversaId: conversa.id,
    })
    motor.enfileira(
      db.criaExecucao({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        tarefaId: t.id,
        pedido: 'Tarefa #1: Report',
      }),
    )
    await motor.ocioso()
    const fim = db.tarefa(t.id)
    expect(fim?.plano.every((i) => i.feito)).toBe(true)
    expect(fim?.voltas).toBe(1)
    expect(fim?.estado).toBe('review')
    expect(db.execucoes(w.id)).toHaveLength(2)
    // a segunda sessão começa pelo plano e pelo diário
    const segunda = JSON.stringify(prov.pedidos[4]?.turnos[0])
    expect(segunda).toContain('[x] 1. collect data')
    expect(segunda).toContain('data collected; the report is missing')
  })

  test('moved to the background: the task waits for the work, without spending turns', async () => {
    let fase = 0
    let marcou1 = false
    let marcou2 = false
    const prov: Provedor = {
      async responde(p) {
        const tudo = JSON.stringify(p.turnos)
        if (tudo.includes('Background job')) {
          // o trabalho em segundo plano anda o primeiro item do plano da tarefa
          if (!marcou1) {
            marcou1 = true
            return chama('marcar_item', { numero: 1, verificacao: 'li os 3 arquivos e anotei' })()
          }
          return fala('item 1 feito; falta change and test')()
        }
        if (tudo.includes('Continue from where you stopped')) {
          if (!marcou2) {
            marcou2 = true
            return chama('marcar_item', { numero: 2, verificacao: 'os testes passaram, 12 de 12' })()
          }
          return fala('tudo feito')()
        }
        fase++
        if (fase === 1) return chama('planejar', { itens: ['read the code', 'change and test'] })()
        if (fase === 2)
          return chama('trabalhar_em_segundo_plano', { titulo: 'fazer a issue', pedido: 'o primeiro item' })()
        return fala('deixei em segundo plano')()
      },
    }
    const { db, w, motor, agente, conversa } = cena(prov)
    const t = db.criaTarefa({
      workspaceId: w.id,
      titulo: 'Issue',
      descricao: '',
      agenteId: agente.id,
      conversaId: conversa.id,
    })
    motor.enfileira(
      db.criaExecucao({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        tarefaId: t.id,
        pedido: 'Tarefa #1: Issue',
      }),
    )
    await motor.ocioso()
    const fim = db.tarefa(t.id)
    const trabalho = db.execucoes(w.id).find((x) => x.segundoPlano)
    // o trabalho é da tarefa e andou o plano dela
    expect(trabalho?.tarefaId).toBe(t.id)
    expect(fim?.plano.every((i) => i.feito)).toBe(true)
    // enquanto o trabalho rodava, a tarefa esperou: uma volta só, a do fim do trabalho
    expect(fim?.voltas).toBe(1)
  })

  test('marcar item exige dizer como conferiu', async () => {
    const prov = roteiro([
      chama('planejar', { itens: ['a'] }),
      chama('marcar_item', { numero: 1, verificacao: 'ok' }),
      fala('fim'),
    ])
    const { db, w, motor, agente, conversa } = cena(prov)
    const t = db.criaTarefa({
      workspaceId: w.id,
      titulo: 'X',
      descricao: '',
      agenteId: agente.id,
      conversaId: conversa.id,
    })
    db.atualizaTarefa(t.id, { continuar: false })
    motor.enfileira(db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, tarefaId: t.id, pedido: 'x' }))
    await motor.ocioso()
    expect(db.tarefa(t.id)?.plano[0]?.feito).toBe(false)
    expect(db.tarefa(t.id)?.estado).toBe('review')
  })
})

describe('cache de prompt', () => {
  test('Anthropic: system, tools and last turn marked; cache reads cost less', async () => {
    let corpo: Record<string, unknown> = {}
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      corpo = JSON.parse(String(init.body))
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
    const s = JSON.stringify(corpo)
    expect((corpo.system as { cache_control?: unknown }[])[0]?.cache_control).toEqual({ type: 'ephemeral' })
    expect((corpo.tools as { cache_control?: unknown }[])[1]?.cache_control).toEqual({ type: 'ephemeral' })
    expect(s).toContain('"text":"oi","cache_control"')
    expect(r.uso.entrada).toBe(110)
  })
})

describe('avaliador e curadoria', () => {
  test('reading the answers: only what makes sense passes', () => {
    expect(
      leCuradoria('{"juntar":[{"de":[1,2],"texto":"X"},{"de":[2,3],"texto":"Y"}],"remover":[1,4,9]}', 4),
    ).toEqual({
      juntar: [{ de: [1, 2], texto: 'X' }],
      remover: [4],
    })
    expect(leCuradoria('nada a fazer', 3)).toEqual({ juntar: [], remover: [] })
    expect(leAvaliacao('REFAZER: 2, 3 — faltou rodar os testes', ['1', '2', '3'])).toEqual({
      aprovado: false,
      refazer: ['2', '3'],
      motivo: 'faltou rodar os testes',
    })
    expect(leAvaliacao('APROVADO: tudo conferido', ['1']).aprovado).toBe(true)
    expect(leAvaliacao('REFAZER: tudo — ruim', ['1']).aprovado).toBe(true)
  })

  test('the evaluator asks to redo an item: back to open, the agent continues and then approves', async () => {
    const prov = roteiro([
      chama('planejar', { itens: ['coletar', 'escrever'] }),
      chama('marcar_item', { numero: 1, verificacao: 'conferi as 40 linhas do arquivo' }),
      chama('marcar_item', { numero: 2, verificacao: 'opened the report and read it' }),
      fala('pronto'),
      fala('REFAZER: 2 — a conferência não diz o que foi checado'),
      chama('marcar_item', {
        numero: 2,
        verificacao: 'the report has the 3 sections and the totals match the spreadsheet',
      }),
      fala('pronto de novo'),
      fala('APROVADO: cada item tem conferência concreta'),
    ])
    const { db, w, motor, agente, conversa } = cena(prov)
    db.atualizaAgente(agente.id, { provedor: 'anthropic' })
    const t = db.criaTarefa({
      workspaceId: w.id,
      titulo: 'Report',
      descricao: '',
      agenteId: agente.id,
      conversaId: conversa.id,
    })
    motor.enfileira(
      db.criaExecucao({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        tarefaId: t.id,
        pedido: 'Tarefa #1',
      }),
    )
    await motor.ocioso()
    await Bun.sleep(50)
    await motor.ocioso()
    const fim = db.tarefa(t.id)
    expect(fim?.estado).toBe('review')
    expect(fim?.comentarios.map((c) => c.texto)).toEqual([
      'Avaliação: refazer 2: a conferência não diz o que foi checado',
      'Avaliação: aprovado: cada item tem conferência concreta',
    ])
    // o avaliador não viu a conversa da sessão, só o resumo da tarefa
    expect(prov.pedidos[4]?.sistema).toContain('skepticism')
    expect(prov.pedidos[4]?.ferramentas).toHaveLength(0)
  })

  test('curation: merges repeats without a model and what the model asks, without touching what a person wrote', async () => {
    const prov = roteiro([
      fala('{"juntar":[{"de":[1,2],"texto":"Reports go out on Fridays, in PDF"}],"remover":[]}'),
    ])
    const { db, w, motor, agente } = cena(prov)
    db.atualizaAgente(agente.id, { provedor: 'anthropic' })
    const m = (texto: string, origem: 'agente' | 'pessoa' = 'agente') =>
      db.criaMemoria({ workspaceId: w.id, agenteId: agente.id, texto, origem })
    m('Reports go out on Fridays')
    m('Reports go in PDF')
    m('O cliente prefere e-mail curto.')
    m('o cliente prefere e-mail curto')
    m('Never talk about price without Ana', 'pessoa')
    const r = await motor.curaMemoria(agente.id, true)
    expect(r).toMatchObject({ antes: 5, depois: 3 })
    const textos = db.memorias(agente.id, 'active').map((x) => x.texto)
    expect(textos).toContain('Reports go out on Fridays, in PDF')
    expect(textos).toContain('Never talk about price without Ana')
    // a pessoa não foi para o modelo
    expect(JSON.stringify(prov.pedidos[0]?.turnos)).not.toContain('Ana')
    // sem forçar, só cura quando passa do tamanho e uma vez por dia
    expect(await motor.curaMemoria(agente.id)).toBeNull()
  })
})

describe('agent run limit', () => {
  test("counts the month's runs, warns at 80%, blocks at the cap with a trace and shows usage per agent", () => {
    const { db, w, motor, agente, conversa } = cena(roteiro([fala('ok')]))
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    db.atualizaAgente(agente.id, { provedor: 'anthropic', modelo: 'claude-sonnet-5-5', limiteExecucoes: 5 })
    const ag = db.agente(agente.id) as NonNullable<ReturnType<typeof db.agente>>
    expect(ag.limiteExecucoes).toBe(5)
    const faz = () => {
      const e = db.criaExecucao({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        pedido: 'x',
      })
      db.atualizaExecucao(e.id, { estado: 'ready', tokens: { entrada: 1000, saida: 0 } })
    }
    const niveis = () => db.eventos(w.id, 50, { tipo: 'limite.agente' }).map((x) => x.dados.nivel)
    for (let i = 0; i < 3; i++) faz()
    expect(motor.bloqueio(ag, ws)).toBeNull()
    expect(niveis()).toEqual([])
    faz() // 4 de 5: 80%
    expect(motor.bloqueio(ag, ws)).toBeNull()
    expect(motor.bloqueio(ag, ws)).toBeNull()
    expect(niveis()).toEqual(['80'])
    faz() // 5 de 5
    expect(motor.bloqueio(ag, ws)).toContain('5 execuções')
    expect(motor.bloqueio(ag, ws)).toContain('5 execuções')
    expect(niveis().sort()).toEqual(['100', '80'])
    const uso = motor.usoPorAgente(ws).find((u) => u.agenteId === agente.id)
    expect(uso?.execucoes).toBe(5)
    expect(uso?.gasto).toBeGreaterThan(0)
    expect(uso?.limiteExecucoes).toBe(5)
    // sem teto, nada barra
    db.atualizaAgente(agente.id, { limiteExecucoes: null })
    expect(motor.bloqueio(db.agente(agente.id) as never, ws)).toBeNull()
  })
})
