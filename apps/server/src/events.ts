import type { Id, Notice } from '@broto/types'

type Ouvinte = (a: Notice, id: string) => void

export const MAX_NOTICES = 500
export const MAX_AGE_MS = 5 * 60_000

type Saved = { n: number; a: Notice; em: number }
type Buraco = { motivo: 'desconhecido' | 'fora-da-janela' | 'outro-servidor' }
type History = { epoca: string; proximo: number; itens: Saved[] }

export class Central {
  private readonly ouvintes = new Map<Id, Set<Ouvinte>>()
  private readonly historicos = new Map<Id, History>()

  constructor(private readonly agora: () => number = Date.now) {}

  private history(workspaceId: Id): History {
    let h = this.historicos.get(workspaceId)
    if (!h) {
      h = { epoca: crypto.randomUUID().replaceAll('-', '').slice(0, 8), proximo: 1, itens: [] }
      this.historicos.set(workspaceId, h)
    }
    return h
  }

  private prune(h: History) {
    const cut = this.agora() - MAX_AGE_MS
    let i = 0
    while (i < h.itens.length - MAX_NOTICES || (i < h.itens.length && (h.itens[i] as Saved).em < cut)) i++
    if (i) h.itens.splice(0, i)
  }

  listen(workspaceId: Id, f: Ouvinte) {
    let s = this.ouvintes.get(workspaceId)
    if (!s) {
      s = new Set()
      this.ouvintes.set(workspaceId, s)
    }
    s.add(f)
    return () => {
      s?.delete(f)
      if (s?.size === 0) this.ouvintes.delete(workspaceId)
    }
  }

  notify(workspaceId: Id, a: Notice) {
    const h = this.history(workspaceId)
    const n = h.proximo++
    h.itens.push({ n, a, em: this.agora() })
    this.prune(h)
    const id = `${h.epoca}.${n}`
    for (const f of this.ouvintes.get(workspaceId) ?? []) {
      try {
        f(a, id)
      } catch {}
    }
  }

  since(workspaceId: Id, last: string | null | undefined): { avisos: { id: string; a: Notice }[] } | Buraco {
    if (!last) return { avisos: [] }
    const m = /^([0-9a-f]{8})\.([1-9][0-9]{0,15})$/.exec(last)
    const h = this.historicos.get(workspaceId)
    if (!m || !h || m[1] !== h.epoca) return { motivo: m ? 'outro-servidor' : 'desconhecido' }
    const n = Number(m[2])
    this.prune(h)
    if (n >= h.proximo) return { motivo: 'desconhecido' }
    const first = h.itens[0]?.n ?? h.proximo
    if (n + 1 < first) return { motivo: 'fora-da-janela' }
    return {
      avisos: h.itens.filter((x) => x.n > n).map((x) => ({ id: `${h.epoca}.${x.n}`, a: x.a })),
    }
  }
}
