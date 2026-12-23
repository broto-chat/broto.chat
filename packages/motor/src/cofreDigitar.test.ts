/**
 * O agente que recebeu um login do cofre consegue usá-lo na tela sem ver o valor, mesmo com o
 * cofre só em leitura. Sem rede: o provedor segue um roteiro e a máquina é falsa.
 */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Banco } from '@broto/db'
import type { Agente, Id, Ordem } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import type { Chamada, Pedido, Provedor, Resposta } from './historico'
import { Motor } from './motor'
import type { MaquinasDoMotor } from './motor/base'

const SENHA = 'S3nh4-do-homolog'
const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

function prepara(
  chamadas: Chamada[],
  acessoCofre: 'ler' | 'escrever' | 'nenhum' = 'ler',
  pagina: { url: string; texto?: string; valor?: string } = { url: 'https://homolog.x' },
  falhaForaDaPagina?: string,
) {
  const dataDir = pastaTemporaria('broto-cofre-digitar-')
  pastas.push(dataDir)
  const db = new Banco()
  const p = db.criaPessoa('ana@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const maquina = db.criaMaquina({ workspaceId: w.id, nome: 'Este servidor', tipo: 'server' }, 'h')
  const vistos: Pedido[] = []
  let i = 0
  const provedor: Provedor = {
    async responde(pedido: Pedido): Promise<Resposta> {
      vistos.push(pedido)
      const c = chamadas[i++]
      return { texto: c ? '' : 'pronto', chamadas: c ? [c] : [], uso: { entrada: 1, saida: 1 } }
    },
  }
  const ordens: Ordem[] = []
  const central: MaquinasDoMotor = {
    ligada: () => true,
    assumidaPor: () => null,
    async pede<T>(_m: Id, o: Ordem) {
      ordens.push(o)
      if (o.tipo === 'pagina')
        return {
          feito: 'Preenchi "Senha".',
          // uma página mal feita que mostra o que foi digitado não pode vazar o valor
          pagina: {
            url: pagina.url,
            titulo: 'Entrar',
            texto: pagina.texto ?? `Senha: ${SENHA}`,
            links: [],
            campos: pagina.valor
              ? [{ tipo: 'text', nome: 'senha', rotulo: 'Senha', valor: pagina.valor }]
              : [],
          },
        } as T
      if (falhaForaDaPagina) throw new Error(falhaForaDaPagina)
      return { png: 'iVBORw0KGgo=', largura: 1280, altura: 800 } as T
    },
  }
  const motor = new Motor({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: (_a: Agente) => provedor,
    maquinas: central,
    maquinaPadrao: () => maquina.id,
    cofre: async () => SENHA,
  })
  const lia = db.criaAgente(w.id, {
    nome: 'Lia',
    funcao: 'QA',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { conversas: 'escrever', computador: 'escrever', cofre: acessoCofre },
    responsavelId: p.id,
  })
  db.criaItemCofre(
    {
      workspaceId: w.id,
      tipo: 'login',
      nome: 'homolog',
      site: 'https://homolog.x',
      usuario: 'qa@x',
      descricao: '',
      agentes: [lia.id],
      criadoPor: p.id,
    },
    'cifrado',
  )
  const conversa = motor.direta(w.id, p.id, lia)
  const pede = (texto: string) => {
    db.criaMensagem({ conversaId: conversa.id, autorTipo: 'pessoa', autorId: p.id, texto })
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: lia.id,
      conversaId: conversa.id,
      pedido: texto,
      pessoaId: p.id,
    })
    motor.enfileira(e)
    return e
  }
  // pede o ok da pessoa (risco médio) e segue com ele
  const aprovaTudo = async () => {
    await motor.ocioso()
    for (const ap of db.aprovacoes(w.id, 'pending')) motor.decide(ap.id, 'approved', p.id)
    await motor.ocioso()
  }
  return { motor, pede, vistos, ordens, aprovaTudo, central }
}

const nomes = (p?: Pedido) => (p?.ferramentas ?? []).map((f) => f.nome)

describe('cofre_digitar', () => {
  test('with the vault on read, the agent can type the login it received', async () => {
    const { motor, pede, vistos } = prepara([])
    pede('teste o login')
    await motor.ocioso()
    expect(nomes(vistos[0])).toEqual(expect.arrayContaining(['cofre_listar', 'cofre_pedir', 'cofre_digitar']))
  })

  test('without vault access, no typing', async () => {
    const { motor, pede, vistos } = prepara([], 'nenhum')
    pede('teste o login')
    await motor.ocioso()
    expect(nomes(vistos[0])).not.toContain('cofre_digitar')
  })

  test('in the page field: the password goes to the browser and never returns to the agent', async () => {
    const { pede, vistos, ordens, aprovaTudo } = prepara([
      {
        id: 'c1',
        nome: 'cofre_digitar',
        argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha', enviar: true },
      },
    ])
    pede('entre no homolog')
    await aprovaTudo()
    const ordem = ordens.find((o) => o.tipo === 'pagina' && o.acao === 'preencher') as Extract<
      Ordem,
      { tipo: 'pagina' }
    >
    expect(ordem).toMatchObject({
      acao: 'preencher',
      alvo: 'Senha',
      texto: SENHA,
      enviar: true,
      campo: 'senha',
    })
    // com senha a resposta é só texto: a foto da tela poderia mostrar o valor
    expect(ordens.some((o) => o.tipo === 'tela')).toBe(false)
    expect(JSON.stringify(vistos.at(-1)?.turnos)).not.toContain('iVBORw0KGgo=')
    const depois = JSON.stringify(vistos.at(-1)?.turnos)
    expect(depois).toContain('Put the password of \\"homolog\\" in the field \\"Senha\\" and submitted')
    expect(depois).not.toContain(SENHA)
  })

  test('without a page field, types where the cursor is', async () => {
    const { pede, ordens, aprovaTudo } = prepara([
      { id: 'c1', nome: 'cofre_digitar', argumentos: { nome: 'homolog', campo: 'usuario' } },
    ])
    pede('entre no homolog')
    await aprovaTudo()
    expect(ordens.find((o) => o.tipo === 'teclado')).toMatchObject({ texto: 'qa@x' })
  })

  test('without a page field and with the machine offline, fails right away instead of waiting for it', async () => {
    const { pede, vistos, ordens, aprovaTudo, central } = prepara([
      { id: 'c1', nome: 'cofre_digitar', argumentos: { nome: 'homolog', campo: 'usuario' } },
    ])
    const esperas: Id[] = []
    Object.assign(central, {
      ligada: () => false,
      async espera(id: Id) {
        esperas.push(id)
      },
    })
    pede('entre no homolog')
    await aprovaTudo()
    expect(esperas).toEqual([])
    expect(ordens.some((o) => o.tipo === 'teclado')).toBe(false)
    expect(JSON.stringify(vistos.at(-1)?.turnos)).toContain('your machine is off right now')
  })

  test('a password and key without a page field do not generate blind typing', async () => {
    const { pede, vistos, ordens, aprovaTudo } = prepara([
      { id: 'c1', nome: 'cofre_digitar', argumentos: { nome: 'homolog', campo: 'senha' } },
    ])
    pede('entre no homolog')
    await aprovaTudo()
    expect(ordens.some((o) => o.tipo === 'teclado')).toBe(false)
    expect(JSON.stringify(vistos.at(-1)?.turnos)).toContain('only go in with campo_da_pagina')
    expect(JSON.stringify(vistos.at(-1)?.turnos)).not.toContain(SENHA)
  })

  test('the login is not typed on another page: nothing is filled', async () => {
    const { pede, vistos, ordens, aprovaTudo } = prepara(
      [
        {
          id: 'c1',
          nome: 'cofre_digitar',
          argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha' },
        },
      ],
      'ler',
      { url: 'https://evil.example/entrar' },
    )
    pede('entre no homolog')
    await aprovaTudo()
    expect(ordens.some((o) => o.tipo === 'pagina' && o.acao === 'preencher')).toBe(false)
    expect(ordens.some((o) => o.tipo === 'teclado')).toBe(false)
    expect(JSON.stringify(vistos.at(-1)?.turnos)).toContain('only works on homolog.x')
  })

  test("the item's site goes in the order, for the page to check again", async () => {
    const { pede, ordens, aprovaTudo } = prepara([
      {
        id: 'c1',
        nome: 'cofre_digitar',
        argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha' },
      },
    ])
    pede('entre no homolog')
    await aprovaTudo()
    const ordem = ordens.find((o) => o.tipo === 'pagina' && o.acao === 'preencher')
    expect(ordem).toMatchObject({ site: 'homolog.x' })
  })

  test("without a page field, a user typed only on the item's site", async () => {
    const { pede, ordens, aprovaTudo } = prepara(
      [{ id: 'c1', nome: 'cofre_digitar', argumentos: { nome: 'homolog', campo: 'usuario' } }],
      'ler',
      { url: 'https://outro.site' },
    )
    pede('entre no homolog')
    await aprovaTudo()
    expect(ordens.some((o) => o.tipo === 'teclado')).toBe(false)
  })

  test('after using the password, the page reading and the photo do not show it (show password)', async () => {
    const { pede, vistos, ordens, aprovaTudo } = prepara(
      [
        {
          id: 'c1',
          nome: 'cofre_digitar',
          argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha' },
        },
        { id: 'c2', nome: 'navegador_ler', argumentos: {} },
        { id: 'c3', nome: 'tela_ver', argumentos: {} },
      ],
      'ler',
      { url: 'https://homolog.x', texto: 'tudo certo', valor: SENHA },
    )
    pede('entre no homolog')
    await aprovaTudo()
    const fim = JSON.stringify(vistos.at(-1)?.turnos)
    expect(fim).not.toContain(SENHA)
    expect(fim).not.toContain('iVBORw0KGgo=')
    expect(fim).toContain('I did not take the picture')
    expect(ordens.filter((o) => o.tipo === 'tela')).toHaveLength(0)
  })

  test("after using the password, another tool's error does not return it to the agent", async () => {
    const { pede, vistos, aprovaTudo } = prepara(
      [
        {
          id: 'c1',
          nome: 'cofre_digitar',
          argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha' },
        },
        { id: 'c2', nome: 'tela_clicar', argumentos: { x: 10, y: 10 } },
      ],
      'ler',
      { url: 'https://homolog.x', texto: 'tudo certo' },
      `a tela travou com o campo mostrando ${SENHA}`,
    )
    pede('entre no homolog')
    await aprovaTudo()
    const fim = JSON.stringify(vistos.at(-1)?.turnos)
    expect(fim).toContain('a tela travou')
    expect(fim).not.toContain(SENHA)
  })
})
