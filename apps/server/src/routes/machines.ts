import type { HealthResponse, Id } from '@broto/types'
import { z } from 'zod'
import { eventsInLanguage } from '../auditLanguage'
import { type CloudProvider, hostName, vpsCloudInit } from '../cloud'
import type { RouteContext } from '../http/context'
import { requestLanguage } from '../http/language'
import { body, ofWs, RequestError } from '../http/request'
import { listAcceptingOld } from '../http/schemas'
import { hashToken, newToken } from '../machines'

export function machinesRoutes({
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
  const machineCommand = (token: string) =>
    `curl -fsSL ${cfg.PUBLIC_URL.replace(/\/$/, '')}/api/machine/install.sh | sh -s -- --token ${token}`

  const cloudKey = async (ws: Id, n: CloudProvider) => {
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

  const cloudPrices = new Map<string, { em: number; precos: Record<string, number> }>()
  w.get('/clouds/:id/prices', async (c) => {
    const ws = c.get('workspace')
    const n = nuvens.find((x) => x.id === c.req.param('id'))
    if (!n) throw new RequestError(404, 'Unknown provider.')
    const key = `${ws.id}:${n.id}`
    const saved = cloudPrices.get(key)
    if (saved && Date.now() - saved.em < 3_600_000) return c.json(saved.precos)
    const token = await cloudKey(ws.id, n)
    if (!token) return c.json({})
    try {
      const all = await n.precoMensalEmDolar(token)
      const prices = Object.fromEntries(
        n.tamanhos.flatMap((t) => (Number.isFinite(all[t.id]) ? [[t.id, all[t.id] as number]] : [])),
      )
      cloudPrices.set(key, { em: Date.now(), precos: prices })
      return c.json(prices)
    } catch {
      return c.json({})
    }
  })

  const waitIp = async (ws: Id, machineId: Id, n: CloudProvider, token: string, externalId: string) => {
    for (let i = 0; i < 30; i++) {
      await Bun.sleep(i === 0 ? 5_000 : 10_000)
      const m = db.machine(machineId)
      if (!m?.nuvem) return
      const ip = await n.ipPublico(token, externalId).catch(() => null)
      if (ip) {
        const fresh = db.updateMachine(m.id, { nuvem: { ...m.nuvem, ip } })
        if (fresh) avisa(ws, { tipo: 'maquina', maquina: fresh })
        for (let j = 0; j < 30; j++) {
          await Bun.sleep(20_000)
          const now = db.machine(machineId)
          if (now?.estado !== 'new') return
        }
        return failedInCloud(
          ws,
          machineId,
          `The VPS is up (${ip}), but the machine did not connect within 10 minutes. It must reach this server at its public address; check the firewall, or remove and create it again.`,
        )
      }
    }
    failedInCloud(
      ws,
      machineId,
      'The VPS was not ready within 5 minutes. Check the provider dashboard; if it does not appear there, remove and create it again.',
    )
  }
  const failedInCloud = (ws: Id, machineId: Id, error: string) => {
    const m = db.machine(machineId)
    if (m?.estado !== 'new') return
    const fresh = db.updateMachine(m.id, { estado: 'error', erro: error })
    if (fresh) avisa(ws, { tipo: 'maquina', maquina: fresh })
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
    const cloud = b.tipo === 'cloud' ? nuvens.find((n) => n.id === b.provedor) : undefined
    let keyCloud: string | null = null
    if (b.tipo === 'cloud') {
      if (!cloud) throw new RequestError(400, 'Pick the cloud provider.')
      if (/^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(cfg.PUBLIC_URL))
        throw new RequestError(
          400,
          'The cloud machine needs to reach this server: set PUBLIC_URL to a public address.',
        )
      keyCloud = await cloudKey(ws.id, cloud)
      if (!keyCloud)
        throw new RequestError(400, 'Save the API key as {name} in the vault first.', { name: cloud.chave })
    }
    const token = newToken()
    const m = db.createMachine({ workspaceId: ws.id, nome: b.nome, tipo: b.tipo }, hashToken(token))
    try {
      if (cloud && keyCloud) {
        const region = b.regiao ?? cloud.regioes[0]?.id ?? ''
        const size = b.tamanho ?? cloud.tamanhos[0]?.id ?? ''
        const { idExterno } = await cloud.cria(keyCloud, {
          nome: hostName(b.nome, m.id),
          regiao: region,
          tamanho: size,
          cloudInit: vpsCloudInit(cfg.PUBLIC_URL.replace(/\/$/, ''), token),
        })
        const fresh = db.updateMachine(m.id, {
          nuvem: { provedor: cloud.id, idExterno, regiao: region, tamanho: size, ip: null },
        })
        if (fresh) Object.assign(m, fresh)
        void waitIp(ws.id, m.id, cloud, keyCloud, idExterno)
      } else if (b.tipo === 'server') {
        db.saveSecret(ws.id, `maquina:${m.id}`, await cifra.cifra(token))
        maquinas.enableInServer(m, token)
      } else if (b.tipo === 'docker') await maquinas.enableInDocker(m, token)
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
      { maquina: m, ...(b.tipo === 'connected' ? { token, comando: machineCommand(token) } : {}) },
      201,
    )
  })

  w.post('/machines/:id/token', async (c) => {
    exige(c, 'maquinas.gerenciar')
    const ws = c.get('workspace')
    const m = ofWs(db.machine(c.req.param('id')), ws)
    if (m.tipo !== 'connected') throw new RequestError(400, 'Only connected machines can rotate their token.')
    const token = newToken()
    maquinas.remove(m)
    db.updateMachine(m.id, { tokenHash: hashToken(token), estado: 'new' })
    return c.json({ token, comando: machineCommand(token) })
  })

  w.patch('/machines/:id', async (c) => {
    exige(c, 'maquinas.gerenciar')
    const ws = c.get('workspace')
    const m = ofWs(db.machine(c.req.param('id')), ws)
    const b = await body(c, z.object({ nome: z.string().trim().min(1).max(60) }))
    const fresh = db.updateMachine(m.id, b)
    if (b.nome !== m.nome)
      registraMudancaDaTela(c, {
        alvoTipo: 'maquina',
        alvoId: m.id,
        alvoNome: m.nome,
        acao: 'alterar',
        antes: { nome: m.nome },
        depois: { nome: b.nome },
      })
    if (fresh) avisa(ws.id, { tipo: 'maquina', maquina: fresh })
    return c.json(fresh)
  })

  w.delete('/machines/:id', async (c) => {
    exige(c, 'maquinas.gerenciar')
    const ws = c.get('workspace')
    const m = ofWs(db.machine(c.req.param('id')), ws)
    if (m.nuvem) {
      const n = nuvens.find((x) => x.id === m.nuvem?.provedor)
      const key = n && (await cloudKey(ws.id, n))
      if (n && key)
        await n.apaga(key, m.nuvem.idExterno).catch((e) => {
          throw new RequestError(409, 'Could not delete the VPS: {reason}', { reason: e as Error })
        })
    }
    maquinas.remove(m)
    const use = db.agents(ws.id).filter((a) => a.maquinaId === m.id)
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
      antes: { nome: m.nome, tipo: m.tipo, agentes: use.map((a) => a.id) },
      depois: { apagada: true },
    })
    for (const a of use) {
      const x = db.agent(a.id)
      if (x) avisa(ws.id, { tipo: 'agente', agente: x })
    }
    avisa(ws.id, { tipo: 'maquina', maquina: m, removida: true })
    return c.json({ ok: true })
  })

  w.get('/machines/:id/health', async (c) => {
    const m = ofWs(db.machine(c.req.param('id')), c.get('workspace'))
    if (!maquinas.enabled(m.id)) throw new RequestError(409, 'The machine is off.')
    return c.json(await maquinas.request<HealthResponse>(m.id, { tipo: 'saude' }, 10_000))
  })

  w.post('/machines/:id/restart', async (c) => {
    exige(c, 'maquinas.gerenciar')
    const ws = c.get('workspace')
    const m = ofWs(db.machine(c.req.param('id')), ws)
    if (!maquinas.enabled(m.id)) throw new RequestError(409, 'The machine is off.')
    await maquinas.request(m.id, { tipo: 'reinicia' }, 10_000)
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
      eventos: eventsInLanguage(
        requestLanguage(c),
        db.events(ws.id, 50, { tipo: 'maquina.', dado: ['maquinaId', m.id] }),
      ),
      ordens: maquinas.record(m.id).slice(0, 100),
    })
  })

  w.get('/machines/:id/screen/:agente/photo', async (c) => {
    const ws = c.get('workspace')
    const m = ofWs(db.machine(c.req.param('id')), ws)
    const a = ofWs(db.agent(c.req.param('agente')), ws)
    if (!visao(c).ve(a.id)) throw new RequestError(404, 'Not found.')
    if (!maquinas.enabled(m.id)) throw new RequestError(409, 'The machine is off.')
    const t = await maquinas.screen(m.id, a.id).catch((e) => {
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
    if (!maquinas.enabled(m.id)) return c.body(null, 204)
    const width = Math.min(960, Math.max(160, Number(c.req.query('largura')) || 480))
    const t = await maquinas.thumbnail(m.id, a.id, width).catch(() => null)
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
    return c.json(maquinas.screenState(m.id, a.id))
  })

  w.get('/machines/:id/screen/:agente/usage', async (c) => {
    const ws = c.get('workspace')
    const eu = c.get('pessoa')
    const m = ofWs(db.machine(c.req.param('id')), ws)
    const a = ofWs(db.agent(c.req.param('agente')), ws)
    if (!visao(c).ve(a.id)) throw new RequestError(404, 'Not found.')
    const WINDOW = 120_000
    const empty = { agora: Date.now(), janelaMs: WINDOW, atual: null, ultimo: null, recentes: [] }
    if (!maquinas.enabled(m.id)) return c.json(empty)
    const usage = await maquinas.screenUsage(m.id, a.id).catch(() => null)
    if (!usage) return c.json(empty)
    const now = Date.now()
    const seen = (u: { conversaId: string | null; agenteId: string; em: number; acoes: number }) => {
      const conversation = u.conversaId ? db.conversation(u.conversaId) : null
      const can =
        conversation &&
        conversation.workspaceId === ws.id &&
        db.participants(conversation.id).some((x) => x.tipo === 'person' && x.id === eu.id)
      return {
        conversaId: can ? u.conversaId : null,
        ...(can && conversation ? { conversaTitulo: conversation.nome } : {}),
        agenteId: u.agenteId,
        em: u.em,
        acoes: u.acoes,
      }
    }
    const recent = usage.recentes.filter((u) => now - u.em <= WINDOW).map(seen)
    return c.json({
      agora: now,
      janelaMs: WINDOW,
      atual: recent[0] ?? null,
      ultimo: usage.ultimo ? seen(usage.ultimo) : null,
      recentes: recent,
    })
  })
}
