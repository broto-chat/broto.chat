import { readFile } from 'node:fs/promises'
import { dentro, pastaDoAgente } from '@broto/motor'
import { type Agente, aparenciaAutomatica, expressaoAutomatica, type Workspace } from '@broto/tipos'
import { z } from 'zod'
import { cabecalhosDeArquivo } from '../http/arquivo'
import type { Contexto } from '../http/contexto'
import { esquemaAgente, esquemaPolitica, validaModeloReserva, validaSomenteLocal } from '../http/esquemas'
import { corpo, doWs, ErroPedido } from '../http/pedido'

export function rotas({
  w,
  cfg,
  db,
  avisa,
  motor,
  validaOrganizacao,
  leitor,
  visao,
  doEscopo,
  registraMudancaDaTela,
  exige,
  exigeGerencia,
  exigeFalar,
}: Contexto) {
  w.get('/agentes', (c) =>
    c.json(doEscopo(c, db.agentes(c.get('workspace').id, c.req.query('arquivados') === '1'), (a) => a.id)),
  )

  const validaContasReserva = (
    ws: Workspace,
    lista: { provedor: string; contaId?: string | null }[] | undefined,
  ) => {
    for (const m of lista ?? []) {
      if (!m.contaId) continue
      const conta = db.contaIa(m.contaId)
      if (!conta || conta.workspaceId !== ws.id)
        throw new ErroPedido(400, 'The fallback account does not exist in this workspace.')
      if (conta.provedor !== m.provedor)
        throw new ErroPedido(400, "The fallback provider is not the chosen account's provider.")
    }
  }

  w.post('/agentes', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'agentes.criar')
    const b = await corpo(c, esquemaAgente)
    if (db.agentePorNome(ws.id, b.nome))
      throw new ErroPedido(409, 'An agent named {name} already exists.', { name: b.nome })
    if (b.setorId) doWs(db.setor(b.setorId), ws)
    if (b.somenteLocal) validaSomenteLocal(b.provedor, b.reserva, b.modeloReserva)
    validaModeloReserva(b.modeloReserva)
    validaContasReserva(ws, b.modeloReserva)
    const { somenteLocal, modeloReserva, politicaTroca, ...resto } = b
    const enviado = (await c.req.json().catch(() => ({}))) as Record<string, unknown>
    const auto =
      b.chapeu === undefined && !('cor' in enviado)
        ? aparenciaAutomatica(db.agentes(ws.id).map((x) => ({ chapeu: x.chapeu, cor: x.cor })))
        : null
    const expressao = resto.expressao ?? expressaoAutomatica(db.agentes(ws.id).map((x) => x.expressao))
    let a = db.criaAgente(ws.id, {
      ...resto,
      expressao,
      ...(auto ?? {}),
      setorId: b.setorId ?? null,
      responsavelId: c.get('pessoa').id,
      criadoPor: c.get('pessoa').id,
    })
    if (somenteLocal || modeloReserva?.length || politicaTroca)
      a = db.atualizaAgente(a.id, { somenteLocal: !!somenteLocal, modeloReserva, politicaTroca }) as Agente
    db.registra({
      workspaceId: ws.id,
      tipo: 'agente.criado',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Created the agent ${a.nome}`,
      dados: { agenteId: a.id },
    })
    registraMudancaDaTela(c, {
      alvoTipo: 'agente',
      alvoId: a.id,
      alvoNome: a.nome,
      acao: 'criar',
      antes: null,
      depois: { nome: a.nome, funcao: a.funcao, provedor: a.provedor, modelo: a.modelo },
    })
    avisa(ws.id, { tipo: 'agente', agente: a })
    const dm = motor.direta(ws.id, c.get('pessoa').id, a)
    return c.json({ agente: a, conversaId: dm.id }, 201)
  })

  w.get('/agentes/:id', (c) => {
    const ws = c.get('workspace')
    const a = doWs(db.agente(c.req.param('id')), ws)
    if (!visao(c).ve(a.id)) throw new ErroPedido(404, 'Not found.')
    const semana = Date.now() - 7 * 86_400_000
    return c.json({
      agente: a,
      execucoes: db.execucoes(ws.id, { agenteId: a.id, limite: 20 }).map(leitor(c).execucao),
      rotinas: db.rotinas(ws.id).filter((r) => r.agenteId === a.id),
      uso: db.uso(ws.id, semana).find((u) => u.agenteId === a.id) ?? { execucoes: 0, entrada: 0, saida: 0 },
    })
  })

  w.patch('/agentes/:id', async (c) => {
    const ws = c.get('workspace')
    const antes = doWs(db.agente(c.req.param('id')), ws)
    const b = await corpo(
      c,
      esquemaAgente
        .partial()
        .extend({ sempreAprovado: z.array(z.string()).optional(), autonomia: esquemaPolitica.optional() }),
    )
    const enviado = (await c.req.json().catch(() => ({}))) as Record<string, unknown>
    const mudancas = Object.fromEntries(Object.entries(b).filter(([k]) => k in enviado)) as Partial<Agente>
    if (mudancas.autonomia) exige(c, 'autonomia.gerenciar')
    if (
      mudancas.nome &&
      mudancas.nome.toLowerCase() !== antes.nome.toLowerCase() &&
      db.agentePorNome(ws.id, mudancas.nome)
    ) {
      throw new ErroPedido(409, 'An agent named {name} already exists.', { name: mudancas.nome })
    }
    if (mudancas.maquinaId) doWs(db.maquina(mudancas.maquinaId), ws)
    validaOrganizacao(ws, antes, mudancas)
    exigeGerencia(c, antes)
    const final = { ...antes, ...mudancas }
    if (final.somenteLocal) validaSomenteLocal(final.provedor, final.reserva, final.modeloReserva)
    validaModeloReserva(mudancas.modeloReserva)
    validaContasReserva(ws, mudancas.modeloReserva)
    if (mudancas.provedor && mudancas.provedor !== antes.provedor && mudancas.contaIaId === undefined)
      mudancas.contaIaId = null
    if (mudancas.contaIaId) {
      exige(c, 'chaves.ia')
      const conta = db.contaIa(mudancas.contaIaId)
      if (!conta || conta.workspaceId !== ws.id || conta.removidaEm)
        throw new ErroPedido(400, 'That AI account does not exist in this workspace.')
      if (conta.provedor !== final.provedor)
        throw new ErroPedido(
          400,
          "The account belongs to another provider. Change the agent's provider or pick another account.",
        )
    }
    const a = db.atualizaAgente(antes.id, mudancas) as Agente
    const campos = Object.keys(mudancas).join(', ')
    const mudou = Object.keys(mudancas).filter(
      (k) => JSON.stringify(mudancas[k as keyof Agente]) !== JSON.stringify(antes[k as keyof Agente]),
    )
    if (mudou.length)
      registraMudancaDaTela(c, {
        alvoTipo: 'agente',
        alvoId: a.id,
        alvoNome: antes.nome,
        acao: 'alterar',
        antes: Object.fromEntries(mudou.map((k) => [k, antes[k as keyof Agente]])),
        depois: Object.fromEntries(mudou.map((k) => [k, mudancas[k as keyof Agente]])),
      })
    db.registra({
      workspaceId: ws.id,
      tipo: 'agente.alterado',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Changed ${campos} of ${a.nome}`,
      dados: {
        agenteId: a.id,
        antes: Object.fromEntries(Object.keys(mudancas).map((k) => [k, antes[k as keyof Agente]])),
      },
    })
    avisa(ws.id, { tipo: 'agente', agente: a })
    return c.json(a)
  })

  w.post('/agentes/:id/duplicar', (c) => {
    const ws = c.get('workspace')
    exige(c, 'agentes.criar')
    const a = doWs(db.agente(c.req.param('id')), ws)
    let n = `${a.nome} 2`
    for (let i = 3; db.agentePorNome(ws.id, n); i++) n = `${a.nome} ${i}`
    const novo = db.criaAgente(ws.id, {
      nome: n,
      funcao: a.funcao,
      cor: a.cor,
      expressao: a.expressao,
      instrucoes: a.instrucoes,
      provedor: a.provedor,
      modelo: a.modelo,
      esforco: a.esforco,
      acessos: a.acessos,
      reserva: a.reserva,
      responsavelId: c.get('pessoa').id,
      setorId: a.setorId,
      criadoPor: c.get('pessoa').id,
    })
    db.atualizaAgente(novo.id, {
      respondeA: a.respondeA,
      quemFala: a.quemFala,
      sitesLiberados: a.sitesLiberados,
      limiteMensal: a.limiteMensal,
      limiteExecucoes: a.limiteExecucoes,
      somenteLocal: a.somenteLocal,
      modeloReserva: a.modeloReserva,
      politicaTroca: a.politicaTroca,
      sempreAprovado: a.sempreAprovado,
    })
    const pronto = db.agente(novo.id) as Agente
    db.registra({
      workspaceId: ws.id,
      tipo: 'agente.criado',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Duplicated ${a.nome} as ${n}`,
      dados: { agenteId: novo.id, origem: a.id },
    })
    avisa(ws.id, { tipo: 'agente', agente: pronto })
    const conversa = motor.direta(ws.id, c.get('pessoa').id, pronto)
    return c.json({ agente: pronto, conversaId: conversa.id }, 201)
  })

  w.get('/agentes/:id/versoes', (c) => {
    const ws = c.get('workspace')
    const a = doWs(db.agente(c.req.param('id')), ws)
    const versoes = db
      .eventos(ws.id, 200, { tipo: 'agente.alterado', dado: ['agenteId', a.id] })
      .filter((e) => typeof (e.dados.antes as Record<string, unknown> | undefined)?.instrucoes === 'string')
      .map((e) => ({
        em: e.criadoEm,
        por: e.atorId ? (db.pessoa(e.atorId)?.nome ?? '?') : 'Sistema',
        instrucoes: (e.dados.antes as { instrucoes: string }).instrucoes,
      }))
    return c.json(versoes)
  })

  w.post('/agentes/:id/arquivar', (c) => {
    const ws = c.get('workspace')
    exigeGerencia(c, db.agente(c.req.param('id')))
    const a = doWs(db.agente(c.req.param('id')), ws)
    const novo = db.atualizaAgente(a.id, { arquivado: true, estado: 'dormindo' }) as Agente
    if (ws.ajustes.principalId === a.id) db.atualizaWorkspace(ws.id, { ajustes: { principalId: null } })
    db.registra({
      workspaceId: ws.id,
      tipo: 'agente.arquivado',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Archived ${a.nome}`,
      dados: { agenteId: a.id },
    })
    avisa(ws.id, { tipo: 'agente', agente: novo })
    return c.json(novo)
  })

  w.post('/agentes/:id/conversa', (c) => {
    const ws = c.get('workspace')
    const a = doWs(db.agente(c.req.param('id')), ws)
    exigeFalar(c, a)
    return c.json(motor.direta(ws.id, c.get('pessoa').id, a))
  })

  w.get('/agentes/:id/arquivos', async (c) => {
    const ws = c.get('workspace')
    const a = doWs(db.agente(c.req.param('id')), ws)
    const pasta = pastaDoAgente(cfg.DATA_DIR, a.id)
    const { readdir, mkdir, stat } = await import('node:fs/promises')
    const alvo = dentro(pasta, c.req.query('pasta') ?? '.')
    await mkdir(alvo, { recursive: true })
    const itens = await readdir(alvo, { withFileTypes: true })
    const lista = await Promise.all(
      itens.map(async (i) => ({
        nome: i.name,
        pasta: i.isDirectory(),
        tamanho: i.isDirectory() ? 0 : (await stat(`${alvo}/${i.name}`)).size,
      })),
    )
    return c.json(lista.sort((x, y) => Number(y.pasta) - Number(x.pasta) || x.nome.localeCompare(y.nome)))
  })

  w.get('/agentes/:id/arquivo', async (c) => {
    const ws = c.get('workspace')
    const a = doWs(db.agente(c.req.param('id')), ws)
    const alvo = dentro(pastaDoAgente(cfg.DATA_DIR, a.id), c.req.query('caminho') ?? '')
    const conteudo = await readFile(alvo).catch(() => null)
    if (!conteudo) throw new ErroPedido(404, 'File not found.')
    return new Response(conteudo, { headers: cabecalhosDeArquivo(alvo, conteudo) })
  })
}
