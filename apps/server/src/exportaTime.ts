import type { Banco } from '@broto/db'
import { TabelaAnexos } from '@broto/db/anexosDaHabilidade'
import { FORMATO_TIME, type PacoteDeTime, paraSkillMd, type Workspace } from '@broto/tipos'

export function exportaTime(db: Banco, ws: Workspace): PacoteDeTime {
  const agentes = db.agentes(ws.id).filter((a) => !a.arquivado)
  const ids = new Set(agentes.map((a) => a.id))
  const habilidades = db.habilidades(ws.id)
  const tabela = new TabelaAnexos(db)
  const canais = db.canais(ws.id).filter((c) => !c.arquivada && !c.rapida)
  const canalIds = new Set(canais.map((c) => c.id))
  return {
    formato: FORMATO_TIME,
    versao: 1,
    origem: { app: 'broto', ref: ws.id, nome: ws.nome },
    agentes: agentes.map((a) => ({
      chave: a.id,
      nome: a.nome,
      funcao: a.funcao,
      instrucoes: a.instrucoes,
      cor: a.cor,
      expressao: a.expressao ?? null,
      chapeu: a.chapeu ?? null,
      principal: ws.ajustes.principalId === a.id,
      habilidades: habilidades.filter((h) => h.agenteId === a.id).map((h) => h.id),
    })),
    habilidades: habilidades.map((h) => {
      const anexos = tabela.lista(h.id)
      return { chave: h.id, markdown: paraSkillMd(h), ...(anexos.length ? { anexos } : {}) }
    }),
    canais: canais.map((c) => ({
      chave: c.id,
      nome: c.nome,
      descricao: c.descricao,
      agentes: db
        .participantes(c.id)
        .filter((p) => p.tipo === 'agente' && ids.has(p.id))
        .map((p) => ({ chave: p.id, sempre: c.respostas?.[p.id] === 'sempre' })),
    })),
    rotinas: db
      .rotinas(ws.id)
      .filter((r) => ids.has(r.agenteId))
      .map((r) => ({
        chave: r.id,
        nome: r.nome,
        agente: r.agenteId,
        instrucao: r.instrucao,
        canal: r.conversaId && canalIds.has(r.conversaId) ? r.conversaId : null,
        quando: r.gatilho === 'webhook' ? 'webhook' : r.quando,
        em: r.quando === 'uma vez' && r.proximaEm ? new Date(r.proximaEm).toISOString() : null,
        fuso: ws.ajustes.fuso,
        ativa: r.ativa,
      })),
    memorias: agentes.flatMap((a) =>
      db.memorias(a.id, 'ativa').map((m) => ({ chave: m.id, agente: a.id, titulo: null, texto: m.texto })),
    ),
    deFora: [],
  }
}
