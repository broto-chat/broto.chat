import type { Id, Notice } from '@broto/tipos'

type Ouvinte = (a: Notice, id: string) => void

export const MAX_AVISOS = 500
export const MAX_IDADE_MS = 5 * 60_000

type Guardado = { n: number; a: Notice; em: number }
type Buraco = { motivo: 'desconhecido' | 'fora-da-janela' | 'outro-servidor' }
type Historico = { epoca: string; proximo: number; itens: Guardado[] }

export class Central {
  private readonly ouvintes = new Map<Id, Set<Ouvinte>>()
  private readonly historicos = new Map<Id, Historico>()

  constructor(private readonly agora: () => number = Date.now) {}

  private historico(workspaceId: Id): Historico {
    let h = this.historicos.get(workspaceId)
    if (!h) {
      h = { epoca: crypto.randomUUID().replaceAll('-', '').slice(0, 8), proximo: 1, itens: [] }
      this.historicos.set(workspaceId, h)
    }
    return h
  }

  private poda(h: Historico) {
    const corte = this.agora() - MAX_IDADE_MS
    let i = 0
    while (i < h.itens.length - MAX_AVISOS || (i < h.itens.length && (h.itens[i] as Guardado).em < corte)) i++
    if (i) h.itens.splice(0, i)
  }

  ouve(workspaceId: Id, f: Ouvinte) {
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

  avisa(workspaceId: Id, a: Notice) {
    const h = this.historico(workspaceId)
    const n = h.proximo++
    h.itens.push({ n, a, em: this.agora() })
    this.poda(h)
    const id = `${h.epoca}.${n}`
    for (const f of this.ouvintes.get(workspaceId) ?? []) {
      try {
        f(a, id)
      } catch {}
    }
  }

  desde(
    workspaceId: Id,
    ultimo: string | null | undefined,
  ): { avisos: { id: string; a: Notice }[] } | Buraco {
    if (!ultimo) return { avisos: [] }
    const m = /^([0-9a-f]{8})\.([1-9][0-9]{0,15})$/.exec(ultimo)
    const h = this.historicos.get(workspaceId)
    if (!m || !h || m[1] !== h.epoca) return { motivo: m ? 'outro-servidor' : 'desconhecido' }
    const n = Number(m[2])
    this.poda(h)
    if (n >= h.proximo) return { motivo: 'desconhecido' }
    const primeiro = h.itens[0]?.n ?? h.proximo
    if (n + 1 < primeiro) return { motivo: 'fora-da-janela' }
    return {
      avisos: h.itens.filter((x) => x.n > n).map((x) => ({ id: `${h.epoca}.${x.n}`, a: x.a })),
    }
  }
}
