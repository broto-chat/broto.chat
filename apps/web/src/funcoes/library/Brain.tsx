import { healthOf, LOOSE_TYPE, type NoteType, typeOf, type WikiPage } from '@broto/types'
import { useMemo, useState } from 'react'
import { api } from '../../cliente/api'
import { go } from '../../cliente/route'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useLoad } from '../../ganchos/load'
import { useNotices } from '../../ganchos/notices'
import { Broto } from '../../primitivas/Broto'
import { Button, Empty, Segmented } from '../../primitivas/base'
import { Icon } from '../../primitivas/Icon'
import { PageActions } from '../../primitivas/Page'
import { clear, type Seen, sort, VIEWS } from './brain/common'
import { Editor } from './brain/Editor'
import { Health } from './brain/Health'
import { Reading } from './brain/Reading'
import { Review } from './brain/Review'
import { Regras } from './brain/Rules'

export function Brain({ id }: { id: string | undefined }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const panel = useEstado((e) => e.painel)
  const [notes, setNotes] = useState<WikiPage[] | null>(null)
  const [search, setSearch] = useState('')
  const [findings, setFindings] = useState<{ id: string; trecho: string }[] | null>(null)
  const [editing, setEditing] = useState<WikiPage | 'nova' | null>(null)
  const [allGroups, setAllGroups] = useState(false)
  const [archived, setArchived] = useState(false)

  useLoad(
    () =>
      api
        .wiki(ws)
        .then((ps) => setNotes(ps.sort(sort)))
        .catch(() => setNotes([])),
    [ws],
  )
  useNotices((a) => {
    if (a.tipo !== 'pagina') return
    setNotes((ps) => {
      if (!ps) return ps
      const without = ps.filter((p) => p.id !== a.pagina.id)
      return a.removida ? without : [a.pagina, ...without].sort(sort)
    })
  })

  const q = search.trim()
  useLoad(
    () => {
      if (!q) return setFindings(null)
      api
        .buscaCerebro(ws, q)
        .then(setFindings)
        .catch(() => setFindings([]))
    },
    [search, ws],
    { espera: q ? 180 : 0 },
  )

  const rules = panel?.workspace.ajustes.cerebro
  const health = useMemo(() => (notes && rules ? healthOf(notes, rules) : null), [notes, rules])

  if (!notes || !panel || !rules || !health) return <p className="discreto">{t('library.brain.loading')}</p>

  const seen = VIEWS.includes(id as Seen) ? (id as Seen) : null
  const visible = notes.filter((n) => archived || n.estado !== 'archived')
  const openItem = seen ? null : ((id ? notes.find((p) => p.id === id || p.slug === id) : visible[0]) ?? null)
  const doOpen = (p: WikiPage | Seen | null) => {
    setEditing(null)
    go(`/w/${ws}/biblioteca/wiki${p ? `/${typeof p === 'string' ? p : p.id}` : ''}`)
  }
  const author = (type: string, who: string | null) =>
    type === 'agent' ? panel.agentes.find((a) => a.id === who) : panel.membros.find((m) => m.id === who)
  const toReview = health.sugeridas.length + health.propostas.length
  const problems = health.quebrados.length + health.vencidas.length + health.semResumo.length

  if (notes.length === 0 && !editing && !seen)
    return (
      <Empty titulo={t('library.brain.empty.title')} texto={t('library.brain.empty.text')} estado="idle">
        <div className="linha">
          <Button tipo="principal" icone="mais" onClick={() => setEditing('nova')}>
            {t('library.brain.firstNote')}
          </Button>
          <Button tipo="secundario" icone="regras" onClick={() => doOpen('_regras')}>
            {t('library.brain.pickTemplates')}
          </Button>
        </div>
      </Empty>
    )

  const groups: { tipo: NoteType; notas: WikiPage[] }[] = []
  for (const tp of [...rules.tipos, LOOSE_TYPE]) {
    const ns = visible.filter((n) => typeOf(rules, n.tipo).id === tp.id)
    if (ns.length) groups.push({ tipo: tp, notas: ns })
  }

  const GROUP_LIMIT = 4
  const hidden = allGroups ? [] : groups.slice(GROUP_LIMIT)
  const mostrados = allGroups ? groups : groups.slice(0, GROUP_LIMIT)
  const hiddenN = hidden.reduce((n, g) => n + g.notas.length, 0)
  const item = (p: WikiPage, sub?: string) => (
    <li key={p.id}>
      <button
        type="button"
        className={`cerebro-nota ${openItem?.id === p.id ? 'sel' : ''} ${p.estado === 'archived' ? 'apagada' : ''}`}
        aria-current={openItem?.id === p.id ? 'page' : undefined}
        onClick={() => doOpen(p)}
      >
        <span>{p.titulo}</span>
        {p.estado === 'suggested' && <small>{t('library.brain.suggested')}</small>}
        {p.proposta && <small>{t('library.brain.change')}</small>}
        {p.fixada && <Icon nome="fixar" tamanho={12} />}
        {sub && <em>{sub}</em>}
      </button>
    </li>
  )

  return (
    <div className={`wiki cerebro ${id || editing || seen ? 'com-pagina' : ''}`}>
      <PageActions>
        <button type="button" className="secoes-botao principal" onClick={() => setEditing('nova')}>
          {t('library.brain.newNote')}
        </button>
      </PageActions>
      <nav className="wiki-indice" aria-label={t('library.tab.brain')}>
        <label className="biblioteca-busca">
          <Icon nome="busca" tamanho={14} />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('library.brain.search')}
            aria-label={t('library.brain.search')}
          />
        </label>
        <button
          type="button"
          className={`cerebro-revisar ${seen === '_revisar' ? 'sel' : ''}`}
          onClick={() => doOpen('_revisar')}
        >
          <Icon nome="olho" tamanho={15} />
          <span>{t('library.brain.toReview')}</span>
          {toReview > 0 && <strong>{toReview}</strong>}
        </button>

        {findings ? (
          <ul>
            {findings.map((r) => {
              const n = notes.find((x) => x.id === r.id)
              return n ? item(n, clear(r.trecho) || n.resumo) : null
            })}
            {findings.length === 0 && <li className="cerebro-nada">{t('library.brain.noResults')}</li>}
          </ul>
        ) : (
          <div className="cerebro-grupos">
            {mostrados.map(({ tipo, notas: ns }) => (
              <section key={tipo.id}>
                <h2 title={tipo.descricao}>{tipo.nome}</h2>
                <ul>{ns.map((p) => item(p))}</ul>
              </section>
            ))}
            {hiddenN > 0 && (
              <button type="button" className="cerebro-mais" onClick={() => setAllGroups(true)}>
                {hiddenN === 1
                  ? t('library.brain.moreNotes.one', { n: hiddenN })
                  : t('library.brain.moreNotes.other', { n: hiddenN })}
                <Icon nome="baixo" tamanho={13} />
              </button>
            )}
            {notes.some((n) => n.estado === 'archived') && (
              <button type="button" className="cerebro-mais" onClick={() => setArchived((v) => !v)}>
                {archived ? t('library.brain.hideArchived') : t('library.brain.showArchived')}
              </button>
            )}
          </div>
        )}
        <button type="button" className="cerebro-cuidar" onClick={() => doOpen('_saude')}>
          <Icon nome="ajustes" tamanho={14} />
          <span>{t('library.brain.healthRules')}</span>
          {problems > 0 && <small>{problems}</small>}
        </button>
      </nav>

      <article className="wiki-pagina">
        {(seen === '_saude' || seen === '_regras') && !editing && (
          <div className="cerebro-vistas">
            <Segmented
              rotulo={t('library.brain.views')}
              valor={seen}
              muda={doOpen}
              opcoes={[
                { valor: '_saude', texto: t('library.brain.health') },
                { valor: '_regras', texto: t('library.brain.rules') },
              ]}
            />
          </div>
        )}
        {editing ? (
          <Editor
            nota={editing === 'nova' ? null : editing}
            regras={rules}
            fecha={(p) => {
              setEditing(null)
              if (p) doOpen(p)
            }}
          />
        ) : seen === '_revisar' ? (
          <Review
            notas={notes}
            saude={health}
            regras={rules}
            autor={author}
            abre={doOpen}
            edita={setEditing}
          />
        ) : seen === '_saude' ? (
          <Health notas={notes} saude={health} regras={rules} abre={doOpen} />
        ) : seen === '_regras' ? (
          <Regras regras={rules} notas={notes} abre={doOpen} />
        ) : openItem ? (
          <Reading
            nota={openItem}
            notas={notes}
            regras={rules}
            autor={author}
            abre={doOpen}
            edita={() => setEditing(openItem)}
          />
        ) : (
          <div className="wiki-dica">
            <Broto cor="ouro" expressao="curieux" tamanho={96} interativo seguir />
            <p className="discreto">
              {t('library.brain.pick')} <code>{t('library.brain.linkExample')}</code>.
            </p>
          </div>
        )}
      </article>
    </div>
  )
}
