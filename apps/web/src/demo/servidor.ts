import {
  caminhoLegado,
  custo,
  type Execucao,
  GRUPOS_FERRAMENTAS,
  inicioDoMes,
  limiteDe,
  PROVEDORES,
  type Reuniao,
  type Rotina,
  somaUsoPorPessoa,
  TODAS_PERMISSOES,
  type TrechoReuniao,
} from '@broto/tipos'
import { proxima } from '@broto/tipos/cron'
import { agente, conversaParaLista, criaExecucao, defineEstado, direta } from './criadores'
import {
  agentes,
  agora,
  aprovacoes,
  avisa,
  cargosTime,
  codigoDemo,
  conexoes,
  continuacoes,
  conversas,
  convites,
  DIA,
  ErroPedido,
  espera,
  eu,
  execucoes,
  filas,
  HORA,
  habilidades,
  MIN,
  maquinas,
  membrosDemo,
  novoId,
  type PessoaD,
  paradas,
  propostasDemo,
  reunioesDemo,
  rotinas,
  sessoesDemo,
  setores,
  trechosDemo,
  ws,
} from './estado'
import { anda, enfileira, fechaDelegacaoDemo, salva, termina } from './execucao'
import { AREAS } from './rotas/indice'
import { rotas as rotasPush } from './rotas/push'
import { semeiaConhecimento } from './semente/conhecimento'
import { semeiaConversas } from './semente/conversas'
import { semeiaProduto } from './semente/produto'
import { semeiaTime } from './semente/time'
import { semeiaTrabalho } from './semente/trabalho'

let logado = typeof location === 'undefined' || !new URLSearchParams(location.search).has('saiu')

{
  const inicio = agora() - DIA - 3 * HORA
  const r: Reuniao = {
    id: 'reuniao-1',
    workspaceId: ws.id,
    pessoaId: eu.id,
    titulo: 'Launch planning',
    notasInicio: '',
    serie: null,
    inicio,
    fim: inicio + 32 * 60_000,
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
    criadaEm: inicio,
  }
  reunioesDemo.push(r)
  const falas: [TrechoReuniao['quem'], number, string][] = [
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
  for (const [quem, s, texto] of falas)
    trechosDemo.push({
      id: `t-${s}`,
      reuniaoId: r.id,
      quem,
      inicioMs: s * 1000,
      fimMs: s * 1000 + 6000,
      texto,
    })
}

function semeia() {
  const s1 = semeiaTime()
  semeiaConhecimento(s1)
  const s3 = semeiaConversas(s1)
  const s4 = semeiaProduto({ ...s1, ...s3 })
  semeiaTrabalho({ ...s1, ...s3, ...s4 })
}

semeia()

function disparaRotinasVencidas() {
  for (const r of rotinas) {
    if (!r.ativa || !r.proximaEm || r.proximaEm > agora()) continue
    disparaRotina(r)
  }
}
setInterval(disparaRotinasVencidas, 5000)

export function disparaRotina(r: Rotina, manual = false) {
  const a = agente(r.agenteId)
  if (!a) return
  const conversaId = r.conversaId ?? direta(a).id
  const e = criaExecucao({
    agenteId: a.id,
    pedido: `Scheduled routine: ${r.instrucao}`,
    titulo: r.nome,
    conversaId,
    rotinaId: r.id,
  })
  r.ultimaEm = agora()
  if (r.quando === 'once') {
    if (!manual) {
      r.ativa = false
      r.proximaEm = null
    }
    const retornoComRespostaPropria = /caio|contrato|contract/i.test(r.instrucao)
    if (retornoComRespostaPropria) {
      e.rotinaId = null
      e.pedido = 'Scheduled routine: check the contract'
    }
  } else if (!manual) r.proximaEm = proxima(r.quando, agora() + MIN, ws.ajustes.fuso)
  avisa({ tipo: 'rotina', rotina: r })
  avisa({ tipo: 'execucao', execucao: e })
  if (/caio|contrato|contract/i.test(r.instrucao)) {
    filas.set(
      a.id,
      (filas.get(a.id) ?? Promise.resolve()).then(async () => {
        salva(e, { estado: 'running' })
        defineEstado(a, 'pensando', r.nome)
        await espera(1200)
        if (!(await anda(e, a, ["Read Caio's messages in #general"]))) return
        termina(
          e,
          a,
          'I am back, as agreed: Caio has not answered about the contract yet. Want me to send him a reminder in #general?',
          [],
        )
        r.ultimoEstado = 'ready'
        avisa({ tipo: 'rotina', rotina: r })
      }),
    )
    return
  }
  enfileira(e)
}

type Corpo = Record<string, unknown>

export interface Pedido {
  metodo: string
  partes: string[]
  busca: URLSearchParams
  corpo: Corpo
}

export type Resposta = [number, unknown]

export type Area = (p: Pedido) => Resposta | undefined

export const exige = <T>(x: T | null | undefined, msg = 'Not found.'): T => {
  if (x === null || x === undefined) throw new ErroPedido(404, msg)
  return x
}

export function painel() {
  return {
    workspace: ws,
    cargo: eu.cargo,
    permissoes: TODAS_PERMISSOES,
    escopo: 'tudo' as const,
    membros: membrosDemo(),
    setores: [...setores].sort((a, b) => a.ordem - b.ordem),
    cargosTime,
    meuUso: usoDaPessoa(eu.id),
    agentes: agentes.filter((a) => !a.arquivado),
    conversas: conversas
      .map(conversaParaLista)
      .sort((a, b) => a.tipo.localeCompare(b.tipo) || a.nome.localeCompare(b.nome)),
    aprovacoes: aprovacoes.filter((a) => a.estado === 'pending'),
    propostas: propostasDemo.filter((x) => x.estado === 'open'),
    habilidades: [...habilidades].sort((a, b) => b.usos - a.usos || a.titulo.localeCompare(b.titulo)),
    conexoes,
    provedores: PROVEDORES,
    grupos: GRUPOS_FERRAMENTAS,
    maquinas,
  }
}

export function precoDemo(agenteId: string, entrada: number, saida: number) {
  const a = agente(agenteId)
  return a ? (custo(a.provedor, a.modelo, entrada, saida, ws.ajustes.precos) ?? 0) : 0
}

export function donoDemo(agenteId: string) {
  return agente(agenteId)?.responsavelId ?? null
}

export function usoDaPessoa(pessoaId: string) {
  const m = membrosDemo().find((x) => x.id === pessoaId)
  const desde = inicioDoMes()
  const u = somaUsoPorPessoa(
    execucoes.filter((e) => e.criadoEm >= desde),
    precoDemo,
    donoDemo,
  ).find((x) => x.pessoaId === pessoaId)
  const lim = m ? limiteDe(m, ws.ajustes.limites) : { valor: null, origem: 'padrao' as const }
  return {
    gasto: u?.gasto ?? 0,
    pedidos: u?.pedidos ?? 0,
    limite: lim.valor,
    origem: lim.origem,
    noLimite: ws.ajustes.limites.noLimite,
  }
}

export function conta() {
  if (!logado) return { pessoa: null, primeiroAcesso: false }
  const { cargo: _, ...pessoa } = eu
  return { pessoa, workspaces: [{ ...ws, cargo: eu.cargo }] }
}

export function para(e: Execucao) {
  if (['ready', 'failed', 'stopped'].includes(e.estado)) return e
  paradas.add(e.id)
  salva(e, { estado: 'stopped' })
  fechaDelegacaoDemo(e, 'canceled', 'a person stopped the work')
  for (const ap of aprovacoes) {
    if (ap.execucaoId === e.id && ap.estado === 'pending') {
      Object.assign(ap, { estado: 'declined', decididaEm: agora() })
      avisa({ tipo: 'aprovacao', aprovacao: ap })
    }
  }
  const a = agente(e.agenteId)
  if (a) defineEstado(a, 'parado')
  continuacoes.delete(e.id)
  return e
}

const atualizacaoDemo = {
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

function trata(p: Pedido): [number, unknown] {
  const [r0, r1, r2] = p.partes
  const b = p.corpo
  const m = p.metodo

  if (r0 === 'health') return [200, { ok: true, versao: 'demo' }]
  if (r0 === 'push') {
    const r = rotasPush(p)
    if (r) return r
  }
  if (r0 === 'servidor' && r1 === 'atualizacao') {
    if (r2 === 'aplicar') throw new ErroPedido(409, 'In the demo there is no server to update.')
    if (m === 'PATCH') atualizacaoDemo.automatica = b.automatica === true
    if (r2 === 'procurar') atualizacaoDemo.procurouEm = agora()
    return [200, atualizacaoDemo]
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
    const cv = exige(
      convites.find((x) => x.token === r1 && !x.aceitoEm),
      'This invitation has already been used or was canceled.',
    )
    if (r2 === 'aceitar') {
      cv.aceitoEm = agora()
      return [200, { workspaceId: ws.id, workspaces: [{ ...ws, cargo: eu.cargo }] }]
    }
    return [200, { workspace: ws.nome, email: cv.email, cargo: cv.cargo }]
  }
  if (r0 === 'workspaces' && m === 'POST')
    throw new ErroPedido(409, 'In the demo there is only one workspace. Install broto.chat to have several.')
  if (r0 === 'conta') {
    if (!r1 && m === 'PATCH') {
      if (typeof b.nome === 'string' && b.nome.trim()) eu.nome = b.nome.trim()
      if (b.foto !== undefined) eu.foto = (b.foto as string | null) ?? null
      if (b.idioma) eu.idioma = b.idioma as PessoaD['idioma']
      return [200, conta().pessoa]
    }
    if (!r1) return [200, conta()]
    if (r1 === 'senha') {
      if (String(b.nova ?? '').length < 8)
        throw new ErroPedido(400, 'the password needs at least 8 characters')
      if (eu.doisFatores) codigoDemo(b.codigo)
      let tokensApagados = 0
      for (let i = sessoesDemo.length - 1; i >= 0; i--) {
        const s = sessoesDemo[i]
        if (!s || s.atual) continue
        if (s.tipo === 'browser' || b.apagarTokens === true) {
          if (s.tipo === 'token') tokensApagados++
          sessoesDemo.splice(i, 1)
        }
      }
      const tokensMantidos = sessoesDemo.filter((s) => s.tipo === 'token').length
      return [200, { ok: true, tokensApagados, tokensMantidos }]
    }
    if (r1 === 'sessoes') {
      if (m === 'DELETE') {
        const i = sessoesDemo.findIndex((x) => x.id === r2)
        if (i < 0) throw new ErroPedido(404, 'Session not found.')
        sessoesDemo.splice(i, 1)
        return [200, { ok: true }]
      }
      return [200, sessoesDemo]
    }
    if (r1 === 'tokens') {
      const token = `brt_demo${Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => (x % 36).toString(36)).join('')}`
      sessoesDemo.push({
        id: novoId('tk'),
        tipo: 'token',
        nome: String(b.nome ?? 'Token'),
        criadoEm: agora(),
        usadoEm: null,
        expiraEm: null,
        atual: false,
      })
      return [201, { token }]
    }
    if (r1 === 'dois-fatores') {
      if (r2 === 'iniciar') {
        const segredo = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'
        return [
          200,
          { segredo, link: `otpauth://totp/broto.chat:${eu.email}?secret=${segredo}&issuer=broto.chat` },
        ]
      }
      if (r2 === 'ligar') {
        if (eu.doisFatores)
          throw new ErroPedido(409, '2FA is already on. Turn it off before changing the authenticator.')
        if (!/^\d{6}$/.test(String(b.codigo ?? '').replace(/\s/g, '')))
          throw new ErroPedido(400, 'Enter the 6 digits from the app.')
        eu.doisFatores = true
        return [200, conta().pessoa]
      }
      if (r2 === 'desligar') {
        codigoDemo(b.codigo)
        eu.doisFatores = false
        return [200, conta().pessoa]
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
        throw new ErroPedido(400, 'That link expired or was already used. Request another.')
      return [200, { ok: true }]
    }
    if (r1 === 'sair') {
      logado = false
      return [200, { ok: true }]
    }
    if (r1 === 'entrar' || r1 === 'cadastro') {
      logado = true
      return [r1 === 'cadastro' ? 201 : 200, conta()]
    }
  }
  if (r0 !== 'w') throw new ErroPedido(404, 'Not found.')
  if (!logado) throw new ErroPedido(401, 'Sign in to your account.')
  if (r1 !== ws.id) throw new ErroPedido(404, 'Workspace not found.')

  for (const area of AREAS) {
    const r = area(p)
    if (r) return r
  }
  throw new ErroPedido(404, 'Not found.')
}

export async function responde(metodo: string, url: string, corpoTxt: string | null): Promise<Response> {
  const u = new URL(url, 'http://demo')
  const partes = (caminhoLegado(u.pathname) ?? u.pathname)
    .replace(/^\/api\/?/, '')
    .split('/')
    .filter(Boolean)
    .map(decodeURIComponent)
  let corpo: Corpo = {}
  try {
    corpo = corpoTxt ? (JSON.parse(corpoTxt) as Corpo) : {}
  } catch {
    corpo = {}
  }
  await espera(60 + Math.random() * 120)
  try {
    const [status, dados] = trata({ metodo: metodo.toUpperCase(), partes, busca: u.searchParams, corpo })
    return new Response(JSON.stringify(dados), { status, headers: { 'content-type': 'application/json' } })
  } catch (e) {
    const status = e instanceof ErroPedido ? e.status : 500
    const msg = e instanceof ErroPedido ? e.message : 'Something went wrong on our end.'
    if (!(e instanceof ErroPedido)) console.error(e)
    const extra = e instanceof ErroPedido ? e.extra : {}
    return new Response(JSON.stringify({ erro: msg, ...extra }), {
      status,
      headers: { 'content-type': 'application/json' },
    })
  }
}
