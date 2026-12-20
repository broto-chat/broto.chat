import {
  type AutoriaPr,
  type Id,
  type PapelAutoria,
  VEREDITO_VALE_POR_MS,
  type VereditoPr,
} from '@broto/tipos'
import { BaseBanco } from '../base'
import { type Linha, n, novoId, ou, s } from '../linhas'

const ondeDoRamo = (ramo: string) => `ramo:${ramo}`
const ondeDoPatch = (patchId: string) => `patch:${patchId}`

const paraAutoria = (l: Linha): AutoriaPr => {
  const onde = s(l.onde)
  return {
    workspaceId: s(l.workspace_id),
    repositorio: s(l.repositorio),
    ramo: onde.startsWith('ramo:') ? onde.slice(5) : null,
    patchId: onde.startsWith('patch:') ? onde.slice(6) : null,
    agenteId: s(l.agente_id),
    papel: s(l.papel) as PapelAutoria,
    numero: ou<number>(l.numero),
    em: n(l.ultimo_em),
  }
}

const paraVeredito = (l: Linha): VereditoPr => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  repositorio: s(l.repositorio),
  numero: n(l.numero),
  ramo: s(l.ramo),
  patchId: s(l.patch_id),
  sha: s(l.sha),
  verificadorId: s(l.verificador_id),
  verificador: s(l.verificador),
  aprovado: n(l.aprovado) === 1,
  motivo: s(l.motivo),
  auditoria: s(l.auditoria),
  prova: s(l.prova),
  em: n(l.em),
  valeAte: n(l.vale_ate),
})

export class Verificacoes extends BaseBanco {
  anotaAutoria(
    d: {
      workspaceId: Id
      repositorio: string
      agenteId: Id
      papel: PapelAutoria
      ramo?: string | null
      patchId?: string | null
      numero?: number | null
    },
    em = Date.now(),
  ) {
    const repositorio = d.repositorio.toLowerCase()
    const lugares = [...(d.ramo ? [ondeDoRamo(d.ramo)] : []), ...(d.patchId ? [ondeDoPatch(d.patchId)] : [])]
    for (const onde of lugares)
      this.roda(
        `INSERT INTO pr_autoria (workspace_id, repositorio, onde, agente_id, papel, numero, primeiro_em, ultimo_em)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (repositorio, onde, agente_id, papel, workspace_id)
         DO UPDATE SET ultimo_em = excluded.ultimo_em, numero = coalesce(excluded.numero, numero)`,
        d.workspaceId,
        repositorio,
        onde,
        d.agenteId,
        d.papel,
        d.numero ?? null,
        em,
        em,
      )
  }

  autoriaDoPr(repositorio: string, ramos: string[], patchId: string | null): AutoriaPr[] {
    const lugares = [...new Set(ramos.filter(Boolean))].map(ondeDoRamo)
    if (patchId) lugares.push(ondeDoPatch(patchId))
    if (!lugares.length) return []
    return this.todos(
      `SELECT * FROM pr_autoria WHERE repositorio = ? AND onde IN (${lugares.map(() => '?').join(', ')})
       ORDER BY primeiro_em`,
      repositorio.toLowerCase(),
      ...lugares,
    ).map(paraAutoria)
  }

  autoriaRecente(workspaceId: Id, desde: number): AutoriaPr[] {
    return this.todos(
      'SELECT * FROM pr_autoria WHERE workspace_id = ? AND ultimo_em >= ? ORDER BY primeiro_em LIMIT 2000',
      workspaceId,
      desde,
    ).map(paraAutoria)
  }

  anotaVereditoPr(
    d: Omit<VereditoPr, 'id' | 'em' | 'valeAte'>,
    em = Date.now(),
    valeMs = VEREDITO_VALE_POR_MS,
  ): VereditoPr {
    const id = novoId()
    this.roda(
      `INSERT INTO pr_vereditos (id, workspace_id, repositorio, numero, ramo, patch_id, sha, verificador_id, verificador,
        aprovado, motivo, auditoria, prova, em, vale_ate) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.repositorio.toLowerCase(),
      d.numero,
      d.ramo,
      d.patchId,
      d.sha,
      d.verificadorId,
      d.verificador,
      d.aprovado ? 1 : 0,
      d.motivo,
      d.auditoria,
      d.prova,
      em,
      em + valeMs,
    )
    return paraVeredito(this.um('SELECT * FROM pr_vereditos WHERE id = ?', id) as Linha)
  }

  vereditosValidos(workspaceId: Id, repositorio: string, patchId: string, agora = Date.now()): VereditoPr[] {
    return this.todos(
      `SELECT * FROM pr_vereditos WHERE workspace_id = ? AND repositorio = ? AND patch_id = ? AND vale_ate > ?
       ORDER BY em, rowid`,
      workspaceId,
      repositorio.toLowerCase(),
      patchId,
      agora,
    ).map(paraVeredito)
  }

  vereditosRecentes(workspaceId: Id, desde: number): VereditoPr[] {
    return this.todos(
      'SELECT * FROM pr_vereditos WHERE workspace_id = ? AND em >= ? ORDER BY em DESC, rowid DESC LIMIT 500',
      workspaceId,
      desde,
    ).map(paraVeredito)
  }
}
