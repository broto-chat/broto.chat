/**
 * Habilidades por link do GitHub: leitura do link, busca dos SKILL.md (GitHub falso, sem rede),
 * prévia que marca o que já existe e importação só do que a pessoa escolheu.
 */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { TabelaAnexos } from '@broto/db/anexosDaHabilidade'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { criaCifra } from './cifra'
import { achaSkills, arquivosDoGithub, comTokenSePreciso, leLinkDoGithub } from './skillsDoGithub'

setDefaultTimeout(30_000)

const skill = (nome: string, descricao = 'Faz algo') =>
  `---\nname: ${nome}\ndescription: "${descricao}"\n---\n\n# ${nome}\n\nPasso 1. Passo 2.\n`

const pedidos: string[] = []
const comToken: string[] = []
const falso = (async (url: string | URL | Request, init?: RequestInit) => {
  const u = String(url)
  pedidos.push(u)
  const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status })
  const autorizado =
    (init?.headers as Record<string, string> | undefined)?.authorization === 'Bearer ghp_time'
  if (autorizado) comToken.push(u)
  if (u.includes('/time/privado')) {
    if (!autorizado) return json({ message: 'Not Found' }, 404)
    if (u === 'https://api.github.com/repos/time/privado') return json({ default_branch: 'main' })
    if (u.endsWith('/git/trees/main?recursive=1'))
      return json({ tree: [{ path: 'skills/segredo/SKILL.md', type: 'blob' }] })
    if (u.endsWith('/main/skills/segredo/SKILL.md')) return new Response(skill('segredo'))
  }
  if (u === 'https://api.github.com/repos/time/skills') return json({ default_branch: 'principal' })
  if (u === 'https://api.github.com/repos/time/skills/git/trees/principal?recursive=1')
    return json({
      tree: [
        { path: 'README.md', type: 'blob' },
        { path: 'skills/revisar-pr/SKILL.md', type: 'blob' },
        { path: 'skills/revisar-pr/scripts/checa.sh', type: 'blob', size: 20 },
        { path: 'skills/revisar-pr/logo.png', type: 'blob', size: 900 },
        { path: 'skills/escrever-adr/SKILL.md', type: 'blob' },
        { path: 'skills/quebrada/SKILL.md', type: 'blob' },
        { path: 'outras/fora/SKILL.md', type: 'blob' },
        { path: 'skills', type: 'tree' },
      ],
    })
  if (u.endsWith('/principal/skills/revisar-pr/SKILL.md'))
    return new Response(skill('revisar-pr', 'Revisa PRs'))
  if (u.endsWith('/principal/skills/revisar-pr/scripts/checa.sh')) return new Response('gh pr diff "$1"')
  if (u.endsWith('/principal/skills/escrever-adr/SKILL.md')) return new Response(skill('escrever-adr'))
  if (u.endsWith('/principal/skills/quebrada/SKILL.md')) return new Response('---\nname: quebrada\n---\n')
  if (u.endsWith('/principal/outras/fora/SKILL.md')) return new Response(skill('fora'))
  if (u.endsWith('/v2/unica/SKILL.md')) return new Response(skill('unica'))
  return json({ message: 'Not Found' }, 404)
}) as typeof fetch

describe('GitHub link', () => {
  test('repository, folder, file and the raw link', () => {
    expect(leLinkDoGithub('https://github.com/time/skills')).toEqual({
      dono: 'time',
      repo: 'skills',
      ref: '',
      caminho: '',
    })
    expect(leLinkDoGithub('github.com/time/skills.git')?.repo).toBe('skills')
    expect(leLinkDoGithub('https://github.com/time/skills/tree/main/skills/revisar-pr')).toEqual({
      dono: 'time',
      repo: 'skills',
      ref: 'main',
      caminho: 'skills/revisar-pr',
    })
    expect(leLinkDoGithub('https://raw.githubusercontent.com/time/skills/v2/unica/SKILL.md')?.caminho).toBe(
      'unica/SKILL.md',
    )
  })

  test('refuses what is not GitHub or leaves the repository', () => {
    expect(leLinkDoGithub('https://gitlab.com/time/skills')).toBeNull()
    expect(leLinkDoGithub('https://github.com.evil.com/time/skills')).toBeNull()
    expect(leLinkDoGithub('https://github.com/time')).toBeNull()
    expect(leLinkDoGithub('https://github.com/time/skills/issues')).toBeNull()
    expect(leLinkDoGithub('https://github.com/time/skills/tree/main/a%2F..%2F..%2Fx')).toBeNull()
    expect(leLinkDoGithub('não é link')).toBeNull()
  })

  test('finds the SKILL.md files in the folder, reads each one and separates what failed', async () => {
    const a = await achaSkills({ dono: 'time', repo: 'skills', ref: '', caminho: 'skills' }, falso)
    expect(a.skills.map((s) => s.nome)).toEqual(['escrever-adr', 'revisar-pr'])
    expect(a.skills[1]?.anexos).toEqual([{ caminho: 'scripts/checa.sh', conteudo: 'gh pr diff "$1"' }])
    expect(a.skills[0]?.anexos).toEqual([])
    expect(a.falhas.map((f) => f.caminho)).toEqual(['skills/quebrada/SKILL.md'])
    expect(pedidos.some((p) => p.endsWith('logo.png'))).toBe(false)
    expect(a.fonte).toBe('github.com/time/skills/skills')
    expect(pedidos.every((p) => /^https:\/\/(api\.github\.com|raw\.githubusercontent\.com)\//.test(p))).toBe(
      true,
    )
  })

  test('a link to the file brings only that file', async () => {
    const a = await achaSkills({ dono: 'time', repo: 'skills', ref: 'v2', caminho: 'unica/SKILL.md' }, falso)
    expect(a.skills.map((s) => s.nome)).toEqual(['unica'])
  })
})

describe('GitHub quota', () => {
  const tree = {
    tree: [1, 2, 3, 4].map((n) => ({ path: `.claude/agents/a${n}.md`, type: 'blob' })),
  }
  const link = { dono: 'time', repo: 'x', ref: 'main', caminho: '' }
  const todos = () => true

  test('when the quota runs out midway, it stops asking and returns what it read', async () => {
    const pedidosCru: string[] = []
    const busca = (async (url: string | URL | Request) => {
      const u = String(url)
      if (u.includes('/git/trees/')) return new Response(JSON.stringify(tree))
      pedidosCru.push(u)
      return pedidosCru.length <= 2 ? new Response('oi') : new Response('', { status: 429 })
    }) as typeof fetch
    const r = await arquivosDoGithub(link, todos, 100, busca)
    expect(r.arquivos).toHaveLength(2)
    expect(r.falhas).toHaveLength(1)
    expect(r.cota).toBe(true)
    expect(pedidosCru).toHaveLength(3)
  })

  test('without reading anything, the quota error bubbles up', async () => {
    const busca = (async (url: string | URL | Request) =>
      String(url).includes('/git/trees/')
        ? new Response(JSON.stringify(tree))
        : new Response('', { status: 403 })) as typeof fetch
    await expect(arquivosDoGithub(link, todos, 100, busca)).rejects.toThrow('limiting')
  })
})

describe('private repository', () => {
  test('without a token it finds nothing; with the team token it reads, and only asks for the token when needed', async () => {
    const link = leLinkDoGithub('github.com/time/privado') as NonNullable<ReturnType<typeof leLinkDoGithub>>
    await expect(achaSkills(link, falso)).rejects.toThrow('connect the GitHub app to the team')
    let pediu = 0
    const token = async () => {
      pediu++
      return 'ghp_time'
    }
    const r = await comTokenSePreciso((t) => achaSkills(link, falso, t), token)
    expect(r.comAppDoGithub).toBe(true)
    expect(r.skills.map((s) => s.nome)).toEqual(['segredo'])
    const publico = leLinkDoGithub('github.com/time/skills') as NonNullable<ReturnType<typeof leLinkDoGithub>>
    const p = await comTokenSePreciso((t) => achaSkills(publico, falso, t), token)
    expect(p.comAppDoGithub).toBe(false)
    expect(pediu).toBe(1)
    await expect(
      comTokenSePreciso(
        (t) => achaSkills(link, falso, t),
        async () => null,
      ),
    ).rejects.toThrow('connect the GitHub app')
  })
})

describe('routes', () => {
  const dir = pastaTemporaria('broto-skills-github-')
  let app: ReturnType<typeof criaApp>
  let cifra: Awaited<ReturnType<typeof criaCifra>>
  const banco = new Banco()
  beforeAll(async () => {
    cifra = await criaCifra('s'.repeat(32))
    app = criaApp({
      config: config({
        DATA_DIR: dir,
        OLLAMA_URL: 'http://127.0.0.1:1',
        CADASTRO_ABERTO: 'true',
        LIMITE_TENTATIVAS: '1000',
      }),
      db: banco,
      cifra,
      buscaGithub: falso,
    })
  })
  afterAll(() => {
    app.encerra()
    rmSync(dir, { recursive: true, force: true })
  })

  interface Resposta {
    status: number
    dados: {
      workspaces: { id: string }[]
      skills: { caminho: string; nome: string; existe: boolean }[]
      criadas: { nome: string }[]
      puladas: { nome: string }[]
      erro: string
    }
  }
  let cookie = ''
  const chama = async (metodo: string, caminho: string, corpo?: unknown): Promise<Resposta> => {
    const r = await app.app.request(`http://localhost${caminho}`, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo !== undefined ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    return { status: r.status, dados: (await r.json().catch(() => ({}))) as Resposta['dados'] }
  }

  test('preview marks what already exists; imports only the chosen ones and skips duplicates', async () => {
    const ws = (
      await chama('POST', '/api/account/signup', {
        nome: 'Dono',
        email: 'd@x.dev',
        senha: 'senha-bem-longa-1',
      })
    ).dados.workspaces[0]?.id
    const base = `/api/w/${ws}/skills`
    expect((await chama('POST', `${base}/import`, { texto: skill('revisar-pr') })).status).toBe(201)

    const url = 'https://github.com/time/skills/tree/principal/skills'
    const p = await chama('POST', `${base}/github/preview`, { url })
    expect(p.status).toBe(200)
    expect(p.dados.skills.map((s) => [s.nome, (s as unknown as { anexos: number }).anexos])).toEqual([
      ['escrever-adr', 0],
      ['revisar-pr', 1],
    ])
    expect(p.dados.skills.map((s) => [s.nome, s.existe])).toEqual([
      ['escrever-adr', false],
      ['revisar-pr', true],
    ])

    const i = await chama('POST', `${base}/github/import`, {
      url,
      caminhos: ['skills/escrever-adr/SKILL.md', 'skills/revisar-pr/SKILL.md'],
    })
    expect(i.status).toBe(201)
    expect(i.dados.criadas.map((h) => h.nome)).toEqual(['escrever-adr'])
    expect(i.dados.puladas.map((h) => h.nome)).toEqual(['revisar-pr'])
    const manual = banco.habilidadePorNome(ws as string, 'revisar-pr')
    expect((await chama('DELETE', `${base}/${manual?.id}`)).status).toBe(200)
    const outra = await chama('POST', `${base}/github/import`, {
      url,
      caminhos: ['skills/revisar-pr/SKILL.md'],
    })
    expect(outra.status).toBe(201)
    const comAnexo = banco.habilidadePorNome(ws as string, 'revisar-pr')
    expect(new TabelaAnexos(banco).lista(comAnexo?.id ?? '')).toEqual([
      { caminho: 'scripts/checa.sh', conteudo: 'gh pr diff "$1"' },
    ])

    const ruim = await chama('POST', `${base}/github/preview`, { url: 'https://exemplo.com/time/skills' })
    expect(ruim.status).toBe(400)
    const sumiu = await chama('POST', `${base}/github/preview`, { url: 'https://github.com/time/nada' })
    expect(sumiu.status).toBe(502)

    const privado = 'https://github.com/time/privado'
    const semApp = await chama('POST', `${base}/github/preview`, { url: privado })
    expect(semApp.status).toBe(502)
    expect(semApp.dados.erro).toContain('ligue o app do GitHub ao time')
    const c = banco.criaConexao({
      workspaceId: ws as string,
      app: 'github',
      nome: 'GitHub',
      slug: 'gh',
      transporte: 'http',
      url: 'https://api.githubcopilot.com/mcp/',
      args: [],
      autenticacao: 'token',
    })
    banco.atualizaConexao(c.id, { estado: 'connected' })
    banco.guardaSegredo(ws as string, `conexao:${c.id}:token`, await cifra.cifra('ghp_time'))
    const comApp = await chama('POST', `${base}/github/preview`, { url: privado })
    expect(comApp.status).toBe(200)
    expect(comApp.dados.skills.map((s) => s.nome)).toEqual(['segredo'])
    expect((comApp.dados as unknown as { comAppDoGithub: boolean }).comAppDoGithub).toBe(true)
  })
})
