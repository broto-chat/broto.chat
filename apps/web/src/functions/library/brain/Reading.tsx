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
  nota,
  notas,
  regras,
  autor,
  abre,
  edita,
}: {
  nota: WikiPage
  notas: WikiPage[]
  regras: BrainRules
  autor: CommonAuthor
  abre: (p: WikiPage | Seen | null) => void
  edita: () => void
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const [remove, setDelete] = useState(false)
  const [error, setError] = useState('')
  const type = typeOf(regras, nota.tipo)
  const editor = autor(nota.editorTipo, nota.editorId)
  const department = panel?.setores.find((s) => s.id === nota.setorId)
  const exit = linksOf(nota.corpo)
  const mention = notas.filter((p) => p.id !== nota.id && linksOf(p.corpo).includes(nota.slug))
  const sections = sectionsOf(nota.corpo).filter((s) => s.titulo !== t('brain.opening'))
  const agent = panel?.agentes.find((a) => a.id === nota.editorId)
  const miss = type.secoes.filter(
    (s) => !sections.some((x) => x.titulo.toLowerCase() === s.titulo.toLowerCase()),
  )
  const daysSince = Math.floor((Date.now() - nota.revisadaEm) / 86_400_000)
  const expired = nota.estado === 'active' && type.revisarDias !== null && daysSince > type.revisarDias
  const ceilingOutside =
    nota.sempre && alwaysRules(notas, nota.setorId).cortadas.some((n) => n.id === nota.id)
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
    const target = notas.find((p) => p.slug === a.getAttribute('data-wiki'))
    if (target) abre(target)
  }
  return (
    <>
      <header className="leitura-topo">
        <CommonReturn abre={abre} />
        <div className="leitura-selos">
          <span>{type.nome}</span>
          {department && (
            <span>
              <Point cor={department.cor} />
              {department.nome}
            </span>
          )}
          {nota.estado === 'archived' && <span>{t('library.reading.archived')}</span>}
          <span className="leitura-botoes">
            <button
              type="button"
              className="secoes-icone"
              aria-pressed={nota.fixada}
              aria-label={nota.fixada ? t('library.reading.unpin') : t('library.reading.pin')}
              title={nota.fixada ? t('library.reading.unpin') : t('library.reading.pin')}
              onClick={() => age(() => api.mudaPagina(ws, nota.id, { fixada: !nota.fixada }))}
            >
              <Icon nome="fixar" tamanho={15} />
            </button>
            <button
              type="button"
              className="secoes-icone"
              aria-label={t('library.reading.edit')}
              title={t('library.reading.edit')}
              onClick={edita}
            >
              <Icon nome="lapis" tamanho={15} />
            </button>
            <Menu
              rotulo={t('library.reading.more')}
              classeBase="secoes-icone"
              itens={[
                {
                  rotulo: nota.sempre ? t('library.reading.unrule') : t('library.reading.rule'),
                  icone: 'regras',
                  faz: () => age(() => api.mudaPagina(ws, nota.id, { sempre: !nota.sempre })),
                },
                {
                  rotulo:
                    nota.estado === 'archived' ? t('library.reading.restore') : t('library.reading.archive'),
                  icone: 'pasta',
                  faz: () =>
                    age(() =>
                      api.mudaPagina(ws, nota.id, {
                        estado: nota.estado === 'archived' ? 'active' : 'archived',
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
        <h2>{nota.titulo}</h2>
        {nota.resumo ? (
          <p className="leitura-resumo">{nota.resumo}</p>
        ) : (
          <p className="leitura-resumo falta">{t('library.reading.noSummary')}</p>
        )}
        <p className="leitura-quem" title={`${nota.slug} · ${tokens(tokensOf(nota.corpo))}`}>
          {agent && <Broto cor={agent.cor} agenteId={agent.id} expressao={agent.expressao} tamanho={18} />}
          <span>
            {t('library.reading.editedBy', { name: editor?.nome ?? '?', when: when(nota.atualizadoEm) })}
          </span>
          {nota.tags.map((tag) => (
            <span key={tag}>#{tag}</span>
          ))}
        </p>
      </header>

      {remove && (
        <div className="leitura-apagar">
          <span className="papel-texto-erro">
            {t('library.reading.confirmDelete', { title: nota.titulo })}
          </span>
          <Button
            pequeno
            tipo="perigo"
            onClick={() =>
              age(async () => {
                await api.apagaPagina(ws, nota.id)
                abre(null)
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

      {nota.estado === 'suggested' && (
        <Notice icone="ia" papel="ia">
          <span>
            <b>{autor(nota.autorTipo, nota.autorId)?.nome ?? t('library.review.anAgent')}</b>{' '}
            {t('library.reading.suggested')}
          </span>
          <Button pequeno tipo="principal" onClick={() => age(() => api.revisaNota(ws, nota.id, 'aceitar'))}>
            {t('library.review.accept')}
          </Button>
          <Button
            pequeno
            tipo="fantasma"
            onClick={() =>
              age(async () => {
                await api.revisaNota(ws, nota.id, 'descartar')
                abre('_revisar')
              })
            }
          >
            {t('library.review.discard')}
          </Button>
        </Notice>
      )}
      {nota.proposta && <Proposal nota={nota} autor={autor} age={age} />}
      {expired && (
        <Notice icone="relogio" papel="atencao">
          <span>
            {t('library.reading.overdue', {
              days: daysSince,
              type: type.nome.toLowerCase(),
              n: type.revisarDias ?? 0,
            })}
          </span>
          <Button pequeno tipo="secundario" onClick={() => age(() => api.confirmaNota(ws, nota.id))}>
            {t('library.reading.stillValid')}
          </Button>
          <Button pequeno tipo="fantasma" onClick={edita}>
            {t('library.reading.update')}
          </Button>
        </Notice>
      )}
      {nota.sempre && (
        <Notice icone="regras" papel={ceilingOutside ? 'atencao' : 'ia'}>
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
        {nota.corpo.trim() ? (
          <TextBlock
            texto={nota.corpo.replace(/^\s*#\s+(.+)\n+/, (l, txt: string) =>
              txt.trim() === nota.titulo ? '' : l,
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
                const target = notas.find((p) => p.slug === s)
                return target ? (
                  <button key={s} type="button" onClick={() => abre(target)}>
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
                <button key={p.id} type="button" onClick={() => abre(p)}>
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
