import type { Notice } from '@broto/types'
import { translate } from '@broto/types'
import * as Device from 'expo-device'
import { ouveAvisos } from './aoVivo'
import { criaCliente, entraComBilhete } from './api'
import { desligaAvisos, ligaAvisos } from './avisos'
import { type Guardado, guarda, leGuardado } from './cofre'
import { aplicaAviso, leEstado, muda, zera } from './estado'
import type { Pareamento } from './link'

let paraDeOuvir: (() => void) | null = null
let conversaAberta: string | null = null
let reacoes: ((a: Notice, conversaAberta: string | null) => void) | null = null

export const ligaReacoes = (f: (a: Notice, conversaAberta: string | null) => void) => {
  reacoes = f
}

export const abreConversa = (id: string | null) => {
  conversaAberta = id
}

async function liga(g: Guardado) {
  const cliente = criaCliente(g.base, g.sessao, () => void sai())
  muda((e) => ({ ...e, cliente, workspaceId: g.workspaceId }))
  const conta = await cliente.conta()
  if (!conta.pessoa) {
    await sai()
    return
  }
  const ws = conta.workspaces.find((w) => w.id === g.workspaceId) ?? conta.workspaces[0]
  if (!ws) {
    await sai()
    return
  }
  muda((e) => ({ ...e, pessoa: conta.pessoa, workspaceId: ws.id, nomeDoTime: ws.nome }))
  await relePainel()
  void ligaAvisos(cliente).catch(() => {})
  paraDeOuvir?.()
  paraDeOuvir = ouveAvisos(cliente.urlDosAvisos(ws.id), g.sessao, {
    aoAviso: (a) => {
      muda((e) => aplicaAviso(e, a, e.pessoa?.id ?? null, conversaAberta))
      reacoes?.(a, conversaAberta)
    },
    aoVoltar: () => void relePainel(),
    aoMudar: (aoVivo) => muda((e) => ({ ...e, aoVivo })),
  })
}

export async function relePainel() {
  const { cliente, workspaceId } = leEstado()
  if (!cliente || !workspaceId) return
  const p = await cliente.painel(workspaceId)
  muda((e) => ({
    ...e,
    nomeDoTime: p.workspace.nome,
    agentes: p.agentes,
    conversas: p.conversas,
    aprovacoes: p.aprovacoes,
  }))
}

export async function comeca() {
  const g = await leGuardado()
  if (g) await liga(g).catch(() => {})
  muda((e) => ({ ...e, carregando: false }))
}

export async function entra(p: Pareamento) {
  const aparelho =
    [Device.manufacturer, Device.modelName].filter(Boolean).join(' ') || translate('session.device')
  const e = await entraComBilhete(p.base, p.bilhete, aparelho)
  const ws = e.workspaces[0]
  if (!ws) throw new Error(translate('session.noTeam'))
  const g = { base: p.base, sessao: e.sessao, workspaceId: ws.id }
  await guarda(g)
  await liga(g)
}

export async function sai() {
  const { cliente } = leEstado()
  await desligaAvisos(cliente)
  paraDeOuvir?.()
  paraDeOuvir = null
  await guarda(null)
  zera()
  await cliente?.sair().catch(() => {})
}
