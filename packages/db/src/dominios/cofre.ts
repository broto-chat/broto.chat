import type { ContaIa, Id, ItemCofre } from '@broto/tipos'
import { BaseBanco } from '../base'
import { n, novoId, paraContaIa, paraItemCofre, s } from '../linhas'

export class Cofre extends BaseBanco {
  criaItemCofre(
    d: Pick<
      ItemCofre,
      'workspaceId' | 'tipo' | 'nome' | 'site' | 'usuario' | 'descricao' | 'agentes' | 'criadoPor'
    > &
      Partial<Pick<ItemCofre, 'expiraEm'>>,
    valorCifrado: string,
  ): ItemCofre {
    const id = novoId()
    const agora = Date.now()
    this.roda(
      `INSERT INTO cofre (id, workspace_id, tipo, nome, site, usuario, descricao, valor, agentes, criado_por, criado_em,
        atualizado_em, expira_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.tipo,
      d.nome.trim(),
      d.site,
      d.usuario,
      d.descricao,
      valorCifrado,
      d.agentes ? JSON.stringify(d.agentes) : null,
      d.criadoPor,
      agora,
      agora,
      d.expiraEm ?? null,
    )
    return this.itemCofre(id) as ItemCofre
  }

  itemCofre(id: Id): ItemCofre | null {
    const l = this.um('SELECT * FROM cofre WHERE id = ?', id)
    return l ? paraItemCofre(l) : null
  }

  itemCofrePorNome(workspaceId: Id, nome: string): ItemCofre | null {
    const l = this.um(
      'SELECT * FROM cofre WHERE workspace_id = ? AND lower(nome) = lower(?)',
      workspaceId,
      nome,
    )
    return l ? paraItemCofre(l) : null
  }

  cofre(workspaceId: Id): ItemCofre[] {
    return this.todos('SELECT * FROM cofre WHERE workspace_id = ? ORDER BY tipo, nome', workspaceId).map(
      paraItemCofre,
    )
  }

  valorCofre(id: Id): string | null {
    const l = this.um('SELECT valor FROM cofre WHERE id = ?', id)
    return l ? s(l.valor) : null
  }

  atualizaItemCofre(
    id: Id,
    d: Partial<Pick<ItemCofre, 'nome' | 'site' | 'usuario' | 'descricao' | 'agentes' | 'expiraEm'>> & {
      valorCifrado?: string
    },
  ): ItemCofre | null {
    const it = this.itemCofre(id)
    if (!it) return null
    const x = { ...it, ...Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) }
    this.roda(
      'UPDATE cofre SET nome = ?, site = ?, usuario = ?, descricao = ?, agentes = ?, atualizado_em = ? WHERE id = ?',
      x.nome,
      x.site,
      x.usuario,
      x.descricao,
      x.agentes ? JSON.stringify(x.agentes) : null,
      Date.now(),
      id,
    )
    if (d.valorCifrado) this.roda('UPDATE cofre SET valor = ? WHERE id = ?', d.valorCifrado, id)
    if (d.expiraEm !== undefined) this.roda('UPDATE cofre SET expira_em = ? WHERE id = ?', d.expiraEm, id)
    return this.itemCofre(id)
  }

  marcaUsoCofre(id: Id) {
    this.roda('UPDATE cofre SET usado_em = ? WHERE id = ?', Date.now(), id)
  }

  apagaItemCofre(id: Id) {
    this.roda('DELETE FROM cofre WHERE id = ?', id)
  }

  criaContaIa(
    d: Pick<ContaIa, 'workspaceId' | 'provedor' | 'apelido' | 'email' | 'plano' | 'ultimos4' | 'criadoPor'> &
      Partial<Pick<ContaIa, 'id' | 'runtime' | 'enderecoBase' | 'modelo'>>,
  ): ContaIa {
    const id = d.id ?? novoId()
    const agora = Date.now()
    const ordem = n(
      this.um(
        'SELECT COALESCE(MAX(ordem), -1) + 1 AS o FROM contas_ia WHERE workspace_id = ? AND removida_em IS NULL',
        d.workspaceId,
      )?.o ?? 0,
    )
    this.roda(
      `INSERT INTO contas_ia (id, workspace_id, provedor, apelido, email, plano, ordem, ultimos4, criado_por, criado_em, atualizado_em, runtime, endereco_base, modelo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.provedor,
      d.apelido.trim(),
      d.email,
      d.plano,
      ordem,
      d.ultimos4,
      d.criadoPor,
      agora,
      agora,
      d.runtime ?? '',
      d.enderecoBase ?? '',
      d.modelo ?? '',
    )
    return this.contaIa(id) as ContaIa
  }

  contaIa(id: Id): ContaIa | null {
    const l = this.um('SELECT * FROM contas_ia WHERE id = ?', id)
    return l ? paraContaIa(l) : null
  }
}
