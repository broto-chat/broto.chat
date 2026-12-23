import {
  confereSensivel,
  deMarkdown,
  type PaginaWiki,
  paraMarkdown,
  pontuaNota,
  saudeDo,
  trechoDe,
} from '@broto/tipos'
import { criaPagina, nomeDeSlug, ordenaPaginas, registra, slugLivre } from '../criadores'
import { agora, avisa, ErroPedido, eu, paginas, ws } from '../estado'
import { exige, type Pedido, type Resposta } from '../servidor'

function confereDemo(b: Record<string, unknown>) {
  const motivos = confereSensivel(
    [b.titulo, b.resumo, b.corpo].filter((x) => typeof x === 'string').join('\n'),
    ws.ajustes.cerebro.nuncaGuardar,
  )
  if (motivos.length) throw new ErroPedido(400, `Cannot save: ${motivos.join('; ')}.`)
}

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'wiki': {
      if (!r3) {
        if (m === 'POST') {
          const titulo = String(b.titulo ?? '').trim()
          if (!titulo) throw new ErroPedido(400, 'missing title')
          confereDemo(b)
          const p = criaPagina(
            titulo,
            String(b.corpo ?? ''),
            { tipo: 'person', id: eu.id },
            {
              tipo: String(b.tipo ?? 'nota'),
              resumo: String(b.resumo ?? ''),
              tags: (b.tags as string[] | undefined) ?? [],
              setorId: (b.setorId as string | null | undefined) ?? null,
            },
          )
          registra('wiki.criada', `Saved ${p.titulo} to the Brain`, { tipo: 'person', id: eu.id })
          avisa({ tipo: 'pagina', pagina: p })
          return [201, p]
        }
        return [200, paginas]
      }
      const p = exige(paginas.find((x) => x.id === r3))
      if (r4 === 'revisao' && m === 'POST') {
        const aceita = b.acao === 'aceitar'
        if (p.estado === 'suggested') {
          if (aceita)
            Object.assign(p, { estado: 'active', revisadaEm: agora(), editorTipo: 'person', editorId: eu.id })
          else paginas.splice(paginas.indexOf(p), 1)
        } else if (p.proposta) {
          if (aceita)
            Object.assign(p, {
              titulo: p.proposta.titulo,
              resumo: p.proposta.resumo,
              corpo: p.proposta.corpo,
              atualizadoEm: agora(),
              revisadaEm: agora(),
              editorTipo: 'person',
              editorId: eu.id,
            })
          p.proposta = null
        } else throw new ErroPedido(409, 'There is nothing to review in this note.')
        registra(
          aceita ? 'cerebro.aceito' : 'cerebro.descartado',
          `${aceita ? 'Accepted' : 'Discarded'} the suggestion on "${p.titulo}"`,
          {
            tipo: 'person',
            id: eu.id,
          },
        )
        const ficou = paginas.includes(p)
        avisa(ficou ? { tipo: 'pagina', pagina: p } : { tipo: 'pagina', pagina: p, removida: true })
        return [200, ficou ? p : { ok: true }]
      }
      if (r4 === 'confirmar' && m === 'POST') {
        p.revisadaEm = agora()
        avisa({ tipo: 'pagina', pagina: p })
        return [200, p]
      }
      if (m === 'DELETE') {
        paginas.splice(paginas.indexOf(p), 1)
        avisa({ tipo: 'pagina', pagina: p, removida: true })
        return [200, { ok: true }]
      }
      if (m === 'PATCH') {
        const novo = b as Partial<PaginaWiki>
        if (novo.slug !== undefined) {
          const s = nomeDeSlug(novo.slug)
          if (!s) throw new ErroPedido(400, 'Invalid address.')
          if (s !== p.slug && paginas.some((x) => x.slug === s))
            throw new ErroPedido(409, `The page ${s} already exists.`)
          p.slug = s
        }
        if (novo.titulo !== undefined) p.titulo = String(novo.titulo).trim() || p.titulo
        if (novo.corpo !== undefined) p.corpo = String(novo.corpo)
        if (novo.fixada !== undefined) p.fixada = Boolean(novo.fixada)
        if (novo.sempre !== undefined) p.sempre = Boolean(novo.sempre)
        confereDemo(b)
        for (const k of ['tipo', 'resumo', 'tags', 'setorId', 'estado'] as const)
          if (novo[k] !== undefined) Object.assign(p, { [k]: novo[k] })
        if (novo.corpo !== undefined || novo.titulo !== undefined || novo.resumo !== undefined)
          p.revisadaEm = agora()
        p.editorTipo = 'person'
        p.editorId = eu.id
        p.atualizadoEm = agora()
        ordenaPaginas()
        avisa({ tipo: 'pagina', pagina: p })
        return [200, p]
      }
      return [200, p]
    }

    case 'cerebro': {
      const r = ws.ajustes.cerebro
      if (r3 === 'busca') {
        const q = p.busca.get('q') ?? ''
        const tipo = p.busca.get('tipo')
        return [
          200,
          paginas
            .filter((x) => x.estado !== 'archived' && (!tipo || x.tipo === tipo))
            .map((x) => ({ x, n: pontuaNota(x, q) }))
            .filter((y) => y.n > 0)
            .sort((a, b) => b.n - a.n)
            .slice(0, 30)
            .map(({ x }) => ({ id: x.id, trecho: trechoDe(x.corpo, q) })),
        ]
      }
      if (r3 === 'saude') return [200, saudeDo(paginas, r)]
      if (r3 === 'exportar')
        return [
          200,
          {
            regras: r,
            arquivos: paginas.filter((x) => x.estado !== 'suggested').map((x) => paraMarkdown(x, r)),
          },
        ]
      if (r3 === 'importar' && m === 'POST') {
        let criadas = 0
        let atualizadas = 0
        const recusadas: { caminho: string; motivo: string }[] = []
        for (const a of (b.arquivos as { caminho: string; conteudo: string }[]) ?? []) {
          if (!/\.md$/i.test(a.caminho)) continue
          const n = deMarkdown(a.caminho, a.conteudo, r)
          const motivos = confereSensivel(`${n.titulo}\n${n.resumo}\n${n.corpo}`, r.nuncaGuardar)
          if (motivos.length) {
            recusadas.push({ caminho: a.caminho, motivo: motivos.join('; ') })
            continue
          }
          const existe = paginas.find((x) => x.slug === n.slug)
          if (existe) {
            Object.assign(existe, {
              titulo: n.titulo,
              resumo: n.resumo,
              corpo: n.corpo,
              tipo: n.tipo,
              tags: n.tags,
              atualizadoEm: agora(),
            })
            atualizadas++
          } else {
            criaPagina(
              n.titulo,
              n.corpo,
              { tipo: 'person', id: eu.id },
              { slug: slugLivre(n.slug), tipo: n.tipo, resumo: n.resumo, tags: n.tags },
            )
            criadas++
          }
        }
        ordenaPaginas()
        for (const x of paginas) avisa({ tipo: 'pagina', pagina: x })
        registra('cerebro.importado', `Imported ${criadas + atualizadas} notes into the Brain`, {
          tipo: 'person',
          id: eu.id,
        })
        return [200, { criadas, atualizadas, recusadas }]
      }
      break
    }
  }
  return undefined
}
