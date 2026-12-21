/** ADR 0080: processos em segundo plano e a vigia que acorda o agente quando eles terminam. Sem rede. */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { FERRAMENTAS } from './ferramentas'
import { pastaDoAgente } from './ferramentas/comum'
import { descreveProcesso } from './ferramentas/processos'
import { Motor } from './motor'

const pastas: string[] = []
const motores: Motor[] = []
afterEach(async () => {
  for (const m of motores.splice(0)) {
    m.processos.encerra()
    await m.ocioso()
  }
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

function cena(cofre?: () => Promise<string | null>) {
  const dir = pastaTemporaria('broto-processos-')
  pastas.push(dir)
  const db = new Banco(join(dir, 'broto.db'))
  const motor = new Motor({
    db,
    dataDir: dir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    juntaMs: 0,
    ...(cofre ? { cofre } : {}),
  })
  motores.push(motor)
  const p = db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const agente = db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { comandos: 'escrever' },
    responsavelId: p.id,
  })
  const conversa = motor.direta(w.id, p.id, agente)
  const recebidos: { chave: string; texto: string }[] = []
  // o que interessa aqui é o que chega ao agente, não a execução que viria depois
  motor.recebe = ((e: { chave: string; texto: string }) => {
    recebidos.push({ chave: e.chave, texto: e.texto })
  }) as unknown as Motor['recebe']
  return { db, motor, p, w, agente, conversa, recebidos, pasta: pastaDoAgente(dir, agente.id) }
}

const ferramenta = (nome: string) => {
  const f = FERRAMENTAS.find((x) => x.nome === nome)
  if (!f) throw new Error(`sem ${nome}`)
  return f
}

async function espera(cond: () => boolean, ms = 5000) {
  const fim = Date.now() + ms
  while (!cond()) {
    if (Date.now() > fim) throw new Error('tempo esgotado')
    await Bun.sleep(25)
  }
}

describe('descreveProcesso', () => {
  test('rodando, terminado, parado e perdido', () => {
    expect(descreveProcesso({ estado: 'rodando', inicio: 0, fim: null, codigo: null }, 90_000)).toBe(
      'running for 2 min',
    )
    expect(descreveProcesso({ estado: 'terminou', inicio: 0, fim: 4000, codigo: 0 })).toBe(
      'finished with code 0 in 4 s',
    )
    expect(descreveProcesso({ estado: 'parado', inicio: 0, fim: 1, codigo: null })).toBe('stopped')
    expect(descreveProcesso({ estado: 'perdido', inicio: 0, fim: null, codigo: null })).toContain('lost')
  })
})

describe('processos em segundo plano', () => {
  function ctxDe(c: ReturnType<typeof cena>) {
    return {
      db: c.db,
      agente: c.agente,
      pasta: c.pasta,
      processos: c.motor.processos,
      execucao: { id: 'e1', conversaId: c.conversa.id, threadId: null, pessoaId: c.p.id },
    }
  }

  test('inicia, deixa rastro, cria a vigia e acorda o agente quando termina', async () => {
    const c = cena()
    // biome-ignore lint/suspicious/noExplicitAny: contexto mínimo, só o que as ferramentas usam
    const ctx = ctxDe(c) as any
    const r = await ferramenta('processo_iniciar').executa(ctx, {
      comando: 'echo "Local: http://localhost:5173"; sleep 0.3; echo feito; exit 3',
      nome: 'dev',
    })
    expect(String(r)).toContain('in the background')
    const [vigia] = c.db.vigiasDoAgente(c.agente.id, true)
    expect(vigia?.tipo).toBe('processo')
    expect(vigia?.conversaId).toBe(c.conversa.id)
    const id = String(vigia?.alvo.processo)

    // ainda rodando: a vigia só remarca
    c.db.atualizaVigia(vigia?.id as string, { proximaEm: 0 })
    await c.motor.verificaVigias()
    expect(c.recebidos).toHaveLength(0)
    c.db.atualizaVigia(vigia?.id as string, { proximaEm: 0 })
    const lista = String(await ferramenta('processo_ver').executa(ctx, {}))
    expect(lista).toContain(id)
    await espera(() => c.motor.processos.ve(c.agente.id, c.pasta, id).saida.includes('5173'))
    const visto = String(await ferramenta('processo_ver').executa(ctx, { id }))
    expect(visto).toContain('5173')

    await espera(() => c.motor.processos.ve(c.agente.id, c.pasta, id).estado !== 'rodando')
    await c.motor.verificaVigias()
    expect(c.recebidos).toHaveLength(1)
    expect(c.recebidos[0]?.chave).toBe(`vigia:${vigia?.id}`)
    expect(c.recebidos[0]?.texto).toContain('code 3')
    expect(c.recebidos[0]?.texto).toContain('feito')
    expect(c.db.vigia(vigia?.id as string)?.estado).toBe('disparou')

    // dispara uma vez só
    await c.motor.verificaVigias()
    expect(c.recebidos).toHaveLength(1)
  })

  test('processo parado de propósito cancela a vigia e ninguém é acordado', async () => {
    const c = cena()
    // biome-ignore lint/suspicious/noExplicitAny: idem
    const ctx = ctxDe(c) as any
    await ferramenta('processo_iniciar').executa(ctx, { comando: 'sleep 30' })
    const [vigia] = c.db.vigiasDoAgente(c.agente.id, true)
    const id = String(vigia?.alvo.processo)
    expect(String(await ferramenta('processo_parar').executa(ctx, { id }))).toContain('stopped')
    expect(c.db.vigia(vigia?.id as string)?.estado).toBe('cancelada')
    await c.motor.verificaVigias()
    expect(c.recebidos).toHaveLength(0)
  })

  test('vigia vencida não acorda ninguém', async () => {
    const c = cena()
    const v = c.db.criaVigia({
      workspaceId: c.w.id,
      agenteId: c.agente.id,
      conversaId: c.conversa.id,
      threadId: null,
      pessoaId: c.p.id,
      tipo: 'processo',
      alvo: { processo: 'nao-existe' },
      motivo: 'x',
      proximaEm: 0,
      expiraEm: Date.now() - 1,
    })
    await c.motor.verificaVigias()
    expect(c.db.vigia(v.id)?.estado).toBe('vencida')
    expect(c.recebidos).toHaveLength(0)
  })

  test('sem o gerente de processos a ferramenta recusa', async () => {
    const c = cena()
    // biome-ignore lint/suspicious/noExplicitAny: idem
    const ctx = { ...ctxDe(c), processos: undefined } as any
    await expect(ferramenta('processo_iniciar').executa(ctx, { comando: 'true' })).rejects.toThrow(
      'not available',
    )
  })

  test('a saída com uma chave do cofre chega mascarada ao agente', async () => {
    const segredo = 'tok-super-secreto-123'
    const c = cena(async () => segredo)
    c.db.criaItemCofre(
      {
        workspaceId: c.w.id,
        tipo: 'chave',
        nome: 'API_TOKEN',
        site: '',
        usuario: '',
        descricao: '',
        agentes: null,
        criadoPor: c.p.id,
      },
      'cifrado',
    )
    // biome-ignore lint/suspicious/noExplicitAny: idem
    const ctx = { ...ctxDe(c), cofre: async () => segredo } as any
    await ferramenta('processo_iniciar').executa(ctx, {
      comando: 'echo "token=$API_TOKEN"',
      segredos: ['API_TOKEN'],
    })
    const [v] = c.db.vigiasDoAgente(c.agente.id, true)
    const id = String(v?.alvo.processo)
    expect(v?.alvo.segredos).toEqual(['API_TOKEN'])
    await espera(() => c.motor.processos.ve(c.agente.id, c.pasta, id).estado !== 'rodando')
    expect(String(await ferramenta('processo_ver').executa(ctx, { id }))).not.toContain(segredo)
    c.db.atualizaVigia(v?.id as string, { proximaEm: 0 })
    await c.motor.verificaVigias()
    expect(c.recebidos[0]?.texto).toContain('token=••••')
    expect(c.recebidos[0]?.texto).not.toContain(segredo)
  })

  test('sem conseguir buscar a chave de novo (reinício), a saída fica retida', async () => {
    const c = cena(async () => null)
    const p = c.motor.processos.inicia({
      agente: c.agente.id,
      pasta: c.pasta,
      comando: 'echo vazou-isto',
      nome: 'teste',
      segredos: ['API_TOKEN'],
    })
    const v = c.db.criaVigia({
      workspaceId: c.w.id,
      agenteId: c.agente.id,
      conversaId: c.conversa.id,
      threadId: null,
      pessoaId: c.p.id,
      tipo: 'processo',
      alvo: { processo: p.id, nome: p.nome, segredos: ['API_TOKEN'] },
      motivo: 'x',
      proximaEm: 0,
      expiraEm: Date.now() + 60_000,
    })
    await espera(() => c.motor.processos.ve(c.agente.id, c.pasta, p.id).estado !== 'rodando')
    await c.motor.verificaVigias()
    expect(c.db.vigia(v.id)?.estado).toBe('disparou')
    expect(c.recebidos[0]?.texto).not.toContain('vazou-isto')
    expect(c.recebidos[0]?.texto).toContain('withheld')
  })
})
