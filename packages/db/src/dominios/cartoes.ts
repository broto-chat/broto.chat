import {
  type Cartao,
  type CartaoGravado,
  EXPIRA_CARTAO_MS,
  type Id,
  type ResultadoAcaoCartao,
} from '@broto/tipos'
import { BaseBanco } from '../base'
import { type Linha, n, novoId, ou, s } from '../linhas'

export class Cartoes extends BaseBanco {
  protected paraCartao(l: Linha): CartaoGravado {
    const vencido = n(l.expires_at) <= Date.now()
    const estado = s(l.state) as CartaoGravado['estado']
    return {
      id: s(l.id),
      workspaceId: s(l.workspace_id),
      conversaId: s(l.conversation_id),
      mensagemId: ou(l.message_id),
      pessoaId: s(l.person_id),
      estado: estado === 'aberto' && vencido ? 'expirado' : estado,
      cartao: JSON.parse(s(l.content)) as Cartao,
      criadoEm: n(l.created_at),
      expiraEm: n(l.expires_at),
    }
  }

  criaCartao(d: {
    workspaceId: Id
    conversaId: Id
    mensagemId?: Id | null
    pessoaId: Id
    cartao: Cartao
  }): CartaoGravado {
    const id = novoId()
    const agora = Date.now()
    this.roda(
      'INSERT INTO cards (id, workspace_id, conversation_id, message_id, person_id, state, content, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      d.workspaceId,
      d.conversaId,
      d.mensagemId ?? null,
      d.pessoaId,
      'aberto',
      JSON.stringify(d.cartao),
      agora,
      agora + EXPIRA_CARTAO_MS,
    )
    return this.cartao(id) as CartaoGravado
  }

  cartao(id: Id): CartaoGravado | null {
    const l = this.um('SELECT * FROM cards WHERE id = ?', id)
    return l ? this.paraCartao(l) : null
  }

  ligaCartaoMensagem(id: Id, mensagemId: Id) {
    this.roda('UPDATE cards SET message_id = ? WHERE id = ?', mensagemId, id)
  }

  executaAcaoCartao(
    cartaoId: Id,
    acaoId: string,
    pessoaId: Id,
    calcula: (c: CartaoGravado) => ResultadoAcaoCartao | null,
    resolve: boolean,
  ):
    | { ok: true; resultado: ResultadoAcaoCartao; repetida: boolean }
    | { ok: false; motivo: 'sem_cartao' | 'sem_acao' | 'fechado' } {
    return this.sql.transaction(() => {
      const c = this.cartao(cartaoId)
      if (!c) return { ok: false as const, motivo: 'sem_cartao' as const }
      const antes = this.um(
        'SELECT result FROM card_actions WHERE card_id = ? AND action_id = ?',
        cartaoId,
        acaoId,
      )
      if (antes)
        return {
          ok: true as const,
          resultado: JSON.parse(s(antes.result)) as ResultadoAcaoCartao,
          repetida: true,
        }
      if (c.estado !== 'aberto') return { ok: false as const, motivo: 'fechado' as const }
      const r = calcula(c)
      if (!r) return { ok: false as const, motivo: 'sem_acao' as const }
      this.roda(
        'INSERT INTO card_actions (card_id, action_id, person_id, result, created_at) VALUES (?, ?, ?, ?, ?)',
        cartaoId,
        acaoId,
        pessoaId,
        JSON.stringify(r),
        Date.now(),
      )
      if (resolve) this.roda("UPDATE cards SET state = 'resolvido' WHERE id = ?", cartaoId)
      return { ok: true as const, resultado: r, repetida: false }
    })()
  }
}
