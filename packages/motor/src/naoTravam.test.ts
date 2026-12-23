import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { caminhoEntregaRecebida, type Parte } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { textoDoResultado } from './apps'
import { dicaDeProgramaFaltando } from './ferramentas/comandos'
import { ambienteLocal, pastaDoAgente } from './ferramentas/comum'
import { aplicaItem } from './gestao/aplica'
import type { Chamada, Pedido, Provedor, Resposta } from './historico'
import { Motor } from './motor'
import { textoDoPedido } from './motor/comum'
import { linhaDeAnexos, oQueOServidorTem } from './motor/contexto'

// O que travava o time do MASP (14 a 16/12/2026) e não pode voltar (ADR 0135).

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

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

function cena(provedor: Provedor, acessos: Record<string, 'nenhum' | 'ler' | 'escrever'> = {}) {
  const dataDir = pastaTemporaria('broto-naotravam-')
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
  })
  const agente = db.criaAgente(w.id, {
    nome: 'Rui',
    funcao: 'Dev full stack',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { comandos: 'escrever', tarefas: 'escrever', memoria: 'escrever', ...acessos },
    responsavelId: p.id,
  })
  const conversa = motor.direta(w.id, p.id, agente)
  const tarefa = () =>
    db.criaTarefa({
      workspaceId: w.id,
      titulo: 'DEV-703',
      descricao: '',
      agenteId: agente.id,
      conversaId: conversa.id,
    })
  const naTarefa = (tarefaId: string) =>
    motor.enfileira(
      db.criaExecucao({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        tarefaId,
        pedido: 'Tarefa #1: DEV-703',
      }),
    )
  return { db, p, w, motor, agente, conversa, tarefa, naTarefa, dataDir }
}

describe('a task waiting on someone does not loop back on its own', () => {
  test('the agent said it will come back later: a single session, task in progress and the return scheduled', async () => {
    const prov = roteiro([
      chama('planejar', { itens: ['ler a api', 'abrir os PRs'] }),
      fala('Estou esperando o Enrick liberar o GitHub. Volto a olhar daqui a uma hora.'),
    ])
    const { db, w, motor, tarefa, naTarefa } = cena(prov)
    const t = tarefa()
    naTarefa(t.id)
    await motor.ocioso()
    expect(db.execucoes(w.id)).toHaveLength(1)
    const fim = db.tarefa(t.id)
    expect(fim?.estado).toBe('doing')
    expect(fim?.voltas).toBe(0)
    expect(db.rotinas(w.id).some((r) => r.nome.startsWith('Retorno:'))).toBe(true)
  })

  test('with no plan and waiting on someone: stays in progress, does not become "ready for review"', async () => {
    const prov = roteiro([fala('Preciso que o Enrick libere o terminal. Te aviso quando ele responder.')])
    const { db, w, motor, tarefa, naTarefa } = cena(prov)
    const t = tarefa()
    naTarefa(t.id)
    await motor.ocioso()
    expect(db.tarefa(t.id)?.estado).toBe('doing')
    // o retorno marcado pela promessa lembra o número da tarefa
    const retorno = db.rotinas(w.id).find((r) => r.nome.startsWith('Retorno:'))
    expect(retorno?.instrucao).toContain(`tarefa: ${t.numero}`)
  })

  test('with no plan and waiting on nobody: goes to review, as before', async () => {
    const prov = roteiro([fala('Feito, os PRs estão abertos.')])
    const { db, motor, tarefa, naTarefa } = cena(prov)
    const t = tarefa()
    naTarefa(t.id)
    await motor.ocioso()
    expect(db.tarefa(t.id)?.estado).toBe('review')
  })

  test('came back on its own and did not advance: stops after one round, without landing in an empty review', async () => {
    const prov = roteiro([chama('planejar', { itens: ['a', 'b'] }), fala('Sigo travado no mesmo ponto.')])
    const { db, w, motor, tarefa, naTarefa } = cena(prov)
    const t = tarefa()
    naTarefa(t.id)
    await motor.ocioso()
    // a primeira volta é de graça; a segunda sem avanço para o laço (antes eram oito)
    expect(db.execucoes(w.id)).toHaveLength(2)
    const fim = db.tarefa(t.id)
    expect(fim?.estado).toBe('doing')
    expect(fim?.comentarios.at(-1)?.texto).toContain('não avancei')
  })

  test('whoever advances keeps coming back on their own until done', async () => {
    const prov = roteiro([
      chama('planejar', { itens: ['a', 'b'] }),
      chama('marcar_item', { numero: 1, verificacao: 'rodei o teste e passou 3 de 3' }),
      fala('item 1 pronto'),
      chama('marcar_item', { numero: 2, verificacao: 'abri a tela e conferi o aviso' }),
      fala('tudo pronto'),
    ])
    const { db, motor, tarefa, naTarefa } = cena(prov)
    const t = tarefa()
    naTarefa(t.id)
    await motor.ocioso()
    expect(db.tarefa(t.id)?.plano.every((i) => i.feito)).toBe(true)
    expect(db.tarefa(t.id)?.estado).toBe('review')
  })
})

describe('plan and proof by task number', () => {
  test('outside the task run, the proof goes to the task the agent said', async () => {
    const prov = roteiro([
      chama('anexar_prova', { tarefa: 1, titulo: 'os testes passaram', saida: '810 passaram' }),
      chama('registrar_progresso', { tarefa: 1, texto: 'PRs abertos, falta a QA' }),
      fala('prova guardada'),
    ])
    const { db, w, motor, agente, conversa, tarefa } = cena(prov)
    const t = tarefa()
    motor.enfileira(
      db.criaExecucao({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        pedido: 'guarde a prova',
      }),
    )
    await motor.ocioso()
    const fim = db.tarefa(t.id)
    expect(fim?.provas).toHaveLength(1)
    expect(fim?.progresso.at(-1)?.texto).toBe('PRs abertos, falta a QA')
  })

  test('without a number and outside the task, the error says how to send it', async () => {
    const prov = roteiro([chama('anexar_prova', { titulo: 'x', saida: 'y' }), fala('fim')])
    const { db, w, motor, agente, conversa } = cena(prov)
    motor.enfileira(
      db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'prova' }),
    )
    await motor.ocioso()
    expect(JSON.stringify(prov.pedidos.at(-1)?.turnos)).toContain('tarefa: 3')
  })
})

describe('a request to a person does not expire', () => {
  test('on-screen help stays open past the deadline; a risk approval expires', () => {
    const { db, w, motor, agente, conversa } = cena(roteiro([]))
    const ws = db.workspace(w.id)
    if (ws)
      db.atualizaWorkspace(w.id, {
        ajustes: { ...ws.ajustes, autonomia: { ...ws.ajustes.autonomia, expiraEm: 5 } },
      })
    const e = db.criaExecucao({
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
      risco: 'baixo' as const,
      motivo: '',
      liberavel: false,
      irreversivel: false,
    }
    const tela = db.criaAprovacao({
      ...base,
      ferramenta: 'pedir_ajuda_na_tela',
      chamadaId: 'c1',
      titulo: 'tela',
    })
    const cmd = db.criaAprovacao({ ...base, ferramenta: 'rodar_comando', chamadaId: 'c2', titulo: 'cmd' })
    motor.verificaPrazos(Date.now() + 60 * 60_000)
    expect(db.aprovacao(tela.id)?.estado).toBe('pending')
    expect(db.aprovacao(cmd.id)?.estado).toBe('expired')
  })
})

describe('pedidos de ok', () => {
  test('they say what, and consecutive ones from the same run go in the same message', () => {
    const { db, w, motor, agente, conversa } = cena(roteiro([]))
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'x',
    })
    const posta = (motor as unknown as Record<string, (...a: unknown[]) => void>).postaPedido?.bind(motor)
    posta?.(e, agente, 'ap1', 'Rodar `git clone`')
    posta?.(e, agente, 'ap2', 'Rodar `gh pr create`')
    const ms = db.mensagens(conversa.id)
    expect(ms).toHaveLength(1)
    expect(ms[0]?.partes.filter((p) => p.tipo === 'aprovacao')).toHaveLength(2)
    expect(ms[0]?.texto).toBe('Preciso do seu ok em 2 pedidos. O último: Rodar `gh pr create`.')
    // alguém escreveu depois: o próximo pedido vira mensagem nova
    db.criaMensagem({ conversaId: conversa.id, autorTipo: 'pessoa', autorId: null, texto: 'ok' })
    posta?.(e, agente, 'ap3', 'Rodar `ls`')
    expect(db.mensagens(conversa.id).at(-1)?.texto).toBe('Preciso do seu ok: Rodar `ls`.')
  })

  test('a hostile title (thousands of spaces or hyphens) does not stall the text or the file name', () => {
    const t0 = performance.now()
    expect(textoDoPedido(1, `a${' \t'.repeat(50_000)}b${' '.repeat(50_000)}.`)).toStartWith(
      'I need your OK: a',
    )
    expect(
      caminhoEntregaRecebida({
        entregaId: 'abcdef123456',
        titulo: `-x${'-'.repeat(50_000)}`,
        formato: 'zip',
      }),
    ).toBe('recebidos/123456-x.zip')
    expect(performance.now() - t0).toBeLessThan(500)
  })

  test('request text', () => {
    expect(textoDoPedido(1, 'Rodar `ls`.')).toBe('I need your OK: Rodar `ls`.')
    expect(textoDoPedido(1, '')).toBe('I need your OK to continue.')
    expect(textoDoPedido(3, '')).toBe('I need your OK on 3 requests.')
    expect(textoDoPedido(1, 'Rodar `ls`.', 'pt-BR')).toBe('Preciso do seu ok: Rodar `ls`.')
    expect(textoDoPedido(1, '', 'pt-BR')).toBe('Preciso do seu ok para continuar.')
    expect(textoDoPedido(3, '', 'pt-BR')).toBe('Preciso do seu ok em 3 pedidos.')
  })
})

describe('deliveries reach whoever reads the conversation', () => {
  test('the zip the colleague delivered goes to received/ and shows up in the turn', async () => {
    const prov = roteiro([fala('vi o zip')])
    const { db, w, motor, agente, conversa, dataDir } = cena(prov)
    const colega = db.criaAgente(w.id, {
      nome: 'Lia',
      funcao: 'QA',
      cor: 'rose',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      acessos: {},
      responsavelId: null,
    })
    const pastaColega = pastaDoAgente(dataDir, colega.id)
    mkdirSync(join(pastaColega, 'teste'), { recursive: true })
    writeFileSync(join(pastaColega, 'teste', 'prints.zip'), 'PK-conteudo')
    const ent = db.criaEntrega({
      workspaceId: w.id,
      agenteId: colega.id,
      execucaoId: null,
      titulo: 'DEV-703: prints do teste',
      formato: 'zip',
      caminho: 'teste/prints.zip',
      tamanho: 11,
    })
    const parte: Parte = {
      tipo: 'entrega',
      entregaId: ent.id,
      titulo: ent.titulo,
      formato: 'zip',
      resumo: '',
    }
    db.criaMensagem({
      conversaId: conversa.id,
      autorTipo: 'agente',
      autorId: colega.id,
      texto: 'segue',
      partes: [parte],
    })
    motor.enfileira(
      db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'confira' }),
    )
    await motor.ocioso()
    const recebido = join(pastaDoAgente(dataDir, agente.id), caminhoEntregaRecebida(parte))
    expect(existsSync(recebido)).toBe(true)
    expect(readFileSync(recebido, 'utf8')).toBe('PK-conteudo')
    expect(JSON.stringify(prov.pedidos[0]?.turnos)).toContain(caminhoEntregaRecebida(parte))
  })

  test("does not copy from outside the author's folder", async () => {
    const prov = roteiro([fala('ok')])
    const { db, w, motor, agente, conversa, dataDir } = cena(prov)
    writeFileSync(join(dataDir, 'segredo.txt'), 'nada')
    const ent = db.criaEntrega({
      workspaceId: w.id,
      agenteId: agente.id,
      execucaoId: null,
      titulo: 'fuga',
      formato: 'txt',
      caminho: '../../segredo.txt',
      tamanho: 4,
    })
    const parte: Parte = { tipo: 'entrega', entregaId: ent.id, titulo: 'fuga', formato: 'txt', resumo: '' }
    db.criaMensagem({
      conversaId: conversa.id,
      autorTipo: 'agente',
      autorId: agente.id,
      texto: 'x',
      partes: [parte],
    })
    motor.enfileira(
      db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'y' }),
    )
    await motor.ocioso()
    expect(existsSync(join(pastaDoAgente(dataDir, agente.id), caminhoEntregaRecebida(parte)))).toBe(false)
  })

  test('the conversation line says where the delivery landed', () => {
    const linha = linhaDeAnexos([
      { tipo: 'entrega', entregaId: 'abcdef123456', titulo: 'Gravação aba 1', formato: 'webm', resumo: '' },
    ])
    expect(linha).toBe('[Deliveries in your folder: recebidos/123456-Gravacao-aba-1.webm (Gravação aba 1)]')
  })
})

describe('the agent knows what it has and what is missing', () => {
  test('without commands, says the missing access and who grants it, instead of "vanished"', async () => {
    const prov = roteiro([fala('ok')])
    const { db, w, motor, agente, conversa } = cena(prov, { comandos: 'nenhum' })
    motor.enfileira(
      db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'oi' }),
    )
    await motor.ocioso()
    const sistema = prov.pedidos[0]?.sistema ?? ''
    expect(sistema).toContain('You do not run terminal commands')
    expect(sistema).toContain('Ana, in Team › Rui › Access')
    expect(sistema).not.toContain('Your commands run on the broto server')
  })

  test('with commands and no machine, hears what the server has and what it can install without asking', async () => {
    const prov = roteiro([fala('ok')])
    const { db, w, motor, agente, conversa } = cena(prov)
    motor.enfileira(
      db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'oi' }),
    )
    await motor.ocioso()
    const sistema = prov.pedidos[0]?.sistema ?? ''
    expect(sistema).toContain('Your commands run on the broto server')
    expect(sistema).toContain('Install it without asking permission')
    expect(sistema).not.toContain('You do not run terminal commands')
    expect(JSON.stringify(prov.pedidos[0]?.turnos)).toContain('in the timezone America/Sao_Paulo')
  })

  test('the server text lists what it has and what is missing', () => {
    const t = oQueOServidorTem((p) => p === 'git' || p === 'bun')
    expect(t).toMatch(/already has (git, bun|[\w, ]+)/)
  })
})

describe('agent terminal', () => {
  test('what the agent installs in its folder goes into PATH, and npm -g lands there', () => {
    const env = ambienteLocal('/dados/agentes/a1', { PATH: '/usr/bin', SEGREDO: 'x' }, { GH_TOKEN: 't' })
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
    expect(dicaDeProgramaFaltando(127, 'sh: 1: gh: not found')).toContain('github.com/cli/cli/releases')
    expect(dicaDeProgramaFaltando(127, 'sh: line 1: node: command not found')).toContain('bun')
    expect(dicaDeProgramaFaltando(127, 'sh: pnpm: not found')).toContain('npm i -g')
    expect(dicaDeProgramaFaltando(1, 'gh: not found')).toBe('')
    expect(dicaDeProgramaFaltando(127, 'outro erro')).toBe('')
  })
})

describe('resultado de app MCP', () => {
  test('the GitHub file comes whole, not just "downloaded"', () => {
    const t = textoDoResultado({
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
    const t = textoDoResultado({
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
    const db = new Banco()
    const dona = db.criaPessoa('d@x.y', 'Dona', 'x')
    const w = db.criaWorkspace('MASP', dona.id)
    const ws = db.workspace(w.id) as NonNullable<ReturnType<typeof db.workspace>>
    const autor = { tipo: 'pessoa' as const, id: dona.id, emNomeDe: dona.id }
    const cria = (nome: string, funcao: string, acessos?: Record<string, 'nenhum' | 'ler' | 'escrever'>) =>
      aplicaItem(
        db,
        ws,
        { tipo: 'criar_agente', dados: { nome, funcao, ...(acessos ? { acessos } : {}) } },
        autor,
        () => {},
      )
    cria('Nina', 'Dev full stack: implementa as tarefas')
    cria('Lia', 'QA: testa e aprova')
    cria('Max', 'PM: refina e distribui entre os devs')
    cria('Tutu', 'Dev', { comandos: 'nenhum' })
    expect(db.agentePorNome(w.id, 'Nina')?.acessos.comandos).toBe('escrever')
    expect(db.agentePorNome(w.id, 'Lia')?.acessos.comandos).toBe('escrever')
    expect(db.agentePorNome(w.id, 'Max')?.acessos.comandos).toBe('nenhum')
    expect(db.agentePorNome(w.id, 'Tutu')?.acessos.comandos).toBe('nenhum')
  })

  test('changing access returns what ended up in force, read from the database', async () => {
    const prov = roteiro([
      chama('alterar_agente', {
        agente: 'Rui',
        mudancas: { acessos: { comandos: 'escrever' } },
        motivo: 'para testar',
      }),
      fala('pronto'),
    ])
    const { db, p, w, motor, agente, conversa } = cena(prov)
    db.atualizaAgente(agente.id, { acessos: { ...agente.acessos, gestao: 'escrever', comandos: 'nenhum' } })
    motor.enfileira(
      db.criaExecucao({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        pedido: 'libere',
        pessoaId: p.id,
      }),
    )
    await motor.ocioso()
    const [ap] = db.aprovacoes(w.id, 'pending')
    if (ap) {
      motor.decide(ap.id, 'approved', p.id)
      await motor.ocioso()
    }
    expect(JSON.stringify(prov.pedidos.at(-1)?.turnos)).toContain('Access of Rui now: comandos escrever')
    expect(db.agente(agente.id)?.acessos.comandos).toBe('escrever')
  })
})
