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
import { api } from '../../../cliente/api'
import { useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { Texto } from '../../../comum/TextBlock'
import { Broto } from '../../../primitivas/Broto'
import { Button, when } from '../../../primitivas/base'
import { Icon } from '../../../primitivas/Icon'
import { Menu } from '../../../primitivas/Menu'
import { type Autor, Aviso, fmt, Ponto, tokens, type Vista, Voltar } from './comum'
import { Proposta } from './Editor'

export function Leitura({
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
  autor: Autor
  abre: (p: WikiPage | Vista | null) => void
  edita: () => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [apagar, setApagar] = useState(false)
  const [erro, setErro] = useState('')
  const tipo = typeOf(regras, nota.tipo)
  const editor = autor(nota.editorTipo, nota.editorId)
  const setor = painel?.setores.find((s) => s.id === nota.setorId)
  const saem = linksOf(nota.corpo)
  const mencionam = notas.filter((p) => p.id !== nota.id && linksOf(p.corpo).includes(nota.slug))
  const secoes = sectionsOf(nota.corpo).filter((s) => s.titulo !== t('brain.opening'))
  const agente = painel?.agentes.find((a) => a.id === nota.editorId)
  const faltam = tipo.secoes.filter(
    (s) => !secoes.some((x) => x.titulo.toLowerCase() === s.titulo.toLowerCase()),
  )
  const diasDesde = Math.floor((Date.now() - nota.revisadaEm) / 86_400_000)
  const vencida = nota.estado === 'active' && tipo.revisarDias !== null && diasDesde > tipo.revisarDias
  const foraDoTeto = nota.sempre && alwaysRules(notas, nota.setorId).cortadas.some((n) => n.id === nota.id)
  const age = async (f: () => Promise<unknown>) => {
    setErro('')
    try {
      await f()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const clique = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a[data-wiki]')
    if (!a) return
    e.preventDefault()
    const alvo = notas.find((p) => p.slug === a.getAttribute('data-wiki'))
    if (alvo) abre(alvo)
  }
  return (
    <>
      <header className="leitura-topo">
        <Voltar abre={abre} />
        <div className="leitura-selos">
          <span>{tipo.nome}</span>
          {setor && (
            <span>
              <Ponto cor={setor.cor} />
              {setor.nome}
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
                  faz: () => setApagar(true),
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
          {agente && (
            <Broto cor={agente.cor} agenteId={agente.id} expressao={agente.expressao} tamanho={18} />
          )}
          <span>
            {t('library.reading.editedBy', { name: editor?.nome ?? '?', when: when(nota.atualizadoEm) })}
          </span>
          {nota.tags.map((tag) => (
            <span key={tag}>#{tag}</span>
          ))}
        </p>
      </header>

      {apagar && (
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
          <Button pequeno tipo="fantasma" onClick={() => setApagar(false)}>
            {t('library.reading.cancel')}
          </Button>
        </div>
      )}

      {nota.estado === 'suggested' && (
        <Aviso icone="ia" papel="ia">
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
        </Aviso>
      )}
      {nota.proposta && <Proposta nota={nota} autor={autor} age={age} />}
      {vencida && (
        <Aviso icone="relogio" papel="atencao">
          <span>
            {t('library.reading.overdue', {
              days: diasDesde,
              type: tipo.nome.toLowerCase(),
              n: tipo.revisarDias ?? 0,
            })}
          </span>
          <Button pequeno tipo="secundario" onClick={() => age(() => api.confirmaNota(ws, nota.id))}>
            {t('library.reading.stillValid')}
          </Button>
          <Button pequeno tipo="fantasma" onClick={edita}>
            {t('library.reading.update')}
          </Button>
        </Aviso>
      )}
      {nota.sempre && (
        <Aviso icone="regras" papel={foraDoTeto ? 'atencao' : 'ia'}>
          <span>
            {foraDoTeto
              ? t('library.reading.overBudget', { n: fmt.format(Math.ceil(ALWAYS_LIMIT / 4)) })
              : setor
                ? t('library.reading.ruleSector', { sector: setor.nome })
                : t('library.reading.ruleTeam')}
          </span>
        </Aviso>
      )}
      {erro && (
        <p className="erro-texto" role="alert">
          {erro}
        </p>
      )}

      {faltam.length > 0 && (
        <p className="leitura-faltam">
          {t('library.reading.missing', { list: faltam.map((f) => f.titulo).join(', ') })}
        </p>
      )}

      {/* biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: only delegates the click of [[...]] links */}
      <div className="wiki-corpo" onClick={clique}>
        {nota.corpo.trim() ? (
          <Texto
            texto={nota.corpo.replace(/^\s*#\s+(.+)\n+/, (l, txt: string) =>
              txt.trim() === nota.titulo ? '' : l,
            )}
          />
        ) : (
          <p className="discreto">{t('library.reading.blank')}</p>
        )}
      </div>

      {(saem.length > 0 || mencionam.length > 0) && (
        <footer className="leitura-ligacoes">
          {saem.length > 0 && (
            <div>
              <span>{t('library.reading.linksTo')}</span>
              {saem.map((s) => {
                const alvo = notas.find((p) => p.slug === s)
                return alvo ? (
                  <button key={s} type="button" onClick={() => abre(alvo)}>
                    {alvo.titulo}
                  </button>
                ) : (
                  <em key={s} title={t('library.reading.noNote')}>
                    {s}
                  </em>
                )
              })}
            </div>
          )}
          {mencionam.length > 0 && (
            <div>
              <span>{t('library.reading.citedIn')}</span>
              {mencionam.map((p) => (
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
