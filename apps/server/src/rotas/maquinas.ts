import type { HealthResponse, Id } from '@broto/types'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { body, ofWs, RequestError } from '../http/request'
import { listAcceptingOld } from '../http/schemas'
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
}: RouteContext) {
  const comandoMaquina = (token: string) =>
    `curl -fsSL ${cfg.PUBLIC_URL.replace(/\/$/, '')}/api/machine/install.sh | sh -s -- --token ${token}`

  const chaveDaNuvem = async (ws: Id, n: ProvedorNuvem) => {
    const it = db.vaultItemByName(ws, n.chave)
    const v = it && db.vaultValue(it.id)
    return v ? await cifra.decifra(v) : null
  }

  w.get('/clouds', (c) => {
    const ws = c.get('workspace')
    return c.json({
      publico: !/^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(cfg.PUBLIC_URL),
      provedores: nuvens.map(({ id, nome, chave, regioes, tamanhos }) => ({
        id,
        nome,
        chave,
        regioes,
        tamanhos,
        temChave: Boolean(db.vaultItemByName(ws.id, chave)),
      })),
    })
  })

  const precosDaNuvem = new Map<string, { em: number; precos: Record<string, number> }>()
  w.get('/clouds/:id/prices', async (c) => {
    const ws = c.get('workspace')
    const n = nuvens.find((x) => x.id === c.req.param('id'))
    if (!n) throw new RequestError(404, 'Unknown provider.')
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
      const m = db.machine(maquinaId)
      if (!m?.nuvem) return
      const ip = await n.ipPublico(token, idExterno).catch(() => null)
      if (ip) {
        const nova = db.updateMachine(m.id, { nuvem: { ...m.nuvem, ip } })
        if (nova) avisa(ws, { tipo: 'maquina', maquina: nova })
        for (let j = 0; j < 30; j++) {
          await Bun.sleep(20_000)
          const agora = db.machine(maquinaId)
          if (agora?.estado !== 'new') return
        }
        return falhouNaNuvem(
          ws,
          maquinaId,
          `The VPS is up (${ip}), but the machine did not connect within 10 minutes. It must reach this server at its public address; check the firewall, or remove and create it again.`,
        )
      }
    }
    falhouNaNuvem(
      ws,
      maquinaId,
      'The VPS was not ready within 5 minutes. Check the provider dashboard; if it does not appear there, remove and create it again.',
    )
  }
  const falhouNaNuvem = (ws: Id, maquinaId: Id, erro: string) => {
    const m = db.machine(maquinaId)
    if (m?.estado !== 'new') return
    const nova = db.updateMachine(m.id, { estado: 'error', erro })
    if (nova) avisa(ws, { tipo: 'maquina', maquina: nova })
  }

  w.get('/machines', (c) => c.json(db.machines(c.get('workspace').id)))

  w.post('/machines', async (c) => {
    exige(c, 'maquinas.gerenciar')
    const ws = c.get('workspace')
    const b = await body(
      c,
      z.object({
        nome: z.string().trim().min(1).max(60),
        tipo: listAcceptingOld('machines.type', ['server', 'docker', 'connected', 'cloud']),
        provedor: z.enum(['digitalocean', 'hetzner']).optional(),
        regiao: z.string().max(20).optional(),
        tamanho: z.string().max(40).optional(),
      }),
    )
    const nuvem = b.tipo === 'cloud' ? nuvens.find((n) => n.id === b.provedor) : undefined
    let chaveNuvem: string | null = null
    if (b.tipo === 'cloud') {
      if (!nuvem) throw new RequestError(400, 'Pick the cloud provider.')
      if (/^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(cfg.PUBLIC_URL))
        throw new RequestError(
          400,
          'The cloud machine needs to reach this server: set PUBLIC_URL to a public address.',
        )
      chaveNuvem = await chaveDaNuvem(ws.id, nuvem)
      if (!chaveNuvem)
        throw new RequestError(400, 'Save the API key as {name} in the vault first.', { name: nuvem.chave })
    }
    const token = novoToken()
    const m = db.createMachine({ workspaceId: ws.id, nome: b.nome, tipo: b.tipo }, hashToken(token))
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
        const nova = db.updateMachine(m.id, {
          nuvem: { provedor: nuvem.id, idExterno, regiao, tamanho, ip: null },
        })
        if (nova) Object.assign(m, nova)
        void esperaIp(ws.id, m.id, nuvem, chaveNuvem, idExterno)
      } else if (b.tipo === 'server') {
        db.saveSecret(ws.id, `maquina:${m.id}`, await cifra.cifra(token))
        maquinas.ligaNoServidor(m, token)
      } else if (b.tipo === 'docker') await maquinas.ligaNoDocker(m, token)
    } catch (e) {
      db.deleteMachine(m.id)
      throw RequestError.from(400, e)
    }
    db.register({
      workspaceId: ws.id,
      tipo: 'maquina.criada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Created the machine ${m.nome}`,
      dados: { maquinaId: m.id, tipo: m.tipo },
    })
    avisa(ws.id, { tipo: 'maquina', maquina: m })
    return c.json(
      { maquina: m, ...(b.tipo === 'connected' ? { token, comando: comandoMaquina(token) } : {}) },
      201,
    )
  })

  w.post('/machines/:id/token', async (c) => {
    exige(c, 'maquinas.gerenciar')
    const ws = c.get('workspace')
    const m = ofWs(db.machine(c.req.param('id')), ws)
    if (m.tipo !== 'connected') throw new RequestError(400, 'Only connected machines can rotate their token.')
    const token = novoToken()
    maquinas.remove(m)
    db.updateMachine(m.id, { tokenHash: hashToken(token), estado: 'new' })
    return c.json({ token, comando: comandoMaquina(token) })
  })

  w.patch('/machines/:id', async (c) => {
    exige(c, 'maquinas.gerenciar')
    const ws = c.get('workspace')
    const m = ofWs(db.machine(c.req.param('id')), ws)
    const b = await body(c, z.object({ nome: z.string().trim().min(1).max(60) }))
    const nova = db.updateMachine(m.id, b)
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

  w.delete('/machines/:id', async (c) => {
    exige(c, 'maquinas.gerenciar')
    const ws = c.get('workspace')
    const m = ofWs(db.machine(c.req.param('id')), ws)
    if (m.nuvem) {
      const n = nuvens.find((x) => x.id === m.nuvem?.provedor)
      const chave = n && (await chaveDaNuvem(ws.id, n))
      if (n && chave)
        await n.apaga(chave, m.nuvem.idExterno).catch((e) => {
          throw new RequestError(409, 'Could not delete the VPS: {reason}', { reason: e as Error })
        })
    }
    maquinas.remove(m)
    const usam = db.agents(ws.id).filter((a) => a.maquinaId === m.id)
    db.deleteMachine(m.id)
    if (db.workspace(ws.id)?.ajustes.maquinaPadraoId === m.id) {
      db.updateWorkspace(ws.id, { ajustes: { maquinaPadraoId: null } })
      avisa(ws.id, { tipo: 'workspace' })
    }
    db.deleteSecret(ws.id, `maquina:${m.id}`)
    registraMudancaDaTela(c, {
      alvoTipo: 'maquina',
      alvoId: m.id,
      alvoNome: m.nome,
      acao: 'apagar',
      antes: { nome: m.nome, tipo: m.tipo, agentes: usam.map((a) => a.id) },
      depois: { apagada: true },
    })
    for (const a of usam) {
      const x = db.agent(a.id)
      if (x) avisa(ws.id, { tipo: 'agente', agente: x })
    }
    avisa(ws.id, { tipo: 'maquina', maquina: m, removida: true })
    return c.json({ ok: true })
  })

  w.get('/machines/:id/health', async (c) => {
    const m = ofWs(db.machine(c.req.param('id')), c.get('workspace'))
    if (!maquinas.ligada(m.id)) throw new RequestError(409, 'The machine is off.')
    return c.json(await maquinas.pede<HealthResponse>(m.id, { tipo: 'saude' }, 10_000))
  })

  w.post('/machines/:id/restart', async (c) => {
    exige(c, 'maquinas.gerenciar')
    const ws = c.get('workspace')
    const m = ofWs(db.machine(c.req.param('id')), ws)
    if (!maquinas.ligada(m.id)) throw new RequestError(409, 'The machine is off.')
    await maquinas.pede(m.id, { tipo: 'reinicia' }, 10_000)
    db.register({
      workspaceId: ws.id,
      tipo: 'maquina.reiniciada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Restarted ${m.nome}`,
      dados: { maquinaId: m.id },
    })
    return c.json({ ok: true })
  })

  w.get('/machines/:id/log', (c) => {
    const ws = c.get('workspace')
    const m = ofWs(db.machine(c.req.param('id')), ws)
    return c.json({
      eventos: db.events(ws.id, 50, { tipo: 'maquina.', dado: ['maquinaId', m.id] }),
      ordens: maquinas.registro(m.id).slice(0, 100),
    })
  })

  w.get('/machines/:id/screen/:agente/photo', async (c) => {
    const ws = c.get('workspace')
    const m = ofWs(db.machine(c.req.param('id')), ws)
    const a = ofWs(db.agent(c.req.param('agente')), ws)
    if (!visao(c).ve(a.id)) throw new RequestError(404, 'Not found.')
    if (!maquinas.ligada(m.id)) throw new RequestError(409, 'The machine is off.')
    const t = await maquinas.tela(m.id, a.id).catch((e) => {
      throw RequestError.from(409, e)
    })
    return new Response(Buffer.from(t.png, 'base64'), {
      headers: { 'content-type': 'image/png', 'cache-control': 'no-store' },
    })
  })

  w.get('/machines/:id/screen/:agente/thumbnail', async (c) => {
    const ws = c.get('workspace')
    const m = ofWs(db.machine(c.req.param('id')), ws)
    const a = ofWs(db.agent(c.req.param('agente')), ws)
    if (!visao(c).ve(a.id)) throw new RequestError(404, 'Not found.')
    if (!maquinas.ligada(m.id)) return c.body(null, 204)
    const largura = Math.min(960, Math.max(160, Number(c.req.query('largura')) || 480))
    const t = await maquinas.miniatura(m.id, a.id, largura).catch(() => null)
    if (!t) return c.body(null, 204)
    return new Response(Buffer.from(t.jpg, 'base64'), {
      headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store' },
    })
  })

  w.get('/machines/:id/screen/:agente', (c) => {
    const ws = c.get('workspace')
    const m = ofWs(db.machine(c.req.param('id')), ws)
    const a = ofWs(db.agent(c.req.param('agente')), ws)
    if (!visao(c).ve(a.id)) throw new RequestError(404, 'Not found.')
    return c.json(maquinas.estadoTela(m.id, a.id))
  })

  w.get('/machines/:id/screen/:agente/usage', async (c) => {
    const ws = c.get('workspace')
    const eu = c.get('pessoa')
    const m = ofWs(db.machine(c.req.param('id')), ws)
    const a = ofWs(db.agent(c.req.param('agente')), ws)
    if (!visao(c).ve(a.id)) throw new RequestError(404, 'Not found.')
    const JANELA = 120_000
    const vazio = { agora: Date.now(), janelaMs: JANELA, atual: null, ultimo: null, recentes: [] }
    if (!maquinas.ligada(m.id)) return c.json(vazio)
    const uso = await maquinas.usoDaTela(m.id, a.id).catch(() => null)
    if (!uso) return c.json(vazio)
    const agora = Date.now()
    const visto = (u: { conversaId: string | null; agenteId: string; em: number; acoes: number }) => {
      const conv = u.conversaId ? db.conversation(u.conversaId) : null
      const pode =
        conv &&
        conv.workspaceId === ws.id &&
        db.participants(conv.id).some((x) => x.tipo === 'person' && x.id === eu.id)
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
