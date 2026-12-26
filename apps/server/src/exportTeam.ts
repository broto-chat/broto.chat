import type { Db } from '@broto/db'
import { AttachmentTable } from '@broto/db/skillAttachments'
import {
  fileWithoutSecret,
  forSkillMd,
  TEAM_FORMAT,
  type TeamPackage,
  type Workspace,
  withoutSecret,
} from '@broto/types'

export function exportTeam(db: Db, ws: Workspace): { team: TeamPackage; hidden: number } {
  const hidden = new Set<string>()
  const safe = (item: string, text: string, hide = withoutSecret) => {
    const clean = hide(text)
    if (clean.oculto) hidden.add(item)
    return clean.texto
  }
  const agents = db.agents(ws.id).filter((a) => !a.arquivado)
  const ids = new Set(agents.map((a) => a.id))
  const skills = db.skills(ws.id)
  const table = new AttachmentTable(db)
  const channels = db.channels(ws.id).filter((c) => !c.arquivada && !c.rapida)
  const channelIds = new Set(channels.map((c) => c.id))
  const team: TeamPackage = {
    formato: TEAM_FORMAT,
    versao: 1,
    origem: { app: 'broto', ref: ws.id, nome: safe(ws.id, ws.nome) },
    agentes: agents.map((a) => ({
      chave: a.id,
      nome: safe(a.id, a.nome),
      funcao: safe(a.id, a.funcao),
      instrucoes: safe(a.id, a.instrucoes),
      cor: a.cor,
      expressao: a.expressao ?? null,
      chapeu: a.chapeu ?? null,
      principal: ws.ajustes.principalId === a.id,
      habilidades: skills.filter((h) => h.agenteId === a.id).map((h) => h.id),
    })),
    habilidades: skills.map((h) => {
      const attachments = table
        .list(h.id)
        .map((f) => ({ caminho: f.caminho, conteudo: safe(h.id, f.conteudo, fileWithoutSecret) }))
      const markdown = forSkillMd({
        nome: h.nome,
        titulo: safe(h.id, h.titulo),
        descricao: safe(h.id, h.descricao),
        instrucao: safe(h.id, h.instrucao),
      })
      return { chave: h.id, markdown, ...(attachments.length ? { anexos: attachments } : {}) }
    }),
    canais: channels.map((c) => ({
      chave: c.id,
      nome: safe(c.id, c.nome),
      descricao: safe(c.id, c.descricao),
      agentes: db
        .participants(c.id)
        .filter((p) => p.tipo === 'agent' && ids.has(p.id))
        .map((p) => ({ chave: p.id, sempre: c.respostas?.[p.id] === 'sempre' })),
    })),
    rotinas: db
      .routines(ws.id)
      .filter((r) => ids.has(r.agenteId))
      .map((r) => ({
        chave: r.id,
        nome: safe(r.id, r.nome),
        agente: r.agenteId,
        instrucao: safe(r.id, r.instrucao),
        canal: r.conversaId && channelIds.has(r.conversaId) ? r.conversaId : null,
        quando: r.gatilho === 'webhook' ? 'webhook' : r.quando,
        em: r.quando === 'once' && r.proximaEm ? new Date(r.proximaEm).toISOString() : null,
        fuso: ws.ajustes.fuso,
        ativa: r.ativa,
      })),
    memorias: agents.flatMap((a) =>
      db
        .memories(a.id, 'active')
        .map((m) => ({ chave: m.id, agente: a.id, titulo: null, texto: safe(m.id, m.texto) })),
    ),
    deFora: [],
  }
  return { team, hidden: hidden.size }
}
