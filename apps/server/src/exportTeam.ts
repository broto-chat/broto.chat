import type { Db } from '@broto/db'
import { AttachmentTable } from '@broto/db/skillAttachments'
import { forSkillMd, TEAM_FORMAT, type TeamPackage, type Workspace } from '@broto/types'

export function exportaTime(db: Db, ws: Workspace): TeamPackage {
  const agents = db.agents(ws.id).filter((a) => !a.arquivado)
  const ids = new Set(agents.map((a) => a.id))
  const skills = db.skills(ws.id)
  const table = new AttachmentTable(db)
  const channels = db.channels(ws.id).filter((c) => !c.arquivada && !c.rapida)
  const channelIds = new Set(channels.map((c) => c.id))
  return {
    formato: TEAM_FORMAT,
    versao: 1,
    origem: { app: 'broto', ref: ws.id, nome: ws.nome },
    agentes: agents.map((a) => ({
      chave: a.id,
      nome: a.nome,
      funcao: a.funcao,
      instrucoes: a.instrucoes,
      cor: a.cor,
      expressao: a.expressao ?? null,
      chapeu: a.chapeu ?? null,
      principal: ws.ajustes.principalId === a.id,
      habilidades: skills.filter((h) => h.agenteId === a.id).map((h) => h.id),
    })),
    habilidades: skills.map((h) => {
      const attachments = table.list(h.id)
      return { chave: h.id, markdown: forSkillMd(h), ...(attachments.length ? { anexos: attachments } : {}) }
    }),
    canais: channels.map((c) => ({
      chave: c.id,
      nome: c.nome,
      descricao: c.descricao,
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
        nome: r.nome,
        agente: r.agenteId,
        instrucao: r.instrucao,
        canal: r.conversaId && channelIds.has(r.conversaId) ? r.conversaId : null,
        quando: r.gatilho === 'webhook' ? 'webhook' : r.quando,
        em: r.quando === 'once' && r.proximaEm ? new Date(r.proximaEm).toISOString() : null,
        fuso: ws.ajustes.fuso,
        ativa: r.ativa,
      })),
    memorias: agents.flatMap((a) =>
      db.memories(a.id, 'active').map((m) => ({ chave: m.id, agente: a.id, titulo: null, texto: m.texto })),
    ),
    deFora: [],
  }
}
