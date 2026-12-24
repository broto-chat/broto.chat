import type { Config } from '@broto/config'
import type { Banco } from '@broto/db'
import type { CodigoErroConta, ErroDeConta, EscolhaDeConta } from '@broto/motor'
import type { Agent, AiAccount, Id, Notice } from '@broto/tipos'
import { SEGREDOS } from '../chaves'
import type { Cifra } from '../cifra'
import { recusaEnderecoLocal } from '../enderecoLocal'
import { type LoginsClaude, pastaDaConta } from '../loginClaude'
import type { Log } from '../observabilidade'

export function criaChaves(db: Banco, cifra: Cifra) {
  const chaves = new Map<string, string>()
  const carregaChaves = async (ws: Id) => {
    for (const n of SEGREDOS) {
      const v = db.segredo(ws, n)
      if (v) chaves.set(`${ws}:${n}`, await cifra.decifra(v).catch(() => ''))
      else chaves.delete(`${ws}:${n}`)
    }
    for (const k of [...chaves.keys()]) if (k.startsWith(`${ws}:conta-ia:`)) chaves.delete(k)
    for (const conta of db.contasIa(ws)) {
      const v = db.segredo(ws, `conta-ia:${conta.id}`)
      if (v) chaves.set(`${ws}:conta-ia:${conta.id}`, await cifra.decifra(v).catch(() => ''))
    }
  }
  void (async () => {
    for (const w of db.todosWorkspaces()) {
      await carregaChaves(w.id).catch(() => {})
      chaves.set(`${w.id}:carregado`, '1')
    }
  })()
  return { chaves, carregaChaves }
}

export const ambienteDe = (cfg: Config): Record<string, string | undefined> => ({
  ANTHROPIC_API_KEY: cfg.ANTHROPIC_API_KEY,
  OPENAI_API_KEY: cfg.OPENAI_API_KEY,
  OPENAI_BASE_URL: cfg.OPENAI_BASE_URL,
  VOZ_URL: cfg.VOZ_URL,
  VOZ_API_KEY: cfg.VOZ_API_KEY,
  VOZ_MODELO: cfg.VOZ_MODELO,
})

export interface DepsContasIa {
  db: Banco
  cfg: Config
  chaves: Map<string, string>
  loginsClaude: LoginsClaude
  log: Log
  avisa: (ws: Id, a: Notice) => void
}

export function criaContasIa({ db, cfg, chaves, loginsClaude, log, avisa }: DepsContasIa) {
  const contaPara = (agente: Agent, pular: ReadonlySet<Id>): EscolhaDeConta => {
    const ws = agente.workspaceId
    if (!['anthropic', 'openai', 'claude-code', 'codex'].includes(agente.provedor)) return { tipo: 'nenhuma' }
    const agora = Date.now()
    const contas = db
      .contasIa(ws)
      .filter((x) => x.provedor === agente.provedor && !x.removidaEm && x.estado !== 'disabled')
    if (!contas.length) return { tipo: 'nenhuma' }
    const chaveDe = (id: Id) => chaves.get(`${ws}:conta-ia:${id}`) || ''
    const login = (x: AiAccount) => x.provedor === 'claude-code' || (x.provedor === 'codex' && !chaveDe(x.id))
    const livre = (x: AiAccount) =>
      !pular.has(x.id) &&
      (login(x) || !!chaveDe(x.id)) &&
      (x.estado === 'active' || (x.estado === 'limit' && (x.limiteAte ?? 0) <= agora))
    const escolhe = (x: AiAccount): EscolhaDeConta => ({
      tipo: 'conta',
      id: x.id,
      apelido: x.apelido,
      chave: login(x) ? '' : chaveDe(x.id),
      ...(x.enderecoBase ? { enderecoBase: x.enderecoBase } : {}),
      ...(login(x) ? { pasta: pastaDaConta(cfg.DATA_DIR, x.id) } : {}),
    })
    const fixa = agente.contaIaId ? contas.find((x) => x.id === agente.contaIaId) : undefined
    if (fixa)
      return livre(fixa)
        ? escolhe(fixa)
        : { tipo: 'fixa', apelido: fixa.apelido, voltaEm: fixa.limiteAte ?? undefined }
    const conta = contas.find(livre)
    if (conta) return escolhe(conta)
    const volta = contas
      .map((x) => x.limiteAte ?? 0)
      .filter((t) => t > agora)
      .sort((a, b) => a - b)[0]
    return { tipo: 'esgotadas', voltaEm: volta }
  }

  const marcaConta = (contaId: Id, codigo: CodigoErroConta, voltaEm?: number, erro?: ErroDeConta) => {
    const conta = db.contaIa(contaId)
    if (!conta) return
    if (erro) log.warn('AI account stopped', { contaId, codigo, bruto: erro.bruto.slice(0, 600) })
    const limite = codigo === 'limite_esgotado' || codigo === 'credito_esgotado'
    if (!limite && conta.provedor === 'claude-code') {
      void loginsClaude.status(pastaDaConta(cfg.DATA_DIR, conta.id)).then((st) => {
        if (st.logado) {
          log.warn('Claude account failed but is still signed in; not marked as refused', { contaId, codigo })
          return
        }
        aplicaMarca(conta, codigo, voltaEm, st.motivo ?? erro?.message)
      })
      return
    }
    aplicaMarca(conta, codigo, voltaEm, erro?.message)
  }
  const aplicaMarca = (conta: AiAccount, codigo: CodigoErroConta, voltaEm?: number, motivo?: string) => {
    const contaId = conta.id
    const nova =
      codigo === 'limite_esgotado' || codigo === 'credito_esgotado'
        ? db.atualizaContaIa(contaId, {
            estado: 'limit',
            limiteAte: voltaEm ?? Date.now() + (codigo === 'credito_esgotado' ? 6 : 1) * 3600_000,
            motivo: motivo ?? null,
          })
        : db.atualizaContaIa(contaId, { estado: 'invalid', limiteAte: null, motivo: motivo ?? null })
    db.registra({
      workspaceId: conta.workspaceId,
      tipo: 'conta_ia.indisponivel',
      atorTipo: 'system',
      atorId: null,
      resumo: `The AI account ${conta.apelido} became ${nova?.estado === 'invalid' ? 'without access' : 'at the limit'}`,
      dados: { contaId, codigo },
    })
    avisa(conta.workspaceId, { tipo: 'contas_ia', workspaceId: conta.workspaceId })
  }
  const contaOk = (contaId: Id) => {
    const conta = db.contaIa(contaId)
    if (conta?.estado !== 'limit') return
    db.atualizaContaIa(contaId, { estado: 'active', limiteAte: null })
    avisa(conta.workspaceId, { tipo: 'contas_ia', workspaceId: conta.workspaceId })
  }
  const enderecoLocalDaConta = (ws: Id) => {
    const conta = db
      .contasIa(ws)
      .find(
        (x) =>
          x.provedor === 'ollama' &&
          x.estado === 'active' &&
          x.enderecoBase &&
          !recusaEnderecoLocal(x.enderecoBase, { redePrivada: cfg.CONTAS_IA_REDE_PRIVADA }),
      )
    return conta?.enderecoBase?.replace(/\/v1\/?$/, '')
  }
  return { contaPara, marcaConta, contaOk, enderecoLocalDaConta }
}
