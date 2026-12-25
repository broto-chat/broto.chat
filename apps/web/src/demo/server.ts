import {
  ALL_PERMISSIONS,
  cost,
  legacyPath,
  limitOf,
  type Meeting,
  type MeetingSnippet,
  monthStart,
  PROVIDERS,
  type Routine,
  type Run,
  TOOL_GROUPS,
  usageSumByPerson,
} from '@broto/types'
import { next } from '@broto/types/cron'
import { agent, conversationForList, createMessage, createRun, direct, setState } from './criadores'
import { AREAS } from './routes/index'
import { pushRoutes as rotasPush } from './routes/push'
import { anda, closeDemoDelegation, enqueue, finish, save } from './run'
import { seedConversations } from './seed/conversations'
import { seedKnowledge } from './seed/knowledge'
import { seedProduct } from './seed/product'
import { seedTeam } from './seed/teamPackage'
import { seedWork } from './seed/work'
import {
  agents,
  approvals,
  connections,
  continuations,
  conversations,
  DAY,
  type DPerson,
  demoCode,
  demoMeetings,
  demoMembers,
  demoProposals,
  demoSessions,
  demoSnippets,
  departments,
  eu,
  HOUR,
  invites,
  MIN,
  machines,
  newId,
  notify,
  now,
  queues,
  RequestError,
  routines,
  runs,
  skills,
  stopped,
  teamRoles,
  wait,
  ws,
} from './state'

let signedIn = typeof location === 'undefined' || !new URLSearchParams(location.search).has('saiu')

{
  const start = now() - DAY - 3 * HOUR
  const r: Meeting = {
    id: 'reuniao-1',
    workspaceId: ws.id,
    pessoaId: eu.id,
    titulo: 'Launch planning',
    notasInicio: '',
    serie: null,
    inicio: start,
    fim: start + 32 * 60_000,
    estado: 'ready',
    notas: '- launch date\n- who writes the announcement',
    resumo:
      "Alignment on the date and tasks for the launch of the new version.\n\n### Date\n- Launch date: Thursday, 10am, after Wednesday's review.\n  - If the review slips, it moves to the following Monday.\n\n### Announcement\n- Who writes the announcement: Seiva, from the release notes.\n  - Short text on the blog and in the #general channel.\n\n### Decisions\n- The launch does not wait for the mobile app.\n\n### Next steps\n- [ ] Seiva: announcement draft (Wednesday)\n- [ ] Beto: final review of the release (Wednesday)\n- [ ] You: approve the text (Thursday, 9am)",
    modelo: 'general',
    erro: null,
    evento: {
      id: 'demo-lancamento',
      provedor: 'google',
      link: 'https://meet.google.com/abc-defg-hij',
      participantes: [
        { nome: 'You', email: 'voce@exemplo.com' },
        { nome: 'Beto', email: 'beto@exemplo.com' },
        { nome: 'Carla', email: 'carla@exemplo.com' },
      ],
    },
    criadaEm: start,
  }
  demoMeetings.push(r)
  const utterances: [MeetingSnippet['quem'], number, string][] = [
    [
      'eu',
      4,
      'Good morning, everyone. Today the idea is to settle the launch date and who writes the announcement.',
    ],
    ['outros', 11, 'Given the review, Thursday at ten works, if we review on Wednesday.'],
    ['outros', 19, 'And if the review slips, it moves to the following Monday.'],
    ['eu', 27, 'Settled. Does the mobile app go along with it?'],
    ['outros', 33, 'No, the launch does not wait for mobile, it comes later.'],
    [
      'eu',
      41,
      'Agreed. Seiva drafts the announcement from the release notes and I approve it early Thursday.',
    ],
  ]
  for (const [who, s, text] of utterances)
    demoSnippets.push({
      id: `t-${s}`,
      reuniaoId: r.id,
      quem: who,
      inicioMs: s * 1000,
      fimMs: s * 1000 + 6000,
      texto: text,
    })
}

function seed() {
  const s1 = seedTeam()
  seedKnowledge(s1)
  const s3 = seedConversations(s1)
  const s4 = seedProduct({ ...s1, ...s3 })
  seedWork({ ...s1, ...s3, ...s4 })
}

seed()

function fireExpiredRoutines() {
  for (const r of routines) {
    if (!r.ativa || !r.proximaEm || r.proximaEm > now()) continue
    fireRoutine(r)
  }
}
setInterval(fireExpiredRoutines, 5000)

export function fireRoutine(r: Routine, manual = false) {
  const a = agent(r.agenteId)
  if (!a) return
  const conversationId = r.conversaId ?? direct(a).id
  const e = createRun({
    agenteId: a.id,
    pedido: `Scheduled routine: ${r.instrucao}`,
    titulo: r.nome,
    conversaId: conversationId,
    rotinaId: r.id,
  })
  r.ultimaEm = now()
  if (r.quando === 'once') {
    if (!manual) {
      r.ativa = false
      r.proximaEm = null
    }
    const returnWithOwnResponse = /caio|contrato|contract/i.test(r.instrucao)
    if (returnWithOwnResponse) {
      e.rotinaId = null
      e.pedido = 'Scheduled routine: check the contract'
    }
  } else if (!manual) r.proximaEm = next(r.quando, now() + MIN, ws.ajustes.fuso)
  notify({ tipo: 'rotina', rotina: r })
  notify({ tipo: 'execucao', execucao: e })
  if (/caio|contrato|contract/i.test(r.instrucao)) {
    queues.set(
      a.id,
      (queues.get(a.id) ?? Promise.resolve()).then(async () => {
        save(e, { estado: 'running' })
        setState(a, 'thinking', r.nome)
        await wait(1200)
        if (!(await anda(e, a, ["Read Caio's messages in #general"]))) return
        finish(
          e,
          a,
          'I am back, as agreed: Caio has not answered about the contract yet. Want me to send him a reminder in #general?',
          [],
        )
        r.ultimoEstado = 'ready'
        notify({ tipo: 'rotina', rotina: r })
      }),
    )
    return
  }
  enqueue(e)
}

type Body = Record<string, unknown>

export interface RequestRecord {
  metodo: string
  partes: string[]
  busca: URLSearchParams
  corpo: Body
}

export type ResponseRecord = [number, unknown]

export type Area = (p: RequestRecord) => ResponseRecord | undefined

export const ensure = <T>(x: T | null | undefined, msg = 'Not found.'): T => {
  if (x === null || x === undefined) throw new RequestError(404, msg)
  return x
}

export function panel() {
  return {
    workspace: ws,
    cargo: eu.cargo,
    permissoes: ALL_PERMISSIONS,
    escopo: 'tudo' as const,
    membros: demoMembers(),
    setores: [...departments].sort((a, b) => a.ordem - b.ordem),
    cargosTime: teamRoles,
    meuUso: personUsage(eu.id),
    agentes: agents.filter((a) => !a.arquivado),
    conversas: conversations
      .map(conversationForList)
      .sort((a, b) => a.tipo.localeCompare(b.tipo) || a.nome.localeCompare(b.nome)),
    aprovacoes: approvals.filter((a) => a.estado === 'pending'),
    propostas: demoProposals.filter((x) => x.estado === 'open'),
    habilidades: skills
      .filter((h) => h.estado !== 'proposed')
      .sort((a, b) => b.usos - a.usos || a.titulo.localeCompare(b.titulo)),
    conexoes: connections,
    provedores: PROVIDERS,
    grupos: TOOL_GROUPS,
    maquinas: machines,
  }
}

export function demoPrice(agentId: string, input: number, output: number) {
  const a = agent(agentId)
  return a ? (cost(a.provedor, a.modelo, input, output, ws.ajustes.precos) ?? 0) : 0
}

export function demoOwner(agentId: string) {
  return agent(agentId)?.responsavelId ?? null
}

export function personUsage(personId: string) {
  const m = demoMembers().find((x) => x.id === personId)
  const since = monthStart()
  const u = usageSumByPerson(
    runs.filter((e) => e.criadoEm >= since),
    demoPrice,
    demoOwner,
  ).find((x) => x.pessoaId === personId)
  const limit = m ? limitOf(m, ws.ajustes.limites) : { valor: null, origem: 'padrao' as const }
  return {
    gasto: u?.gasto ?? 0,
    pedidos: u?.pedidos ?? 0,
    limite: limit.valor,
    origem: limit.origem,
    noLimite: ws.ajustes.limites.noLimite,
  }
}

export function account() {
  if (!signedIn) return { pessoa: null, primeiroAcesso: false }
  const { cargo: _, ...pessoa } = eu
  return { pessoa, workspaces: [{ ...ws, cargo: eu.cargo }] }
}

function stoppedLine(e: Run, agentName: string) {
  if (!e.conversaId) return
  const m = createMessage({
    conversaId: e.conversaId,
    threadId: e.threadId,
    autorTipo: 'system',
    autorId: null,
    texto: `${eu.nome} stopped ${agentName}.`,
    partes: [{ tipo: 'stopped', runId: e.id, agentId: e.agenteId, personId: eu.id, askerId: eu.id }],
    execucaoId: e.id,
  })
  notify({ tipo: 'mensagem', conversaId: e.conversaId, mensagem: m })
}

export function stop(e: Run, byPerson = false) {
  if (['ready', 'failed', 'stopped'].includes(e.estado)) return e
  stopped.add(e.id)
  save(e, { estado: 'stopped' })
  closeDemoDelegation(e, 'canceled', 'a person stopped the work')
  for (const approval of approvals) {
    if (approval.execucaoId === e.id && approval.estado === 'pending') {
      Object.assign(approval, { estado: 'declined', decididaEm: now() })
      notify({ tipo: 'aprovacao', aprovacao: approval })
    }
  }
  const a = agent(e.agenteId)
  if (a) setState(a, 'idle')
  continuations.delete(e.id)
  if (byPerson) stoppedLine(e, a?.nome ?? '')
  return e
}

const demoUpdate = {
  modo: 'vps' as const,
  atual: '0.2.0',
  nova: {
    versao: '0.3.0',
    notas:
      "## What's new\n- Integrations: outside apps write in channels\n- Agents talk and ask with options\n- Claude accounts by login, with rotation",
    endereco: 'https://github.com/broto-chat/broto.chat/releases',
    publicadaEm: null,
  },
  procurouEm: Date.now() - 40 * 60_000,
  erro: null,
  automatica: true,
  podeAplicar: true,
  comando: null,
  atualizandoDesde: null,
  resultado: null,
}

function handle(p: RequestRecord): [number, unknown] {
  const [r0, r1, r2] = p.partes
  const b = p.corpo
  const m = p.metodo

  if (r0 === 'health') return [200, { ok: true, versao: 'demo' }]
  if (r0 === 'push') {
    const r = rotasPush(p)
    if (r) return r
  }
  if (r0 === 'servidor' && r1 === 'atualizacao') {
    if (r2 === 'aplicar') throw new RequestError(409, 'In the demo there is no server to update.')
    if (m === 'PATCH') demoUpdate.automatica = b.automatica === true
    if (r2 === 'procurar') demoUpdate.procurouEm = now()
    return [200, demoUpdate]
  }
  if (r0 === 'sso' && r1 === 'descobrir') {
    const d = (p.busca.get('email') ?? '').split('@')[1]?.toLowerCase() ?? ''
    return [
      200,
      ws.ajustes.sso.ativo && ws.ajustes.sso.dominios.includes(d)
        ? [{ id: ws.id, nome: ws.nome, exigir: ws.ajustes.sso.exigir }]
        : [],
    ]
  }
  if (r0 === 'convite') {
    if (r1 === 'demo-other-email')
      return [200, { workspace: ws.nome, email: 'ana@example.com', cargo: eu.cargo }]
    const cv = ensure(
      invites.find((x) => x.token === r1 && !x.aceitoEm),
      'This invitation has already been used or was canceled.',
    )
    if (r2 === 'aceitar') {
      cv.aceitoEm = now()
      return [200, { workspaceId: ws.id, workspaces: [{ ...ws, cargo: eu.cargo }] }]
    }
    return [200, { workspace: ws.nome, email: cv.email, cargo: cv.cargo }]
  }
  if (r0 === 'workspaces' && m === 'POST')
    throw new RequestError(
      409,
      'In the demo there is only one workspace. Install broto.chat to have several.',
    )
  if (r0 === 'conta') {
    if (!r1 && m === 'PATCH') {
      if (typeof b.nome === 'string' && b.nome.trim()) eu.nome = b.nome.trim()
      if (b.foto !== undefined) eu.foto = (b.foto as string | null) ?? null
      if (b.idioma) eu.idioma = b.idioma as DPerson['idioma']
      return [200, account().pessoa]
    }
    if (!r1) return [200, account()]
    if (r1 === 'senha') {
      if (String(b.nova ?? '').length < 8)
        throw new RequestError(400, 'the password needs at least 8 characters')
      if (eu.doisFatores) demoCode(b.codigo)
      let deletedTokens = 0
      for (let i = demoSessions.length - 1; i >= 0; i--) {
        const s = demoSessions[i]
        if (!s || s.atual) continue
        if (s.tipo === 'browser' || b.apagarTokens === true) {
          if (s.tipo === 'token') deletedTokens++
          demoSessions.splice(i, 1)
        }
      }
      const keptTokens = demoSessions.filter((s) => s.tipo === 'token').length
      return [200, { ok: true, tokensApagados: deletedTokens, tokensMantidos: keptTokens }]
    }
    if (r1 === 'sessoes') {
      if (m === 'DELETE') {
        const i = demoSessions.findIndex((x) => x.id === r2)
        if (i < 0) throw new RequestError(404, 'Session not found.')
        demoSessions.splice(i, 1)
        return [200, { ok: true }]
      }
      return [200, demoSessions]
    }
    if (r1 === 'tokens') {
      const token = `brt_demo${Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => (x % 36).toString(36)).join('')}`
      demoSessions.push({
        id: newId('tk'),
        tipo: 'token',
        nome: String(b.nome ?? 'Token'),
        criadoEm: now(),
        usadoEm: null,
        expiraEm: null,
        atual: false,
      })
      return [201, { token }]
    }
    if (r1 === 'dois-fatores') {
      if (r2 === 'iniciar') {
        const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'
        return [
          200,
          {
            segredo: secret,
            link: `otpauth://totp/broto.chat:${eu.email}?secret=${secret}&issuer=broto.chat`,
          },
        ]
      }
      if (r2 === 'ligar') {
        if (eu.doisFatores)
          throw new RequestError(409, '2FA is already on. Turn it off before changing the authenticator.')
        if (!/^\d{6}$/.test(String(b.codigo ?? '').replace(/\s/g, '')))
          throw new RequestError(400, 'Enter the 6 digits from the app.')
        eu.doisFatores = true
        return [200, account().pessoa]
      }
      if (r2 === 'desligar') {
        demoCode(b.codigo)
        eu.doisFatores = false
        return [200, account().pessoa]
      }
    }
    if (r1 === 'esqueci') {
      return [
        202,
        {
          ok: true,
          texto: 'If that email has an account, a link to create a new password is on its way.',
          email: true,
        },
      ]
    }
    if (r1 === 'redefinir') {
      if (b.token === 'vencido')
        throw new RequestError(400, 'That link expired or was already used. Request another.')
      return [200, { ok: true }]
    }
    if (r1 === 'sair') {
      signedIn = false
      return [200, { ok: true }]
    }
    if (r1 === 'entrar' || r1 === 'cadastro') {
      signedIn = true
      return [r1 === 'cadastro' ? 201 : 200, account()]
    }
  }
  if (r0 !== 'w') throw new RequestError(404, 'Not found.')
  if (!signedIn) throw new RequestError(401, 'Sign in to your account.')
  if (r1 !== ws.id) throw new RequestError(404, 'Workspace not found.')

  for (const area of AREAS) {
    const r = area(p)
    if (r) return r
  }
  throw new RequestError(404, 'Not found.')
}

export async function reply(method: string, url: string, txtBody: string | null): Promise<Response> {
  const u = new URL(url, 'http://demo')
  const parts = (legacyPath(u.pathname) ?? u.pathname)
    .replace(/^\/api\/?/, '')
    .split('/')
    .filter(Boolean)
    .map(decodeURIComponent)
  let body: Body = {}
  try {
    body = txtBody ? (JSON.parse(txtBody) as Body) : {}
  } catch {
    body = {}
  }
  await wait(60 + Math.random() * 120)
  try {
    const [status, data] = handle({
      metodo: method.toUpperCase(),
      partes: parts,
      busca: u.searchParams,
      corpo: body,
    })
    return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
  } catch (e) {
    const status = e instanceof RequestError ? e.status : 500
    const msg = e instanceof RequestError ? e.message : 'Something went wrong on our end.'
    if (!(e instanceof RequestError)) console.error(e)
    const extra = e instanceof RequestError ? e.extra : {}
    return new Response(JSON.stringify({ erro: msg, ...extra }), {
      status,
      headers: { 'content-type': 'application/json' },
    })
  }
}
