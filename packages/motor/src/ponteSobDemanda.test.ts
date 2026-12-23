import { afterEach, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import type { Apps } from './apps'
import { BUSCAR_FERRAMENTAS, USAR_FERRAMENTA } from './buscaFerramentas'
import type { Ferramenta } from './ferramentas/comum'
import type { Pedido, Provedor } from './historico'
import { Motor } from './motor'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

const doApp = (nome: string, nivel: 'ler' | 'escrever', risco: 'baixo' | 'alto'): Ferramenta => ({
  nome,
  grupo: 'app:con1',
  nivel,
  descricao: `[Git] ${nome.replace('git__', '').replace('_', ' ')} no repositório`,
  parametros: { type: 'object', properties: { repo: { type: 'string' } }, required: ['repo'] },
  risco: () => risco,
  titulo: () => `Git: ${nome}`,
  executa: async (_c, a) => `${nome} ok em ${String(a.repo)}`,
})

const CONECTOR = [
  doApp('git__listar_issue', 'ler', 'baixo'),
  doApp('git__fechar_issue', 'escrever', 'alto'),
  ...Array.from({ length: 8 }, (_, i) => doApp(`git__outra_${i}`, 'ler', 'baixo')),
]

type Chama = (nome: string, a: Record<string, unknown>) => Promise<{ texto: string; erro?: boolean }>

function prepara(roteiro: (chama: Chama, lista: string[]) => Promise<string>) {
  const dataDir = pastaTemporaria('broto-ponte-')
  pastas.push(dataDir)
  const db = new Banco()
  const p = db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const pedidos: Pedido[] = []
  let motor: Motor
  const claudeFalso: Provedor = {
    async responde(pd) {
      pedidos.push(structuredClone({ ...pd, sinal: undefined }))
      const ponte = motor.ponte(pd.ponte?.token ?? '')
      if (!ponte) throw new Error('sem ponte')
      const texto = await roteiro(
        (nome, a) => ponte.chama(nome, a),
        ponte.ferramentas.map((f) => f.nome),
      )
      return { texto, chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
  motor = new Motor({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => claudeFalso,
    apps: {
      ferramentasPara: () => CONECTOR,
      indicePara: () => ['- Git da empresa: Issues e código (10 ferramentas)'],
      usoDoApp: () => 'Git da empresa: diga sempre o repositório.',
    } as unknown as Apps,
    limiteFerramentas: 5,
    enderecoPonte: () => 'http://localhost:3000',
  })
  const agente = db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'claude-code',
    modelo: 'padrão',
    acessos: { memoria: 'escrever' },
    responsavelId: p.id,
  })
  const conversa = motor.direta(w.id, p.id, agente)
  const e = db.criaExecucao({
    workspaceId: w.id,
    agenteId: agente.id,
    conversaId: conversa.id,
    pedido: 'veja as issues',
  })
  return { db, motor, e, w, p, pedidos }
}

test("the bridge carries broto's, the search and the dispatcher, never the app's tools", async () => {
  let lista: string[] = []
  const { db, motor, e, pedidos } = prepara(async (_chama, l) => {
    lista = l
    return 'ok'
  })
  motor.enfileira(e)
  await motor.ocioso()
  expect(db.execucao(e.id)?.estado).toBe('ready')
  expect(lista).toContain(BUSCAR_FERRAMENTAS)
  expect(lista).toContain(USAR_FERRAMENTA)
  expect(lista.some((n) => n.startsWith('git__'))).toBe(false)
  expect(pedidos[0]?.sistema).toContain('## Apps conectados')
  expect(pedidos[0]?.sistema).toContain('- Git da empresa: Issues e código (10 ferramentas)')
})

test("search through the bridge returns the app's schema and usage; the dispatcher calls the real one", async () => {
  let achado = ''
  let feito = ''
  let fora: { texto: string; erro?: boolean } = { texto: '' }
  const { db, motor, e } = prepara(async (chama) => {
    achado = (await chama(BUSCAR_FERRAMENTAS, { consulta: 'listar issue' })).texto
    feito = (await chama(USAR_FERRAMENTA, { nome: 'git__listar_issue', argumentos: { repo: 'broto' } })).texto
    fora = await chama(USAR_FERRAMENTA, { nome: 'ver_time_de_outro', argumentos: {} })
    return 'ok'
  })
  motor.enfileira(e)
  await motor.ocioso()
  expect(db.execucao(e.id)?.estado).toBe('ready')
  expect(achado).toContain('git__listar_issue')
  expect(achado).toContain('esquema: {"type":"object"')
  expect(achado).toContain(`Chame com ${USAR_FERRAMENTA}`)
  expect(achado).toContain('Como usar: Git da empresa: diga sempre o repositório.')
  expect(feito).toContain('git__listar_issue ok em broto')
  expect(fora.erro).toBe(true)
  expect(fora.texto).toContain(BUSCAR_FERRAMENTAS)
  const passos =
    db
      .execucao(e.id)
      ?.passos.map((p) => p.texto)
      .join('\n') ?? ''
  expect(passos).toContain('git__listar_issue')
  expect(passos).not.toContain(USAR_FERRAMENTA)
})

test("through the dispatcher, the approval is the real tool's", async () => {
  let resposta: { texto: string; erro?: boolean } = { texto: '' }
  const { db, motor, e, w, p } = prepara(async (chama) => {
    resposta = await chama(USAR_FERRAMENTA, { nome: 'git__fechar_issue', argumentos: { repo: 'broto' } })
    return 'ok'
  })
  motor.enfileira(e)
  let ap = db.aprovacoes(w.id, 'pending')[0]
  for (let i = 0; i < 200 && !ap; i++) {
    await Bun.sleep(10)
    ap = db.aprovacoes(w.id, 'pending')[0]
  }
  expect(ap?.ferramenta).toBe('git__fechar_issue')
  expect(ap?.risco).toBe('alto')
  motor.decide(ap?.id ?? '', 'declined', p.id, 'conversation')
  await motor.ocioso()
  expect(resposta.erro).toBe(true)
  expect(resposta.texto).toContain('declined')
})
