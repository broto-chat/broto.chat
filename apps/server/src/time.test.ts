/**
 * Trazer e levar o time (ADR 0099): prévia sem gravar, importar, importar de novo sem duplicar,
 * nada do que já existia é mudado, e o time exportado volta igual em outro workspace.
 */

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { TabelaAnexos } from '@broto/db/anexosDaHabilidade'
import type { TeamPackage, TeamPlanItem } from '@broto/tipos'
import { temporaryFolder } from '@broto/tipos/temporary'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = temporaryFolder('broto-time-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
let app: ReturnType<typeof criaApp>
const banco = new Banco()

beforeAll(async () => {
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('x'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

function sessao() {
  let cookie = ''
  return async <T>(
    metodo: string,
    caminho: string,
    corpo?: unknown,
  ): Promise<{ status: number; dados: T }> => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    return { status: r.status, dados: (await r.json().catch(() => null)) as T }
  }
}

async function cadastra(email: string) {
  const pede = sessao()
  const r = await pede<{ workspaces: { id: string }[] }>('POST', '/api/account/signup', {
    nome: 'Ana',
    email,
    senha: '12345678',
  })
  return { pede, ws: r.dados.workspaces[0]?.id as string }
}

/** Um pacote como o que outro gerenciador exporta, com nomes inventados. */
const bundle = {
  format: 'exemplo.bundle',
  version: 1,
  source: { app: 'exemplo', ref: 'org-1', name: 'Time de teste' },
  agents: [
    {
      key: 'a1',
      name: 'Paula',
      handle: 'paula',
      role: 'PM',
      instructions: 'Coordinate. PRs go to @qa. Key: token=abc12345678 end.',
      model: 'auto',
      appearance: { color: 'teal' },
      skills: ['s1'],
    },
    {
      key: 'a2',
      name: 'Quirino',
      handle: 'qa',
      role: 'QA',
      instructions: 'Teste tudo.',
      model: 'auto',
      appearance: {},
      skills: [],
    },
  ],
  skills: [
    {
      key: 's1',
      markdown: '---\nname: fluxo-de-pr\ndescription: Como abrir PR\n---\n# Fluxo de PR\nAbra pequeno.',
    },
  ],
  channels: [
    {
      key: 'c1',
      name: 'tarefas',
      topic: 'Backlog',
      agents: [
        { key: 'a1', autoReply: true },
        { key: 'a2', autoReply: false },
      ],
    },
    { key: 'c2', name: 'general', topic: '', agents: [{ key: 'a2', autoReply: true }] },
  ],
  routines: [
    {
      key: 'r1',
      name: 'Bom dia',
      agent: 'a1',
      prompt: 'Resuma e chame @qa',
      channel: 'c1',
      trigger: { cron: '0 9 * * 1-5', timezone: null },
    },
    {
      key: 'r2',
      name: 'Sem canal',
      agent: 'a2',
      prompt: 'Veja PRs',
      channel: null,
      trigger: { rule: { freq: 'hourly', interval: 2 } },
      paused: true,
    },
  ],
  notes: [
    {
      key: 'n1',
      agent: null,
      kind: 'fact',
      title: 'Concorrentes',
      content: 'Product reference list.',
    },
    {
      key: 'n2',
      agent: 'a2',
      kind: 'decision',
      title: 'Testes',
      content: 'Sempre rodar o e2e antes do merge.',
    },
  ],
  todo: [],
  leftOut: [],
}

type Previa = { itens: TeamPlanItem[]; deFora: unknown[]; de: string }
const porChave = (itens: TeamPlanItem[]) => Object.fromEntries(itens.map((i) => [`${i.tipo}:${i.chave}`, i]))

describe('bringing a team from another manager', () => {
  test('the preview says what each item becomes and records nothing', async () => {
    const { pede, ws } = await cadastra('previa@ex.com')
    const antes = banco.agentes(ws).length
    const r = await pede<Previa>('POST', `/api/w/${ws}/team/preview`, { arquivo: bundle })
    expect(r.status).toBe(200)
    expect(r.dados.de).toBe('bundle')
    const i = porChave(r.dados.itens)
    expect(i['habilidade:s1']).toMatchObject({ acao: 'criar', rotulo: '/fluxo-de-pr' })
    expect(i['agente:a1']).toMatchObject({ acao: 'criar', segredoOculto: true })
    expect(i['canal:c1']).toMatchObject({ acao: 'criar' })
    // #general de lá é o #geral daqui, que já existe: os agentes só entram nele
    expect(i['canal:c2']).toMatchObject({ acao: 'atualizar', adotado: true })
    expect(i['rotina:r1']).toMatchObject({ acao: 'criar', desligada: true })
    expect(banco.agentes(ws).length).toBe(antes)
  })

  test('importing creates everything linked together, with mentions by name and routines off', async () => {
    const { pede, ws } = await cadastra('importa@ex.com')
    const r = await pede<{ itens: TeamPlanItem[] }>('POST', `/api/w/${ws}/team/import`, { arquivo: bundle })
    expect(r.status).toBe(200)
    expect(r.dados.itens.filter((i) => i.acao === 'pular')).toEqual([])
    const paula = banco.agentePorNome(ws, 'Paula')
    const quirino = banco.agentePorNome(ws, 'Quirino')
    expect(paula?.instrucoes).toBe('Coordinate. PRs go to @Quirino. Key: token=[oculto] end.')
    expect(paula?.cor).toBe('turquoise')
    const h = banco.habilidadePorNome(ws, 'fluxo-de-pr')
    expect(h?.agenteId).toBe(paula?.id)
    const tarefas = banco.canais(ws).find((c) => c.nome === 'tarefas')
    expect(tarefas?.respostas).toEqual({ [paula?.id as string]: 'sempre' })
    expect(
      banco
        .participantes(tarefas?.id as string)
        .filter((p) => p.tipo === 'agent')
        .map((p) => p.id)
        .sort(),
    ).toEqual([paula?.id as string, quirino?.id as string].sort())
    const rotinas = banco.rotinas(ws)
    expect(rotinas.map((x) => [x.nome, x.quando, x.ativa, x.conversaId === tarefas?.id])).toEqual([
      ['Bom dia', '0 9 * * 1-5', false, true],
      ['Sem canal', '0 */2 * * *', false, false],
    ])
    expect(rotinas[0]?.instrucao).toBe('Resuma e chame @Quirino')
    expect(banco.memorias(quirino?.id as string).map((m) => m.texto)).toEqual([
      'Testes: Sempre rodar o e2e antes do merge.',
    ])
    expect(banco.paginaPorSlug(ws, 'concorrentes')?.titulo).toBe('Concorrentes')
  })

  test('importing again does not duplicate: equal stays equal, what changed at the source is updated', async () => {
    const { pede, ws } = await cadastra('denovo@ex.com')
    await pede('POST', `/api/w/${ws}/team/import`, { arquivo: bundle })
    const n = banco.agentes(ws).length
    const de2 = await pede<{ itens: TeamPlanItem[] }>('POST', `/api/w/${ws}/team/import`, {
      arquivo: bundle,
    })
    expect(new Set(de2.dados.itens.map((i) => i.acao))).toEqual(new Set(['igual']))
    expect(banco.agentes(ws).length).toBe(n)
    // a pessoa ligou uma rotina; a origem mudou as instruções da Paula
    const r1 = banco.rotinas(ws).find((x) => x.nome === 'Bom dia')
    banco.atualizaRotina(r1?.id as string, { ativa: true })
    const mudou = structuredClone(bundle)
    ;(mudou.agents[0] as { instructions: string }).instructions = 'Coordinate the whole team.'
    const de3 = await pede<{ itens: TeamPlanItem[] }>('POST', `/api/w/${ws}/team/import`, { arquivo: mudou })
    expect(porChave(de3.dados.itens)['agente:a1']?.acao).toBe('atualizar')
    expect(banco.agentePorNome(ws, 'Paula')?.instrucoes).toBe('Coordinate the whole team.')
    expect(banco.rotina(r1?.id as string)?.ativa).toBe(true)
  })

  test('an agent with the same name that already exists here is not touched: the imported one gets another name', async () => {
    const { pede, ws } = await cadastra('nome@ex.com')
    await pede('POST', `/api/w/${ws}/agents`, { nome: 'Paula', instrucoes: 'A minha Paula.' })
    const r = await pede<{ itens: TeamPlanItem[] }>('POST', `/api/w/${ws}/team/import`, { arquivo: bundle })
    expect(porChave(r.dados.itens)['agente:a1']).toMatchObject({ acao: 'criar', renomeado: 'Paula 2' })
    expect(banco.agentePorNome(ws, 'Paula')?.instrucoes).toBe('A minha Paula.')
    expect(banco.agentePorNome(ws, 'Paula 2')).not.toBeNull()
  })

  test('choosing only some: routine of the agent left out does not come', async () => {
    const { pede, ws } = await cadastra('escolha@ex.com')
    const r = await pede<{ itens: TeamPlanItem[] }>('POST', `/api/w/${ws}/team/import`, {
      arquivo: bundle,
      escolha: ['agente:a1', 'rotina:r1', 'rotina:r2', 'canal:c1'],
    })
    const i = porChave(r.dados.itens)
    expect(i['rotina:r2']).toMatchObject({ acao: 'pular', motivo: 'agente_fora' })
    expect(i['rotina:r1']?.acao).toBe('criar')
    expect(banco.agentePorNome(ws, 'Quirino')).toBeNull()
  })

  test('the team CLAUDE.md arrives as an always-in-context rule', async () => {
    const { pede, ws } = await cadastra('regras@ex.com')
    const pacote: TeamPackage = {
      formato: 'broto.time',
      versao: 1,
      origem: { app: 'claude-code', ref: 'github.com/time/app', nome: 'time/app' },
      agentes: [],
      habilidades: [],
      canais: [],
      rotinas: [],
      memorias: [
        {
          chave: 'CLAUDE.md',
          agente: null,
          titulo: 'Projeto time/app',
          texto: 'Commit sem IA.',
          sempre: true,
        },
      ],
      deFora: [],
    }
    const r = await pede('POST', `/api/w/${ws}/team/import`, { arquivo: pacote })
    expect(r.status).toBe(200)
    const regra = banco.paginas(ws).find((n) => n.titulo === 'Projeto time/app')
    expect(regra?.sempre).toBe(true)
    expect(regra?.corpo).toContain('Commit sem IA.')
  })

  test('skill with attachments goes and comes back with them', async () => {
    const um = await cadastra('anexos@ex.com')
    const pacote: TeamPackage = {
      formato: 'broto.time',
      versao: 1,
      origem: { app: 'claude-code', ref: 'github.com/time/app', nome: 'time/app' },
      agentes: [],
      habilidades: [
        {
          chave: '.claude/skills/deploy/SKILL.md',
          markdown: '---\nname: deploy\ndescription: Sobe\n---\n\nRode scripts/sobe.sh.',
          anexos: [
            { caminho: 'scripts/sobe.sh', conteudo: 'echo sobe' },
            { caminho: 'logo.png', conteudo: 'png' },
          ],
        },
      ],
      canais: [],
      rotinas: [],
      memorias: [],
      deFora: [],
    }
    const previa = await um.pede<{ itens: TeamPlanItem[] }>('POST', `/api/w/${um.ws}/team/preview`, {
      arquivo: pacote,
    })
    expect(previa.dados.itens[0]?.rotulo).toBe('/deploy (+1 arquivos)')
    await um.pede('POST', `/api/w/${um.ws}/team/import`, { arquivo: pacote })
    const ex = await um.pede<TeamPackage>('GET', `/api/w/${um.ws}/team/export`)
    const deploy = ex.dados.habilidades.find((h) => h.markdown.includes('name: deploy'))
    expect(deploy?.anexos).toEqual([{ caminho: 'scripts/sobe.sh', conteudo: 'echo sobe' }])
    const outro = await cadastra('anexos-volta@ex.com')
    await outro.pede('POST', `/api/w/${outro.ws}/team/import`, { arquivo: ex.dados })
    const h = banco.habilidadePorNome(outro.ws, 'deploy')
    expect(new TabelaAnexos(banco).lista(h?.id ?? '')).toEqual([
      { caminho: 'scripts/sobe.sh', conteudo: 'echo sobe' },
    ])
  })

  test('subagent arrives with the accesses and the model from there', async () => {
    const { pede, ws } = await cadastra('subagente@ex.com')
    const pacote: TeamPackage = {
      formato: 'broto.time',
      versao: 1,
      origem: { app: 'claude-code', ref: 'github.com/time/app', nome: 'time/app' },
      agentes: [
        {
          chave: '.claude/agents/revisor.md',
          nome: 'Revisor',
          funcao: 'Revisa PRs',
          instrucoes: 'Revise.',
          habilidades: [],
          acessos: { comandos: 'nenhum', arquivos: 'ler', web: 'nenhum', gestao: 'escrever' },
          modelo: 'opus',
        },
      ],
      habilidades: [],
      canais: [],
      rotinas: [],
      memorias: [],
      deFora: [],
    }
    const r = await pede('POST', `/api/w/${ws}/team/import`, {
      arquivo: pacote,
      cerebro: { provedor: 'claude-code', modelo: 'default' },
    })
    expect(r.status).toBe(200)
    const revisor = banco.agentePorNome(ws, 'Revisor')
    expect(revisor?.acessos).toMatchObject({ comandos: 'nenhum', arquivos: 'ler', web: 'nenhum' })
    expect(revisor?.acessos.gestao).not.toBe('escrever')
    expect(revisor?.modelo).toBe('opus')
  })

  test('file that is not a team returns 400', async () => {
    const { pede, ws } = await cadastra('ruim@ex.com')
    expect((await pede('POST', `/api/w/${ws}/team/preview`, { arquivo: { qualquer: 1 } })).status).toBe(400)
  })
})

describe('taking the team', () => {
  test('the exported team comes back equal in another workspace and carries no secret or conversation', async () => {
    const um = await cadastra('ida@ex.com')
    await um.pede('POST', `/api/w/${um.ws}/team/import`, { arquivo: bundle })
    const ex = await um.pede<TeamPackage>('GET', `/api/w/${um.ws}/team/export`)
    expect(ex.status).toBe(200)
    expect(ex.dados.formato).toBe('broto.time')
    expect(ex.dados.agentes.map((a) => a.nome).sort()).toEqual(
      ['Paula', 'Quirino', 'Seiva'].filter((n) => ex.dados.agentes.some((a) => a.nome === n)).sort(),
    )
    expect(JSON.stringify(ex.dados)).not.toMatch(/mensagens|cofre|senha/)
    const outro = await cadastra('volta@ex.com')
    const r = await outro.pede<{ itens: TeamPlanItem[] }>('POST', `/api/w/${outro.ws}/team/import`, {
      arquivo: ex.dados,
    })
    expect(r.status).toBe(200)
    expect(banco.agentePorNome(outro.ws, 'Paula')?.instrucoes).toBe(
      'Coordinate. PRs go to @Quirino. Key: token=[oculto] end.',
    )
    expect(
      banco
        .rotinas(outro.ws)
        .map((x) => x.quando)
        .sort(),
    ).toEqual(['0 */2 * * *', '0 9 * * 1-5'])
    expect(banco.habilidadePorNome(outro.ws, 'fluxo-de-pr')).not.toBeNull()
  })
})
