import {
  ALWAYS_LIMIT,
  alwaysRules,
  type BrainRules,
  linksOf,
  sectionsOf,
  tokensOf,
  typeOf,
  type WikiPage,
} from '@broto/types'
import { type MouseEvent, useState } from 'react'
import { api } from '../../../client/api'
import { useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { TextBlock } from '../../../common/TextBlock'
import { Broto } from '../../../primitives/Broto'
import { Button, when } from '../../../primitives/base'
import { Icon } from '../../../primitives/Icon'
import { Menu } from '../../../primitives/Menu'
import { type CommonAuthor, CommonReturn, fmt, Notice, Point, type Seen, tokens } from './common'
import { Proposal } from './Editor'

export function Reading({
  note,
  notes,
  rules,
  author,
  onOpen,
  onEdit,
}: {
  note: WikiPage
  notes: WikiPage[]
  rules: BrainRules
  author: CommonAuthor
  onOpen: (p: WikiPage | Seen | null) => void
  onEdit: () => void
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const [remove, setDelete] = useState(false)
  const [error, setError] = useState('')
  const type = typeOf(rules, note.tipo)
  const editor = author(note.editorTipo, note.editorId)
  const department = panel?.setores.find((s) => s.id === note.setorId)
  const exit = linksOf(note.corpo)
  const mention = notes.filter((p) => p.id !== note.id && linksOf(p.corpo).includes(note.slug))
  const sections = sectionsOf(note.corpo).filter((s) => s.titulo !== t('brain.opening'))
  const agent = panel?.agentes.find((a) => a.id === note.editorId)
  const miss = type.secoes.filter(
    (s) => !sections.some((x) => x.titulo.toLowerCase() === s.titulo.toLowerCase()),
  )
  const daysSince = Math.floor((Date.now() - note.revisadaEm) / 86_400_000)
  const expired = note.estado === 'active' && type.revisarDias !== null && daysSince > type.revisarDias
  const ceilingOutside =
    note.sempre && alwaysRules(notes, note.setorId).cortadas.some((n) => n.id === note.id)
  const age = async (f: () => Promise<unknown>) => {
    setError('')
    try {
      await f()
    } catch (x) {
      setError((x as Error).message)
    }
  }
  const clique = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a[data-wiki]')
    if (!a) return
    e.preventDefault()
    const target = notes.find((p) => p.slug === a.getAttribute('data-wiki'))
    if (target) onOpen(target)
  }
  return (
    <>
      <header className="leitura-topo">
        <CommonReturn onOpen={onOpen} />
        <div className="leitura-selos">
          <span>{type.nome}</span>
          {department && (
            <span>
              <Point color={department.cor} />
              {department.nome}
            </span>
          )}
          {note.estado === 'archived' && <span>{t('library.reading.archived')}</span>}
          <span className="leitura-botoes">
            <button
              type="button"
              className="secoes-icone"
              aria-pressed={note.fixada}
              aria-label={note.fixada ? t('library.reading.unpin') : t('library.reading.pin')}
              title={note.fixada ? t('library.reading.unpin') : t('library.reading.pin')}
              onClick={() => age(() => api.mudaPagina(ws, note.id, { fixada: !note.fixada }))}
            >
              <Icon name="fixar" size={15} />
            </button>
            <button
              type="button"
              className="secoes-icone"
              aria-label={t('library.reading.edit')}
              title={t('library.reading.edit')}
              onClick={onEdit}
            >
              <Icon name="lapis" size={15} />
            </button>
            <Menu
              label={t('library.reading.more')}
              baseClass="secoes-icone"
              items={[
                {
                  rotulo: note.sempre ? t('library.reading.unrule') : t('library.reading.rule'),
                  icone: 'regras',
                  faz: () => age(() => api.mudaPagina(ws, note.id, { sempre: !note.sempre })),
                },
                {
                  rotulo:
                    note.estado === 'archived' ? t('library.reading.restore') : t('library.reading.archive'),
                  icone: 'pasta',
                  faz: () =>
                    age(() =>
                      api.mudaPagina(ws, note.id, {
                        estado: note.estado === 'archived' ? 'active' : 'archived',
                      }),
                    ),
                },
                {
                  rotulo: t('library.reading.delete'),
                  icone: 'lixo',
                  perigo: true,
                  faz: () => setDelete(true),
                },
              ]}
            />
          </span>
        </div>
        <h2>{note.titulo}</h2>
        {note.resumo ? (
          <p className="leitura-resumo">{note.resumo}</p>
        ) : (
          <p className="leitura-resumo falta">{t('library.reading.noSummary')}</p>
        )}
        <p className="leitura-quem" title={`${note.slug} · ${tokens(tokensOf(note.corpo))}`}>
          {agent && <Broto color={agent.cor} agentId={agent.id} expression={agent.expressao} size={18} />}
          <span>
            {t('library.reading.editedBy', { name: editor?.nome ?? '?', when: when(note.atualizadoEm) })}
          </span>
          {note.tags.map((tag) => (
            <span key={tag}>#{tag}</span>
          ))}
        </p>
      </header>

      {remove && (
        <div className="leitura-apagar">
          <span className="papel-texto-erro">
            {t('library.reading.confirmDelete', { title: note.titulo })}
          </span>
          <Button
            pequeno
            tipo="perigo"
            onClick={() =>
              age(async () => {
                await api.apagaPagina(ws, note.id)
                onOpen(null)
              })
            }
          >
            {t('library.reading.delete')}
          </Button>
          <Button pequeno tipo="fantasma" onClick={() => setDelete(false)}>
            {t('library.reading.cancel')}
          </Button>
        </div>
      )}

      {note.estado === 'suggested' && (
        <Notice icon="ia" kind="ia">
          <span>
            <b>{author(note.autorTipo, note.autorId)?.nome ?? t('library.review.anAgent')}</b>{' '}
            {t('library.reading.suggested')}
          </span>
          <Button pequeno tipo="principal" onClick={() => age(() => api.revisaNota(ws, note.id, 'aceitar'))}>
            {t('library.review.accept')}
          </Button>
          <Button
            pequeno
            tipo="fantasma"
            onClick={() =>
              age(async () => {
                await api.revisaNota(ws, note.id, 'descartar')
                onOpen('_revisar')
              })
            }
          >
            {t('library.review.discard')}
          </Button>
        </Notice>
      )}
      {note.proposta && <Proposal note={note} author={author} age={age} />}
      {expired && (
        <Notice icon="relogio" kind="atencao">
          <span>
            {t('library.reading.overdue', {
              days: daysSince,
              type: type.nome.toLowerCase(),
              n: type.revisarDias ?? 0,
            })}
          </span>
          <Button pequeno tipo="secundario" onClick={() => age(() => api.confirmaNota(ws, note.id))}>
            {t('library.reading.stillValid')}
          </Button>
          <Button pequeno tipo="fantasma" onClick={onEdit}>
            {t('library.reading.update')}
          </Button>
        </Notice>
      )}
      {note.sempre && (
        <Notice icon="regras" kind={ceilingOutside ? 'atencao' : 'ia'}>
          <span>
            {ceilingOutside
              ? t('library.reading.overBudget', { n: fmt.format(Math.ceil(ALWAYS_LIMIT / 4)) })
              : department
                ? t('library.reading.ruleSector', { sector: department.nome })
                : t('library.reading.ruleTeam')}
          </span>
        </Notice>
      )}
      {error && (
        <p className="erro-texto" role="alert">
          {error}
        </p>
      )}

      {miss.length > 0 && (
        <p className="leitura-faltam">
          {t('library.reading.missing', { list: miss.map((f) => f.titulo).join(', ') })}
        </p>
      )}

      {/* biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: only delegates the click of [[...]] links */}
      <div className="wiki-corpo" onClick={clique}>
        {note.corpo.trim() ? (
          <TextBlock
            text={note.corpo.replace(/^\s*#\s+(.+)\n+/, (l, txt: string) =>
              txt.trim() === note.titulo ? '' : l,
            )}
          />
        ) : (
          <p className="discreto">{t('library.reading.blank')}</p>
        )}
      </div>

      {(exit.length > 0 || mention.length > 0) && (
        <footer className="leitura-ligacoes">
          {exit.length > 0 && (
            <div>
              <span>{t('library.reading.linksTo')}</span>
              {exit.map((s) => {
                const target = notes.find((p) => p.slug === s)
                return target ? (
                  <button key={s} type="button" onClick={() => onOpen(target)}>
                    {target.titulo}
                  </button>
                ) : (
                  <em key={s} title={t('library.reading.noNote')}>
                    {s}
                  </em>
                )
              })}
            </div>
          )}
          {mention.length > 0 && (
            <div>
              <span>{t('library.reading.citedIn')}</span>
              {mention.map((p) => (
                <button key={p.id} type="button" onClick={() => onOpen(p)}>
                  {p.titulo}
                </button>
              ))}
            </div>
          )}
        </footer>
      )}
    </>
  )
}
