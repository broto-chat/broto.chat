import type { Id, RespostaSaude } from '@broto/tipos'
import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { corpo, doWs, ErroPedido } from '../http/pedido'
import { hashToken, novoToken } from '../maquinas'
import { cloudInitDaVps, nomeDeHost, type ProvedorNuvem } from '../nuvem'

export function rotas({
  w,
  cfg,
  db,
  cifra,
  avisa,
  maquinas,
  nuvens,
  visao,
  registraMudancaDaTela,
  exige,
}: Contexto) {
  const comandoMaquina = (token: string) =>
    `curl -fsSL ${cfg.PUBLIC_URL.replace(/\/$/, '')}/api/maquina/instalar.sh | sh -s -- --token ${token}`

  const chaveDaNuvem = async (ws: Id, n: ProvedorNuvem) => {
    const it = db.itemCofrePorNome(ws, n.chave)
    const v = it && db.valorCofre(it.id)
    return v ? await cifra.decifra(v) : null
  }

  w.get('/nuvens', (c) => {
    const ws = c.get('workspace')
    return c.json({
      publico: !/^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(cfg.PUBLIC_URL),
      provedores: nuvens.map(({ id, nome, chave, regioes, tamanhos }) => ({
        id,
        nome,
        chave,
        regioes,
        tamanhos,
        temChave: Boolean(db.itemCofrePorNome(ws.id, chave)),
      })),
    })
  })

  const precosDaNuvem = new Map<string, { em: number; precos: Record<string, number> }>()
  w.get('/nuvens/:id/precos', async (c) => {
    const ws = c.get('workspace')
    const n = nuvens.find((x) => x.id === c.req.param('id'))
    if (!n) throw new ErroPedido(404, 'Provedor desconhecido.')
    const chave = `${ws.id}:${n.id}`
    const guardado = precosDaNuvem.get(chave)
    if (guardado && Date.now() - guardado.em < 3_600_000) return c.json(guardado.precos)
    const token = await chaveDaNuvem(ws.id, n)
    if (!token) return c.json({})
    try {
      const todos = await n.precoMensalEmDolar(token)
      const precos = Object.fromEntries(
        n.tamanhos.flatMap((t) => (Number.isFinite(todos[t.id]) ? [[t.id, todos[t.id] as number]] : [])),
      )
      precosDaNuvem.set(chave, { em: Date.now(), precos })
      return c.json(precos)
    } catch {
      return c.json({})
    }
  })

  const esperaIp = async (ws: Id, maquinaId: Id, n: ProvedorNuvem, token: string, idExterno: string) => {
    for (let i = 0; i < 30; i++) {
      await Bun.sleep(i === 0 ? 5_000 : 10_000)
      const m = db.maquina(maquinaId)
      if (!m?.nuvem) return
      const ip = await n.ipPublico(token, idExterno).catch(() => null)
      if (ip) {
        const nova = db.atualizaMaquina(m.id, { nuvem: { ...m.nuvem, ip } })
        if (nova) avisa(ws, { tipo: 'maquina', maquina: nova })
        for (let j = 0; j < 30; j++) {
          await Bun.sleep(20_000)
          const agora = db.maquina(maquinaId)
          if (agora?.estado !== 'nova') return
        }
        return falhouNaNuvem(
          ws,
          maquinaId,
          `A VPS ligou (${ip}), mas a máquina não se conectou em 10 minutos. Ela precisa alcançar este servidor pelo endereço público dele; confira o firewall, ou remova e crie de novo.`,
        )
      }
    }
    falhouNaNuvem(
      ws,
      maquinaId,
      'A VPS não ficou pronta em 5 minutos. Confira no painel do provedor; se ela não aparecer lá, remova e crie de novo.',
    )
  }
  const falhouNaNuvem = (ws: Id, maquinaId: Id, erro: string) => {
    const m = db.maquina(maquinaId)
    if (m?.estado !== 'nova') return
    const nova = db.atualizaMaquina(m.id, { estado: 'erro', erro })
    if (nova) avisa(ws, { tipo: 'maquina', maquina: nova })
  }

  w.get('/maquinas', (c) => c.json(db.maquinas(c.get('workspace').id)))

  w.post('/maquinas', async (c) => {
    exige(c, 'maquinas.gerenciar')
    const ws = c.get('workspace')
    const b = await corpo(
      c,
      z.object({
        nome: z.string().trim().min(1).max(60),
        tipo: z.enum(['servidor', 'docker', 'conectada', 'nuvem']),
        provedor: z.enum(['digitalocean', 'hetzner']).optional(),
        regiao: z.string().max(20).optional(),
        tamanho: z.string().max(40).optional(),
      }),
    )
    const nuvem = b.tipo === 'nuvem' ? nuvens.find((n) => n.id === b.provedor) : undefined
    let chaveNuvem: string | null = null
    if (b.tipo === 'nuvem') {
      if (!nuvem) throw new ErroPedido(400, 'Escolha o provedor de nuvem.')
      if (/^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(cfg.PUBLIC_URL))
        throw new ErroPedido(
          400,
          'A máquina na nuvem precisa chegar até este servidor: defina PUBLIC_URL com um endereço público.',
        )
      chaveNuvem = await chaveDaNuvem(ws.id, nuvem)
      if (!chaveNuvem) throw new ErroPedido(400, `Guarde a chave da API em ${nuvem.chave} no cofre antes.`)
    }
    const token = novoToken()
    const m = db.criaMaquina({ workspaceId: ws.id, nome: b.nome, tipo: b.tipo }, hashToken(token))
    try {
      if (nuvem && chaveNuvem) {
        const regiao = b.regiao ?? nuvem.regioes[0]?.id ?? ''
        const tamanho = b.tamanho ?? nuvem.tamanhos[0]?.id ?? ''
        const { idExterno } = await nuvem.cria(chaveNuvem, {
          nome: nomeDeHost(b.nome, m.id),
          regiao,
          tamanho,
          cloudInit: cloudInitDaVps(cfg.PUBLIC_URL.replace(/\/$/, ''), token),
        })
        const nova = db.atualizaMaquina(m.id, {
          nuvem: { provedor: nuvem.id, idExterno, regiao, tamanho, ip: null },
        })
        if (nova) Object.assign(m, nova)
        void esperaIp(ws.id, m.id, nuvem, chaveNuvem, idExterno)
      } else if (b.tipo === 'servidor') {
        db.guardaSegredo(ws.id, `maquina:${m.id}`, await cifra.cifra(token))
        maquinas.ligaNoServidor(m, token)
      } else if (b.tipo === 'docker') await maquinas.ligaNoDocker(m, token)
    } catch (e) {
      db.apagaMaquina(m.id)
      throw new ErroPedido(400, (e as Error).message)
    }
    db.registra({
      workspaceId: ws.id,
      tipo: 'maquina.criada',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Criou a máquina ${m.nome}`,
      dados: { maquinaId: m.id, tipo: m.tipo },
    })
    avisa(ws.id, { tipo: 'maquina', maquina: m })
    return c.json(
      { maquina: m, ...(b.tipo === 'conectada' ? { token, comando: comandoMaquina(token) } : {}) },
      201,
    )
  })

  w.post('/maquinas/:id/token', async (c) => {
    exige(c, 'maquinas.gerenciar')
    const ws = c.get('workspace')
    const m = doWs(db.maquina(c.req.param('id')), ws)
    if (m.tipo !== 'conectada') throw new ErroPedido(400, 'Só máquinas conectadas trocam de token.')
    const token = novoToken()
    maquinas.remove(m)
    db.atualizaMaquina(m.id, { tokenHash: hashToken(token), estado: 'nova' })
    return c.json({ token, comando: comandoMaquina(token) })
  })

  w.patch('/maquinas/:id', async (c) => {
    exige(c, 'maquinas.gerenciar')
    const ws = c.get('workspace')
    const m = doWs(db.maquina(c.req.param('id')), ws)
    const b = await corpo(c, z.object({ nome: z.string().trim().min(1).max(60) }))
    const nova = db.atualizaMaquina(m.id, b)
    if (b.nome !== m.nome)
      registraMudancaDaTela(c, {
        alvoTipo: 'maquina',
        alvoId: m.id,
        alvoNome: m.nome,
        acao: 'alterar',
        antes: { nome: m.nome },
        depois: { nome: b.nome },
      })
    if (nova) avisa(ws.id, { tipo: 'maquina', maquina: nova })
    return c.json(nova)
  })

  w.delete('/maquinas/:id', async (c) => {
    exige(c, 'maquinas.gerenciar')
    const ws = c.get('workspace')
    const m = doWs(db.maquina(c.req.param('id')), ws)
    if (m.nuvem) {
      const n = nuvens.find((x) => x.id === m.nuvem?.provedor)
      const chave = n && (await chaveDaNuvem(ws.id, n))
      if (n && chave)
        await n.apaga(chave, m.nuvem.idExterno).catch((e) => {
          throw new ErroPedido(409, `Não consegui apagar a VPS: ${(e as Error).message}`)
        })
    }
    maquinas.remove(m)
    const usam = db.agentes(ws.id).filter((a) => a.maquinaId === m.id)
    db.apagaMaquina(m.id)
    if (db.workspace(ws.id)?.ajustes.maquinaPadraoId === m.id) {
      db.atualizaWorkspace(ws.id, { ajustes: { maquinaPadraoId: null } })
      avisa(ws.id, { tipo: 'workspace' })
    }
    db.apagaSegredo(ws.id, `maquina:${m.id}`)
    registraMudancaDaTela(c, {
      alvoTipo: 'maquina',
      alvoId: m.id,
      alvoNome: m.nome,
      acao: 'apagar',
      antes: { nome: m.nome, tipo: m.tipo, agentes: usam.map((a) => a.id) },
      depois: { apagada: true },
    })
    for (const a of usam) {
      const x = db.agente(a.id)
      if (x) avisa(ws.id, { tipo: 'agente', agente: x })
    }
    avisa(ws.id, { tipo: 'maquina', maquina: m, removida: true })
    return c.json({ ok: true })
  })

  w.get('/maquinas/:id/saude', async (c) => {
    const m = doWs(db.maquina(c.req.param('id')), c.get('workspace'))
    if (!maquinas.ligada(m.id)) throw new ErroPedido(409, 'A máquina está desligada.')
    return c.json(await maquinas.pede<RespostaSaude>(m.id, { tipo: 'saude' }, 10_000))
  })

  w.post('/maquinas/:id/reiniciar', async (c) => {
    exige(c, 'maquinas.gerenciar')
    const ws = c.get('workspace')
    const m = doWs(db.maquina(c.req.param('id')), ws)
    if (!maquinas.ligada(m.id)) throw new ErroPedido(409, 'A máquina está desligada.')
    await maquinas.pede(m.id, { tipo: 'reinicia' }, 10_000)
    db.registra({
      workspaceId: ws.id,
      tipo: 'maquina.reiniciada',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Reiniciou ${m.nome}`,
      dados: { maquinaId: m.id },
    })
    return c.json({ ok: true })
  })

  w.get('/maquinas/:id/registro', (c) => {
    const ws = c.get('workspace')
    const m = doWs(db.maquina(c.req.param('id')), ws)
    return c.json({
      eventos: db.eventos(ws.id, 50, { tipo: 'maquina.', dado: ['maquinaId', m.id] }),
      ordens: maquinas.registro(m.id).slice(0, 100),
    })
  })

  w.get('/maquinas/:id/tela/:agente/foto', async (c) => {
    const ws = c.get('workspace')
    const m = doWs(db.maquina(c.req.param('id')), ws)
    const a = doWs(db.agente(c.req.param('agente')), ws)
    if (!visao(c).ve(a.id)) throw new ErroPedido(404, 'Não encontrado.')
    if (!maquinas.ligada(m.id)) throw new ErroPedido(409, 'A máquina está desligada.')
    const t = await maquinas.tela(m.id, a.id).catch((e) => {
      throw new ErroPedido(409, (e as Error).message)
    })
    return new Response(Buffer.from(t.png, 'base64'), {
      headers: { 'content-type': 'image/png', 'cache-control': 'no-store' },
    })
  })

  w.get('/maquinas/:id/tela/:agente/miniatura', async (c) => {
    const ws = c.get('workspace')
    const m = doWs(db.maquina(c.req.param('id')), ws)
    const a = doWs(db.agente(c.req.param('agente')), ws)
    if (!visao(c).ve(a.id)) throw new ErroPedido(404, 'Não encontrado.')
    if (!maquinas.ligada(m.id)) return c.body(null, 204)
    const largura = Math.min(960, Math.max(160, Number(c.req.query('largura')) || 480))
    const t = await maquinas.miniatura(m.id, a.id, largura).catch(() => null)
    if (!t) return c.body(null, 204)
    return new Response(Buffer.from(t.jpg, 'base64'), {
      headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store' },
    })
  })

  w.get('/maquinas/:id/tela/:agente', (c) => {
    const ws = c.get('workspace')
    const m = doWs(db.maquina(c.req.param('id')), ws)
    const a = doWs(db.agente(c.req.param('agente')), ws)
    if (!visao(c).ve(a.id)) throw new ErroPedido(404, 'Não encontrado.')
    return c.json(maquinas.estadoTela(m.id, a.id))
  })

  w.get('/maquinas/:id/tela/:agente/uso', async (c) => {
    const ws = c.get('workspace')
    const eu = c.get('pessoa')
    const m = doWs(db.maquina(c.req.param('id')), ws)
    const a = doWs(db.agente(c.req.param('agente')), ws)
    if (!visao(c).ve(a.id)) throw new ErroPedido(404, 'Não encontrado.')
    const JANELA = 120_000
    const vazio = { agora: Date.now(), janelaMs: JANELA, atual: null, ultimo: null, recentes: [] }
    if (!maquinas.ligada(m.id)) return c.json(vazio)
    const uso = await maquinas.usoDaTela(m.id, a.id).catch(() => null)
    if (!uso) return c.json(vazio)
    const agora = Date.now()
    const visto = (u: { conversaId: string | null; agenteId: string; em: number; acoes: number }) => {
      const conv = u.conversaId ? db.conversa(u.conversaId) : null
      const pode =
        conv &&
        conv.workspaceId === ws.id &&
        db.participantes(conv.id).some((x) => x.tipo === 'pessoa' && x.id === eu.id)
      return {
        conversaId: pode ? u.conversaId : null,
        ...(pode && conv ? { conversaTitulo: conv.nome } : {}),
        agenteId: u.agenteId,
        em: u.em,
        acoes: u.acoes,
      }
    }
    const recentes = uso.recentes.filter((u) => agora - u.em <= JANELA).map(visto)
    return c.json({
      agora,
      janelaMs: JANELA,
      atual: recentes[0] ?? null,
      ultimo: uso.ultimo ? visto(uso.ultimo) : null,
      recentes,
    })
  })
}
