import {
  checkSensitive,
  forMarkdown,
  healthOf,
  ofMarkdown,
  scoreNote,
  snippetOf,
  type WikiPage,
} from '@broto/types'
import { createPage, freeSlug, register, slugName, sortPages } from '../criadores'
import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import { eu, notify, now, pages, RequestError, ws } from '../state'

function checkDemo(b: Record<string, unknown>) {
  const reasons = checkSensitive(
    [b.titulo, b.resumo, b.corpo].filter((x) => typeof x === 'string').join('\n'),
    ws.ajustes.cerebro.nuncaGuardar,
  )
  if (reasons.length) throw new RequestError(400, `Cannot save: ${reasons.join('; ')}.`)
}

export function wikiRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'wiki': {
      if (!r3) {
        if (m === 'POST') {
          const title = String(b.titulo ?? '').trim()
          if (!title) throw new RequestError(400, 'missing title')
          checkDemo(b)
          const p = createPage(
            title,
            String(b.corpo ?? ''),
            { tipo: 'person', id: eu.id },
            {
              tipo: String(b.tipo ?? 'nota'),
              resumo: String(b.resumo ?? ''),
              tags: (b.tags as string[] | undefined) ?? [],
              setorId: (b.setorId as string | null | undefined) ?? null,
            },
          )
          register('wiki.criada', `Saved ${p.titulo} to the Brain`, { tipo: 'person', id: eu.id })
          notify({ tipo: 'pagina', pagina: p })
          return [201, p]
        }
        return [200, pages]
      }
      const p = ensure(pages.find((x) => x.id === r3))
      if (r4 === 'revisao' && m === 'POST') {
        const accept = b.acao === 'aceitar'
        if (p.estado === 'suggested') {
          if (accept)
            Object.assign(p, { estado: 'active', revisadaEm: now(), editorTipo: 'person', editorId: eu.id })
          else pages.splice(pages.indexOf(p), 1)
        } else if (p.proposta) {
          if (accept)
            Object.assign(p, {
              titulo: p.proposta.titulo,
              resumo: p.proposta.resumo,
              corpo: p.proposta.corpo,
              atualizadoEm: now(),
              revisadaEm: now(),
              editorTipo: 'person',
              editorId: eu.id,
            })
          p.proposta = null
        } else throw new RequestError(409, 'There is nothing to review in this note.')
        register(
          accept ? 'cerebro.aceito' : 'cerebro.descartado',
          `${accept ? 'Accepted' : 'Discarded'} the suggestion on "${p.titulo}"`,
          {
            tipo: 'person',
            id: eu.id,
          },
        )
        const kept = pages.includes(p)
        notify(kept ? { tipo: 'pagina', pagina: p } : { tipo: 'pagina', pagina: p, removida: true })
        return [200, kept ? p : { ok: true }]
      }
      if (r4 === 'confirmar' && m === 'POST') {
        p.revisadaEm = now()
        notify({ tipo: 'pagina', pagina: p })
        return [200, p]
      }
      if (m === 'DELETE') {
        pages.splice(pages.indexOf(p), 1)
        notify({ tipo: 'pagina', pagina: p, removida: true })
        return [200, { ok: true }]
      }
      if (m === 'PATCH') {
        const fresh = b as Partial<WikiPage>
        if (fresh.slug !== undefined) {
          const s = slugName(fresh.slug)
          if (!s) throw new RequestError(400, 'Invalid address.')
          if (s !== p.slug && pages.some((x) => x.slug === s))
            throw new RequestError(409, `The page ${s} already exists.`)
          p.slug = s
        }
        if (fresh.titulo !== undefined) p.titulo = String(fresh.titulo).trim() || p.titulo
        if (fresh.corpo !== undefined) p.corpo = String(fresh.corpo)
        if (fresh.fixada !== undefined) p.fixada = Boolean(fresh.fixada)
        if (fresh.sempre !== undefined) p.sempre = Boolean(fresh.sempre)
        checkDemo(b)
        for (const k of ['tipo', 'resumo', 'tags', 'setorId', 'estado'] as const)
          if (fresh[k] !== undefined) Object.assign(p, { [k]: fresh[k] })
        if (fresh.corpo !== undefined || fresh.titulo !== undefined || fresh.resumo !== undefined)
          p.revisadaEm = now()
        p.editorTipo = 'person'
        p.editorId = eu.id
        p.atualizadoEm = now()
        sortPages()
        notify({ tipo: 'pagina', pagina: p })
        return [200, p]
      }
      return [200, p]
    }

    case 'cerebro': {
      const r = ws.ajustes.cerebro
      if (r3 === 'busca') {
        const q = p.busca.get('q') ?? ''
        const type = p.busca.get('tipo')
        return [
          200,
          pages
            .filter((x) => x.estado !== 'archived' && (!type || x.tipo === type))
            .map((x) => ({ x, n: scoreNote(x, q) }))
            .filter((y) => y.n > 0)
            .sort((a, b) => b.n - a.n)
            .slice(0, 30)
            .map(({ x }) => ({ id: x.id, trecho: snippetOf(x.corpo, q) })),
        ]
      }
      if (r3 === 'saude') return [200, healthOf(pages, r)]
      if (r3 === 'exportar')
        return [
          200,
          {
            regras: r,
            arquivos: pages.filter((x) => x.estado !== 'suggested').map((x) => forMarkdown(x, r)),
          },
        ]
      if (r3 === 'importar' && m === 'POST') {
        let created = 0
        let updated = 0
        const declined: { caminho: string; motivo: string }[] = []
        for (const a of (b.arquivos as { caminho: string; conteudo: string }[]) ?? []) {
          if (!/\.md$/i.test(a.caminho)) continue
          const n = ofMarkdown(a.caminho, a.conteudo, r)
          const reasons = checkSensitive(`${n.titulo}\n${n.resumo}\n${n.corpo}`, r.nuncaGuardar)
          if (reasons.length) {
            declined.push({ caminho: a.caminho, motivo: reasons.join('; ') })
            continue
          }
          const existing = pages.find((x) => x.slug === n.slug)
          if (existing) {
            Object.assign(existing, {
              titulo: n.titulo,
              resumo: n.resumo,
              corpo: n.corpo,
              tipo: n.tipo,
              tags: n.tags,
              atualizadoEm: now(),
            })
            updated++
          } else {
            createPage(
              n.titulo,
              n.corpo,
              { tipo: 'person', id: eu.id },
              { slug: freeSlug(n.slug), tipo: n.tipo, resumo: n.resumo, tags: n.tags },
            )
            created++
          }
        }
        sortPages()
        for (const x of pages) notify({ tipo: 'pagina', pagina: x })
        register('cerebro.importado', `Imported ${created + updated} notes into the Brain`, {
          tipo: 'person',
          id: eu.id,
        })
        return [200, { criadas: created, atualizadas: updated, recusadas: declined }]
      }
      break
    }
  }
  return undefined
}
