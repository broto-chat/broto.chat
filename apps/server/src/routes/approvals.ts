import { ErroDecisao } from '@broto/engine'
import { type Approval, approveOnlyInApp, canApprove, englishText, OPEN_DELEGATION } from '@broto/types'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { body, ofWs, RequestError } from '../http/request'
import { listAcceptingOld } from '../http/schemas'

export function approvalsRoutes({
  w,
  db,
  cifra,
  avisa,
  motor,
  apps,
  leitor,
  permissoes,
  visao,
  exige,
}: RouteContext) {
  w.get('/delegations', (c) => {
    const ws = c.get('workspace')
    const openItems = c.req.query('abertas') === '1'
    const v = visao(c)
    return c.json(
      db
        .delegations(ws.id, { abertas: openItems, limite: 300 })
        .filter((d) => v.ve(d.deAgenteId) || v.ve(d.paraAgenteId)),
    )
  })

  w.post('/delegations/:id/cancel', (c) => {
    const ws = c.get('workspace')
    const d = ofWs(db.delegation(c.req.param('id')), ws)
    exige(c, 'agentes.editar')
    if (!OPEN_DELEGATION.includes(d.estado)) throw new RequestError(409, 'That request has already finished.')
    if (d.execucaoId) motor.target(d.execucaoId)
    const x = db.delegation(d.id)
    if (x && OPEN_DELEGATION.includes(x.estado)) {
      const cancelada = db.updateDelegation(d.id, { estado: 'canceled', erro: 'canceled by a person' })
      if (cancelada) avisa(ws.id, { tipo: 'delegacao', delegacao: cancelada })
    }
    return c.json(db.delegation(d.id))
  })

  w.get('/approvals', (c) => {
    const request = c.req.query('estado')
    const state = request ? (englishText('approvals.state', request) as Approval['estado']) : undefined
    const v = visao(c)
    const l = leitor(c)
    return c.json(
      db
        .approvals(c.get('workspace').id, state)
        .filter((a) => v.ve(a.agenteId) || l.decide(a.agenteId))
        .map(l.aprovacao),
    )
  })

  w.post('/approvals/:id', async (c) => {
    const ws = c.get('workspace')
    const approval = ofWs(db.approval(c.req.param('id')), ws)
    const owner = db.agent(approval.agenteId)
    if (owner && !canApprove(c.get('pessoa').id, owner, db.departments(ws.id), permissoes(c)))
      throw new RequestError(403, 'Whoever manages {agent} decides its requests.', { agent: owner.nome })
    const b = await body(
      c,
      z.object({
        decisao: listAcceptingOld('approvals.state', ['approved', 'declined']),
        sempre: z.boolean().default(false),
        trabalho: z.boolean().default(false),
        valor: z.string().min(1).max(20_000).optional(),
        usuario: z.string().trim().max(200).optional(),
        resposta: z.string().trim().min(1).max(2000).optional(),
        onde: listAcceptingOld('approvals.decided_where', [
          'conversation',
          'inbox',
          'phone',
          'notch',
          'telegram',
        ]).optional(),
        metodo: listAcceptingOld('approvals.decided_method', [
          'tap',
          'hold',
          'hold_keyboard',
          'two_step',
        ]).optional(),
        segurouMs: z.number().int().min(0).max(600_000).optional(),
        versao: z.string().trim().min(1).max(64).optional(),
      }),
    )
    if (b.onde === 'notch' && b.decisao === 'approved' && approveOnlyInApp(approval))
      throw new RequestError(403, 'That request can only be approved in the app.')
    if (b.versao && approval.estado === 'pending' && b.versao !== approval.versao) {
      motor.decide(approval.id, b.decisao, c.get('pessoa').id, b.onde, { metodo: b.metodo, versao: b.versao })
      throw new RequestError(409, 'That request changed. Open it again to decide.')
    }
    if (approval.ferramenta === 'perguntar' && b.decisao === 'approved') {
      if (approval.estado !== 'pending')
        throw new RequestError(409, 'That question has already been answered.')
      if (!b.resposta) throw new RequestError(400, 'Pick an option or write the answer.')
      const args = approval.argumentos as { opcoes?: unknown; outra?: unknown }
      const options = Array.isArray(args.opcoes) ? args.opcoes.map(String) : []
      if (args.outra === false && !options.includes(b.resposta))
        throw new RequestError(400, 'Pick one of the options.')
      db.replyApproval(approval.id, b.resposta)
    }
    if (approval.ferramenta === 'pedir_ajuda_na_tela' && b.decisao === 'approved') {
      if (approval.estado !== 'pending')
        throw new RequestError(409, 'That request has already been answered.')
      db.replyApproval(approval.id, b.resposta ?? 'feito')
    }
    if (approval.ferramenta === 'cofre_pedir' && b.decisao === 'approved') {
      if (approval.estado !== 'pending')
        throw new RequestError(409, 'That approval has already been decided.')
      if (!b.valor) throw new RequestError(400, 'Type the value to save.')
      const args = approval.argumentos as { tipo?: string; nome?: string; site?: string; motivo?: string }
      const type = args.tipo === 'login' ? 'login' : 'chave'
      const name = String(args.nome ?? '').trim()
      if (!name) throw new RequestError(400, 'The request came without a name.')
      const encryptedValue = await cifra.cifra(b.valor)
      if (db.approval(approval.id)?.estado !== 'pending') {
        motor.decide(approval.id, b.decisao, c.get('pessoa').id, b.onde, {
          metodo: b.metodo,
          versao: b.versao,
        })
        throw new RequestError(409, 'That approval has already been decided.')
      }
      const exist = db.vaultItemByName(ws.id, name)
      const it = exist
        ? db.updateVaultItem(exist.id, {
            valorCifrado: encryptedValue,
            ...(b.usuario ? { usuario: b.usuario } : {}),
            agentes:
              exist.agentes && !exist.agentes.includes(approval.agenteId)
                ? [...exist.agentes, approval.agenteId]
                : exist.agentes,
          })
        : db.createVaultItem(
            {
              workspaceId: ws.id,
              tipo: type,
              nome: name,
              site: String(args.site ?? ''),
              usuario: b.usuario ?? '',
              descricao: String(args.motivo ?? '').slice(0, 300),
              agentes: [approval.agenteId],
              criadoPor: c.get('pessoa').id,
            },
            encryptedValue,
          )
      if (it) {
        db.register({
          workspaceId: ws.id,
          tipo: 'cofre.criado',
          atorTipo: 'person',
          atorId: c.get('pessoa').id,
          resumo: `Saved ${it.nome} in the vault at an agent's request`,
          dados: { itemId: it.id, aprovacaoId: approval.id },
        })
        avisa(ws.id, { tipo: 'cofre', item: it })
      }
    }
    let done: ReturnType<typeof motor.decide>
    try {
      done = motor.decide(approval.id, b.decisao, c.get('pessoa').id, b.onde, {
        metodo: b.metodo,
        segurouMs: b.segurouMs,
        versao: b.versao,
      })
    } catch (e) {
      if (e instanceof ErroDecisao) throw RequestError.from(400, e)
      throw e
    }
    if (!done) throw new RequestError(409, 'That approval has already been decided.')
    const release = b.decisao === 'approved' && approval.liberavel && !approval.irreversivel
    if (b.trabalho && release) {
      motor.trabalhoLiberado.add(approval.execucaoId)
      for (const x of db.approvals(ws.id, 'pending')) {
        if (x.id === approval.id || x.execucaoId !== approval.execucaoId || !x.liberavel || x.irreversivel)
          continue
        try {
          motor.decide(x.id, 'approved', c.get('pessoa').id, b.onde, { metodo: 'tap' })
        } catch {}
      }
      db.register({
        workspaceId: ws.id,
        tipo: 'aprovacao.trabalho_liberado',
        atorTipo: 'person',
        atorId: c.get('pessoa').id,
        resumo: `Released the rest of the work of ${owner?.nome ?? 'an agent'}`,
        dados: { execucaoId: approval.execucaoId, aprovacaoId: approval.id },
      })
    }
    if (b.sempre && release) {
      const a = db.agent(approval.agenteId)
      const fromRequest = motor.approvalPrint(approval.id)
      const now = a ? apps.printOf(a, approval.ferramenta) : undefined
      const isApp = Boolean(now || fromRequest)
      const check = !isApp || (fromRequest !== undefined && fromRequest === now)
      const key = isApp && fromRequest ? `${approval.ferramenta}@${fromRequest}` : approval.ferramenta
      if (a && check && !a.sempreAprovado.includes(key)) {
        const fresh = db.updateAgent(a.id, { sempreAprovado: [...a.sempreAprovado, key] })
        if (fresh) avisa(ws.id, { tipo: 'agente', agente: fresh })
      }
      if (a && check)
        for (const x of db.approvals(ws.id, 'pending')) {
          if (
            x.id === approval.id ||
            x.agenteId !== approval.agenteId ||
            x.ferramenta !== approval.ferramenta
          )
            continue
          if (!x.liberavel || x.irreversivel) continue
          if (isApp && motor.approvalPrint(x.id) !== fromRequest) continue
          try {
            motor.decide(x.id, 'approved', c.get('pessoa').id, b.onde, { metodo: 'tap' })
          } catch {}
        }
    }
    return c.json(done)
  })
}
