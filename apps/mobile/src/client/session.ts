import type { Notice } from '@broto/types'
import { translate } from '@broto/types'
import * as Device from 'expo-device'
import { createClient, enterWithTicket } from './api'
import type { Pairing } from './link'
import { listenNotices } from './live'
import { disableNotices, enableNotices } from './notices'
import { applyNotice, change, readState, zera } from './state'
import { readSaved, type Saved, save } from './vault'

let stopListening: (() => void) | null = null
let conversationOpen: string | null = null
let reactions: ((a: Notice, conversationOpen: string | null) => void) | null = null

export const enableReactions = (f: (a: Notice, conversationOpen: string | null) => void) => {
  reactions = f
}

export const openConversation = (id: string | null) => {
  conversationOpen = id
}

async function enable(g: Saved) {
  const client = createClient(g.base, g.sessao, () => void exit())
  change((e) => ({ ...e, cliente: client, workspaceId: g.workspaceId }))
  const account = await client.conta()
  if (!account.pessoa) {
    await exit()
    return
  }
  const ws = account.workspaces.find((w) => w.id === g.workspaceId) ?? account.workspaces[0]
  if (!ws) {
    await exit()
    return
  }
  change((e) => ({ ...e, pessoa: account.pessoa, workspaceId: ws.id, nomeDoTime: ws.nome }))
  await reloadPanel()
  void enableNotices(client).catch(() => {})
  stopListening?.()
  stopListening = listenNotices(client.urlDosAvisos(ws.id), g.sessao, {
    aoAviso: (a) => {
      change((e) => applyNotice(e, a, e.pessoa?.id ?? null, conversationOpen))
      reactions?.(a, conversationOpen)
    },
    aoVoltar: () => void reloadPanel(),
    aoMudar: (onAlive) => change((e) => ({ ...e, aoVivo: onAlive })),
  })
}

export async function reloadPanel() {
  const { cliente, workspaceId } = readState()
  if (!cliente || !workspaceId) return
  const p = await cliente.painel(workspaceId)
  change((e) => ({
    ...e,
    nomeDoTime: p.workspace.nome,
    agentes: p.agentes,
    conversas: p.conversas,
    aprovacoes: p.aprovacoes,
  }))
}

export async function start() {
  const g = await readSaved()
  if (g) await enable(g).catch(() => {})
  change((e) => ({ ...e, carregando: false }))
}

export async function enter(p: Pairing) {
  const device =
    [Device.manufacturer, Device.modelName].filter(Boolean).join(' ') || translate('session.device')
  const e = await enterWithTicket(p.base, p.bilhete, device)
  const ws = e.workspaces[0]
  if (!ws) throw new Error(translate('session.noTeam'))
  const g = { base: p.base, sessao: e.sessao, workspaceId: ws.id }
  await save(g)
  await enable(g)
}

export async function exit() {
  const { cliente } = readState()
  await disableNotices(cliente)
  stopListening?.()
  stopListening = null
  await save(null)
  zera()
  await cliente?.sair().catch(() => {})
}
