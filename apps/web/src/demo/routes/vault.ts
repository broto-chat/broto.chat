import type { VaultItem } from '@broto/types'
import { createDemoVaultItem, register } from '../criadores'
import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import { eu, events, notify, now, RequestError, vault } from '../state'

export function vaultRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'cofre': {
      if (!r3) {
        if (m === 'POST') {
          const nome = String(b.nome ?? '').trim()
          if (!nome) throw new RequestError(400, 'Give it a name.')
          if (b.tipo === 'chave' && !/^[A-Z][A-Z0-9_]{0,63}$/.test(nome))
            throw new RequestError(400, 'Key name in UPPERCASE_WITH_UNDERSCORES.')
          if (vault.some((x) => x.nome.toLowerCase() === nome.toLowerCase()))
            throw new RequestError(409, `${nome} already exists in the vault.`)
          const it = createDemoVaultItem({
            ...(b as Partial<VaultItem>),
            tipo: b.tipo === 'login' ? 'login' : 'chave',
            nome,
          })
          return [201, it]
        }
        return [200, [...vault].sort((x, y) => x.nome.localeCompare(y.nome))]
      }
      const it = ensure(vault.find((x) => x.id === r3))
      if (r4 === 'historico')
        return [200, events.filter((e) => e.tipo.startsWith('cofre.') && e.dados.itemId === it.id)]
      if (m === 'PATCH') {
        const { valor, ...resto } = b as Partial<VaultItem> & { valor?: string }
        Object.assign(it, resto, { atualizadoEm: now() })
        register(
          'cofre.alterado',
          valor
            ? `Changed the value of ${it.nome}`
            : `Changed ${Object.keys(resto).join(', ')} of ${it.nome}`,
          { tipo: 'person', id: eu.id },
          { itemId: it.id },
        )
        notify({ tipo: 'cofre', item: it })
        return [200, it]
      }
      if (m === 'DELETE') {
        vault.splice(vault.indexOf(it), 1)
        return [200, { ok: true }]
      }
      return [200, it]
    }
  }
  return undefined
}
