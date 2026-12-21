import { ErroDecisao } from '@broto/motor'
import { type Aprovacao, aprovaSoNoApp, DELEGACAO_ABERTA, podeAprovar } from '@broto/tipos'
import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { corpo, doWs, ErroPedido } from '../http/pedido'

export function rotas({ w, db, cifra, avisa, motor, apps, leitor, permissoes, visao, exige }: Contexto) {
  w.get('/delegacoes', (c) => {
    const ws = c.get('workspace')
    const abertas = c.req.query('abertas') === '1'
    const v = visao(c)
    return c.json(
      db
        .delegacoes(ws.id, { abertas, limite: 300 })
        .filter((d) => v.ve(d.deAgenteId) || v.ve(d.paraAgenteId)),
    )
  })

  w.post('/delegacoes/:id/cancelar', (c) => {
    const ws = c.get('workspace')
    const d = doWs(db.delegacao(c.req.param('id')), ws)
    exige(c, 'agentes.editar')
    if (!DELEGACAO_ABERTA.includes(d.estado)) throw new ErroPedido(409, 'That request has already finished.')
    if (d.execucaoId) motor.para(d.execucaoId)
    const x = db.delegacao(d.id)
    if (x && DELEGACAO_ABERTA.includes(x.estado)) {
      const cancelada = db.atualizaDelegacao(d.id, { estado: 'cancelada', erro: 'cancelado por uma pessoa' })
      if (cancelada) avisa(ws.id, { tipo: 'delegacao', delegacao: cancelada })
    }
    return c.json(db.delegacao(d.id))
  })

  w.get('/aprovacoes', (c) => {
    const estado = c.req.query('estado') as Aprovacao['estado'] | undefined
    const v = visao(c)
    const l = leitor(c)
    return c.json(
      db
        .aprovacoes(c.get('workspace').id, estado)
        .filter((a) => v.ve(a.agenteId) || l.decide(a.agenteId))
        .map(l.aprovacao),
    )
  })

  w.post('/aprovacoes/:id', async (c) => {
    const ws = c.get('workspace')
    const ap = doWs(db.aprovacao(c.req.param('id')), ws)
    const dono = db.agente(ap.agenteId)
    if (dono && !podeAprovar(c.get('pessoa').id, dono, db.setores(ws.id), permissoes(c)))
      throw new ErroPedido(403, 'Whoever manages {agent} decides its requests.', { agent: dono.nome })
    const b = await corpo(
      c,
      z.object({
        decisao: z.enum(['aprovada', 'recusada']),
        sempre: z.boolean().default(false),
        trabalho: z.boolean().default(false),
        valor: z.string().min(1).max(20_000).optional(),
        usuario: z.string().trim().max(200).optional(),
        resposta: z.string().trim().min(1).max(2000).optional(),
        onde: z.enum(['conversa', 'caixa', 'celular', 'notch', 'telegram']).optional(),
        metodo: z.enum(['toque', 'segurar', 'segurar_teclado', 'dois_passos']).optional(),
        segurouMs: z.number().int().min(0).max(600_000).optional(),
        versao: z.string().trim().min(1).max(64).optional(),
      }),
    )
    if (b.onde === 'notch' && b.decisao === 'aprovada' && aprovaSoNoApp(ap))
      throw new ErroPedido(403, 'That request can only be approved in the app.')
    if (b.versao && ap.estado === 'pendente' && b.versao !== ap.versao) {
      motor.decide(ap.id, b.decisao, c.get('pessoa').id, b.onde, { metodo: b.metodo, versao: b.versao })
      throw new ErroPedido(409, 'That request changed. Open it again to decide.')
    }
    if (ap.ferramenta === 'perguntar' && b.decisao === 'aprovada') {
      if (ap.estado !== 'pendente') throw new ErroPedido(409, 'That question has already been answered.')
      if (!b.resposta) throw new ErroPedido(400, 'Pick an option or write the answer.')
      const args = ap.argumentos as { opcoes?: unknown; outra?: unknown }
      const opcoes = Array.isArray(args.opcoes) ? args.opcoes.map(String) : []
      if (args.outra === false && !opcoes.includes(b.resposta))
        throw new ErroPedido(400, 'Pick one of the options.')
      db.respondeAprovacao(ap.id, b.resposta)
    }
    if (ap.ferramenta === 'pedir_ajuda_na_tela' && b.decisao === 'aprovada') {
      if (ap.estado !== 'pendente') throw new ErroPedido(409, 'That request has already been answered.')
      db.respondeAprovacao(ap.id, b.resposta ?? 'feito')
    }
    if (ap.ferramenta === 'cofre_pedir' && b.decisao === 'aprovada') {
      if (ap.estado !== 'pendente') throw new ErroPedido(409, 'That approval has already been decided.')
      if (!b.valor) throw new ErroPedido(400, 'Type the value to save.')
      const args = ap.argumentos as { tipo?: string; nome?: string; site?: string; motivo?: string }
      const tipo = args.tipo === 'login' ? 'login' : 'chave'
      const nome = String(args.nome ?? '').trim()
      if (!nome) throw new ErroPedido(400, 'The request came without a name.')
      const valorCifrado = await cifra.cifra(b.valor)
      if (db.aprovacao(ap.id)?.estado !== 'pendente') {
        motor.decide(ap.id, b.decisao, c.get('pessoa').id, b.onde, { metodo: b.metodo, versao: b.versao })
        throw new ErroPedido(409, 'That approval has already been decided.')
      }
      const existe = db.itemCofrePorNome(ws.id, nome)
      const it = existe
        ? db.atualizaItemCofre(existe.id, {
            valorCifrado,
            ...(b.usuario ? { usuario: b.usuario } : {}),
            agentes:
              existe.agentes && !existe.agentes.includes(ap.agenteId)
                ? [...existe.agentes, ap.agenteId]
                : existe.agentes,
          })
        : db.criaItemCofre(
            {
              workspaceId: ws.id,
              tipo,
              nome,
              site: String(args.site ?? ''),
              usuario: b.usuario ?? '',
              descricao: String(args.motivo ?? '').slice(0, 300),
              agentes: [ap.agenteId],
              criadoPor: c.get('pessoa').id,
            },
            valorCifrado,
          )
      if (it) {
        db.registra({
          workspaceId: ws.id,
          tipo: 'cofre.criado',
          atorTipo: 'pessoa',
          atorId: c.get('pessoa').id,
          resumo: `Guardou ${it.nome} no cofre a pedido de um agente`,
          dados: { itemId: it.id, aprovacaoId: ap.id },
        })
        avisa(ws.id, { tipo: 'cofre', item: it })
      }
    }
    let feita: ReturnType<typeof motor.decide>
    try {
      feita = motor.decide(ap.id, b.decisao, c.get('pessoa').id, b.onde, {
        metodo: b.metodo,
        segurouMs: b.segurouMs,
        versao: b.versao,
      })
    } catch (e) {
      if (e instanceof ErroDecisao) throw new ErroPedido(400, e.message)
      throw e
    }
    if (!feita) throw new ErroPedido(409, 'That approval has already been decided.')
    if (b.trabalho && b.decisao === 'aprovada' && ap.liberavel) {
      motor.trabalhoLiberado.add(ap.execucaoId)
      for (const x of db.aprovacoes(ws.id, 'pendente')) {
        if (x.id === ap.id || x.execucaoId !== ap.execucaoId || !x.liberavel || x.irreversivel) continue
        try {
          motor.decide(x.id, 'aprovada', c.get('pessoa').id, b.onde, { metodo: 'toque' })
        } catch {}
      }
      db.registra({
        workspaceId: ws.id,
        tipo: 'aprovacao.trabalho_liberado',
        atorTipo: 'pessoa',
        atorId: c.get('pessoa').id,
        resumo: `Liberou o resto do trabalho de ${dono?.nome ?? 'um agente'}`,
        dados: { execucaoId: ap.execucaoId, aprovacaoId: ap.id },
      })
    }
    if (b.sempre && b.decisao === 'aprovada' && ap.liberavel) {
      const a = db.agente(ap.agenteId)
      const doPedido = motor.impressaoDaAprovacao(ap.id)
      const agora = a ? apps.impressaoDe(a, ap.ferramenta) : undefined
      const ehApp = Boolean(agora || doPedido)
      const confere = !ehApp || (doPedido !== undefined && doPedido === agora)
      const chave = ehApp && doPedido ? `${ap.ferramenta}@${doPedido}` : ap.ferramenta
      if (a && confere && !a.sempreAprovado.includes(chave)) {
        const novo = db.atualizaAgente(a.id, { sempreAprovado: [...a.sempreAprovado, chave] })
        if (novo) avisa(ws.id, { tipo: 'agente', agente: novo })
      }
      if (a && confere)
        for (const x of db.aprovacoes(ws.id, 'pendente')) {
          if (x.id === ap.id || x.agenteId !== ap.agenteId || x.ferramenta !== ap.ferramenta) continue
          if (!x.liberavel || x.irreversivel) continue
          if (ehApp && motor.impressaoDaAprovacao(x.id) !== doPedido) continue
          try {
            motor.decide(x.id, 'aprovada', c.get('pessoa').id, b.onde, { metodo: 'toque' })
          } catch {}
        }
    }
    return c.json(feita)
  })
}
