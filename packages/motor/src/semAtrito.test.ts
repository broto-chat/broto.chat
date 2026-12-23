import { afterEach, describe, expect, setSystemTime, test } from 'bun:test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import type { OpcoesContas } from './contas'
import { numerosDeAdr } from './ferramentas/comandos'
import { pastaDoAgente } from './ferramentas/comum'
import { comDiscoConferido, comPipefail, ehPesado, FreioDeCarga, stashBarrado } from './freio'
import type { Chamada, Pedido, Provedor, Resposta } from './historico'
import { Motor } from './motor'

// O que travou o time do próprio broto.chat em 16/12/2026: uma máquina para 14 agentes, uma conta
// de IA, todo mundo começando junto e se atrapalhando nas mesmas cópias.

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

function cena(provedor: Provedor, extra: Partial<ConstructorParameters<typeof Motor>[0]> = {}) {
  const dataDir = pastaTemporaria('broto-sematrito-')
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
    nome: 'Caio',
    funcao: 'Dev full stack',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'claude-code',
    modelo: 'default',
    acessos: { comandos: 'escrever', tarefas: 'escrever', memoria: 'escrever' },
    responsavelId: p.id,
  })
  const conversa = motor.direta(w.id, p.id, agente)
  return { db, p, w, motor, agente, conversa, dataDir }
}

describe('machine load brake', () => {
  test('installing, mounting, testing and cloning are heavy; reading and a dev server are not', () => {
    for (const c of [
      'bun install',
      'cd x && npm ci',
      'pnpm add zod',
      'bun run build',
      'bun run typecheck',
      'bun test packages/motor',
      'npm run test -- --watch=false',
      'npx tsc --noEmit',
      'git clone https://github.com/o/r',
      'bun run app:mac',
      'bun run verificar --portoes',
      'pnpm run check',
      'uv run pytest',
      'go test ./...',
      'go vet ./...',
      'cargo clippy',
      'make lint',
      'ruff check .',
    ])
      expect(ehPesado(c)).toBe(true)
    for (const c of [
      'ls -la',
      'git status',
      'cat package.json',
      'bun run dev',
      'npm run dev',
      'tsc --version',
      'gh pr view 3',
      'go version',
      'make install-hooks',
    ])
      expect(ehPesado(c)).toBe(false)
  })

  test('two slots per machine; the third waits, and the slot is released on free', () => {
    const f = new FreioDeCarga(2)
    expect(f.tenta('mac', 'a', 'Dani', 'bun install')).toBe(true)
    expect(f.tenta('mac', 'b', 'Lia', 'bun test')).toBe(true)
    expect(f.tenta('mac', 'c', 'Bruno', 'bun run build')).toBe(false)
    // outra máquina tem as vagas dela
    expect(f.tenta('vps', 'c', 'Bruno', 'bun run build')).toBe(true)
    expect(f.quemUsa('mac')).toEqual(['Dani (bun install)', 'Lia (bun test)'])
    f.libera('a')
    expect(f.tenta('mac', 'd', 'Bruno', 'bun run build')).toBe(true)
  })

  test("a process's reservation moves to its id and is released when it ends", () => {
    const f = new FreioDeCarga(1)
    expect(f.tenta('mac', 'reserva', 'Téo', 'bun test')).toBe(true)
    f.passaReservaParaProcesso('reserva', 'p123')
    expect(f.tenta('mac', 'outro', 'Lia', 'bun test')).toBe(false)
    f.libera('p123')
    expect(f.tenta('mac', 'outro', 'Lia', 'bun test')).toBe(true)
  })

  test('a slot held by a vanished process releases itself after 45 minutes', () => {
    const inicio = Date.parse('2026-12-16T12:00:00Z')
    try {
      setSystemTime(new Date(inicio))
      const f = new FreioDeCarga(1)
      expect(f.tenta('mac', 'sumiu', 'Dani', 'bun install')).toBe(true)
      setSystemTime(new Date(inicio + 44 * 60_000))
      expect(f.tenta('mac', 'b', 'Lia', 'bun test')).toBe(false)
      setSystemTime(new Date(inicio + 46 * 60_000))
      expect(f.tenta('mac', 'b', 'Lia', 'bun test')).toBe(true)
    } finally {
      setSystemTime()
    }
  })

  test('waiting for the slot gives up at the deadline, without running', async () => {
    const f = new FreioDeCarga(1)
    f.tenta('mac', 'a', 'Dani', 'bun install')
    expect(await f.espera('mac', 'b', 'Lia', 'bun test', { maxMs: 50, passoMs: 10 })).toBe(false)
    setTimeout(() => f.libera('a'), 30)
    expect(await f.espera('mac', 'b', 'Lia', 'bun test', { maxMs: 1000, passoMs: 10 })).toBe(true)
  })

  test('disk almost full: the heavy command does not even start and says how to free space', async () => {
    const roda = async (cmd: string) => {
      const p = Bun.spawn(['sh', '-c', cmd], { stdout: 'pipe', stderr: 'pipe' })
      const [saida, erro, codigo] = await Promise.all([
        new Response(p.stdout).text(),
        new Response(p.stderr).text(),
        p.exited,
      ])
      return { saida, erro, codigo }
    }
    // exigir mais espaço do que qualquer disco tem
    const cheio = await roda(comDiscoConferido('echo rodou', 1_000_000_000_000))
    expect(cheio.codigo).toBe(75)
    expect(cheio.saida).not.toContain('rodou')
    expect(cheio.erro).toContain('disk almost full')
    const folga = await roda(comDiscoConferido('echo rodou', 1))
    expect(folga.codigo).toBe(0)
    expect(folga.saida).toContain('rodou')
  })

  test('with pipefail, an install that failed midway through a pipe does not return "code 0"', async () => {
    const codigo = async (cmd: string) =>
      Bun.spawn(['bash', '-c', cmd], { stdout: 'ignore', stderr: 'ignore' }).exited
    expect(await codigo('false | cat')).toBe(0)
    expect(await codigo(comPipefail('false | cat'))).not.toBe(0)
    expect(await codigo(comPipefail('true | cat'))).toBe(0)
  })
})

describe('git stash comum', () => {
  test('stashing and popping from the shared stash is blocked; listing and applying by SHA is not', () => {
    for (const c of [
      'git stash',
      'git stash push -m x',
      'git stash -u',
      'git stash pop',
      'cd a && git stash && git pull',
      'git stash save wip',
    ])
      expect(stashBarrado(c)).toContain('temporary commit')
    for (const c of ['git stash list', 'git stash show -p stash@{0}', 'git stash apply 1a2b3c', 'git status'])
      expect(stashBarrado(c)).toBeNull()
  })
})

describe('ADR number', () => {
  test('reads the numbers from main and PR paths', () => {
    const saida =
      'REPO https://github.com/o/r\ndocs/adr/0121-memoria.md\ndocs/adr/README.md\ndocs/adr/0122-notch.md\napps/x.ts\n0123-solto.md'
    expect(numerosDeAdr(saida)).toEqual([121, 122, 123])
  })

  test('two agents reserving back to back get different numbers', async () => {
    const prov = roteiro([
      chama('reservar_adr', { pasta: 'repo', assunto: 'gradual rollout' }),
      chama('reservar_adr', { pasta: 'repo', assunto: 'memory that learns' }),
      fala('reservei'),
    ])
    const { db, w, motor, agente, conversa, dataDir } = cena(prov)
    const repo = join(pastaDoAgente(dataDir, agente.id), 'repo')
    mkdirSync(join(repo, 'docs', 'adr'), { recursive: true })
    writeFileSync(join(repo, 'docs', 'adr', '0121-a.md'), '# a')
    writeFileSync(join(repo, 'docs', 'adr', '0122-b.md'), '# b')
    const git = (...a: string[]) =>
      Bun.spawnSync(['git', ...a], { cwd: repo, stdout: 'ignore', stderr: 'ignore' })
    git('init', '-q')
    git('add', '.')
    git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'adr')
    motor.enfileira(
      db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'adr' }),
    )
    await motor.ocioso()
    const [ap] = db.aprovacoes(w.id, 'pending')
    if (ap) {
      motor.decide(ap.id, 'approved', db.agente(agente.id)?.responsavelId ?? '')
      await motor.ocioso()
    }
    const resultados = JSON.stringify(prov.pedidos.at(-1)?.turnos)
    expect(resultados).toContain('Use ADR 0123')
    expect(resultados).toContain('Use ADR 0124')
  })
})

describe('esperar em vez de falhar', () => {
  const contaNoLimite = (voltaEm: number): OpcoesContas => ({
    contaPara: () => ({ tipo: 'esgotadas', voltaEm }),
  })

  test('AI account at the limit: waits in the queue without calling the AI, and whoever asked reads a single notice', async () => {
    const prov = roteiro([fala('voltei')])
    const volta = Date.now() + 3 * 3_600_000
    const { db, w, p, motor, agente, conversa } = cena(prov, { contas: contaNoLimite(volta) })
    db.criaMensagem({ conversaId: conversa.id, autorTipo: 'person', autorId: p.id, texto: 'oi' })
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'oi',
      pessoaId: p.id,
    })
    motor.enfileira(e)
    await motor.ocioso()
    // a vez chega de novo e a conta continua no limite: espera de novo, sem outro aviso
    db.atualizaExecucao(e.id, { tentarEm: Date.now() - 1 })
    motor.enfileira()
    await motor.ocioso()
    expect(prov.pedidos).toHaveLength(0)
    expect(db.execucao(e.id)?.estado).toBe('queued')
    expect(db.execucao(e.id)?.tentarEm).toBeGreaterThanOrEqual(volta)
    const avisos = db
      .mensagens(conversa.id)
      .filter((m) => m.texto.startsWith('O limite de uso da conta de IA'))
    expect(avisos).toHaveLength(1)
  })

  test('a return flagged with the account at the limit waits quietly', async () => {
    const prov = roteiro([fala('voltei')])
    const { db, w, motor, agente, conversa } = cena(prov, { contas: contaNoLimite(Date.now() + 3_600_000) })
    const r = db.criaRotina({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Retorno: conferir',
      quando: 'once',
      instrucao: 'conferir',
      conversaId: conversa.id,
      proximaEm: Date.now() - 1,
    })
    motor.verificaRotinas()
    await motor.ocioso()
    expect(prov.pedidos).toHaveLength(0)
    expect(db.execucoes(w.id).find((x) => x.rotinaId === r.id)?.estado).toBe('queued')
    expect(db.mensagens(conversa.id)).toHaveLength(0)
  })

  test('machine down: the return waits for it to come back, quietly; the person asking gets an answer', async () => {
    const prov = roteiro([fala('estou aqui')])
    let ligada = false
    const maquinas = {
      ligada: () => ligada,
      pede: async <T>() => ({}) as T,
      assumidaPor: () => null,
    }
    const { db, w, p, motor, agente, conversa } = cena(prov, { maquinas })
    const mac = db.criaMaquina({ workspaceId: w.id, nome: 'Este servidor', tipo: 'server' }, 'h')
    db.atualizaAgente(agente.id, { maquinaId: mac.id })
    const r = db.criaRotina({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Retorno: ver a máquina',
      quando: 'once',
      instrucao: 'ver se a máquina voltou',
      conversaId: conversa.id,
      proximaEm: Date.now() - 1,
    })
    motor.verificaRotinas()
    await motor.ocioso()
    const retorno = db.execucoes(w.id).find((x) => x.rotinaId === r.id)
    expect(retorno?.estado).toBe('queued')
    expect(prov.pedidos).toHaveLength(0)
    // uma pessoa perguntando é respondida mesmo com a máquina fora
    db.criaMensagem({ conversaId: conversa.id, autorTipo: 'person', autorId: p.id, texto: 'status?' })
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'status?',
      pessoaId: p.id,
    })
    motor.enfileira(e)
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('ready')
    // a máquina voltou: o retorno roda na próxima vez da fila
    ligada = true
    db.atualizaExecucao(retorno?.id ?? '', { tentarEm: Date.now() - 1 })
    motor.enfileira()
    await motor.ocioso()
    expect(db.execucao(retorno?.id ?? '')?.estado).toBe('ready')
  })

  test('too much background work in the workspace: the next one waits its turn', () => {
    const { db, w, motor, agente, conversa } = cena(roteiro([]))
    const nova = () =>
      db.criaExecucao({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        pedido: 'x',
        segundoPlano: true,
      })
    const em = (motor as unknown as { emCurso: Map<string, AbortController> }).emCurso
    em.set(nova().id, new AbortController())
    em.set(nova().id, new AbortController())
    const terceira = nova()
    const adia = (motor as unknown as Record<string, (...a: unknown[]) => boolean>).adiaSePreciso?.bind(motor)
    const ws = db.workspace(w.id)
    expect(adia?.(terceira, db.agente(agente.id), ws)).toBe(true)
    expect(db.execucao(terceira.id)?.estado).toBe('queued')
    em.clear()
  })
})

describe('team incident', () => {
  test('whoever is not the lead notifies the lead once; the lead talks to the person', async () => {
    const prov = roteiro([fala('ok')])
    const { db, w, motor, agente, conversa } = cena(prov)
    const lodi = db.criaAgente(w.id, {
      nome: 'Lodi',
      funcao: 'Braço direito',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'claude-code',
      modelo: 'default',
      acessos: {},
      responsavelId: null,
    })
    const ws = db.workspace(w.id)
    if (ws) db.atualizaWorkspace(w.id, { ajustes: { ...ws.ajustes, principalId: lodi.id } })
    motor.enfileira(
      db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'oi' }),
    )
    await motor.ocioso()
    const sistema = prov.pedidos[0]?.sistema ?? ''
    expect(sistema).toContain('is a single incident')
    expect(sistema).toContain('tell @Lodi once')
    expect(sistema).toContain('reservar_adr')
    expect(sistema).toContain(
      'Before long work (a board task, background work or a request with several steps), start by restating the goal in your own words',
    )
    expect(sistema).toContain('compartilhada/falhas-conhecidas.md')
  })
})
