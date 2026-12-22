import {
  LIMITE_SEMPRE,
  linksDe,
  type PaginaWiki,
  type RegrasCerebro,
  regrasSempre,
  secoesDe,
  tipoDe,
  tokensDe,
} from '@broto/tipos'
import { type MouseEvent, useState } from 'react'
import { api } from '../../../cliente/api'
import { useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { Botao, Etiqueta, quando } from '../../../primitivas/base'
import { Icone } from '../../../primitivas/Icone'
import { Texto } from '../../../primitivas/Texto'
import { type Autor, Aviso, ChipTipo, fmt, tokens, type Vista, Voltar } from './comum'
import { Proposta } from './Editor'

export function Leitura({
  nota,
  notas,
  regras,
  autor,
  abre,
  edita,
}: {
  nota: PaginaWiki
  notas: PaginaWiki[]
  regras: RegrasCerebro
  autor: Autor
  abre: (p: PaginaWiki | Vista | null) => void
  edita: () => void
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [apagar, setApagar] = useState(false)
  const [erro, setErro] = useState('')
  const tipo = tipoDe(regras, nota.tipo)
  const editor = autor(nota.editorTipo, nota.editorId)
  const setor = painel?.setores.find((s) => s.id === nota.setorId)
  const saem = linksDe(nota.corpo)
  const mencionam = notas.filter((p) => p.id !== nota.id && linksDe(p.corpo).includes(nota.slug))
  const secoes = secoesDe(nota.corpo).filter((s) => s.titulo !== t('brain.opening'))
  const faltam = tipo.secoes.filter(
    (s) => !secoes.some((x) => x.titulo.toLowerCase() === s.titulo.toLowerCase()),
  )
  const diasDesde = Math.floor((Date.now() - nota.revisadaEm) / 86_400_000)
  const vencida = nota.estado === 'ativa' && tipo.revisarDias !== null && diasDesde > tipo.revisarDias
  const foraDoTeto = nota.sempre && regrasSempre(notas, nota.setorId).cortadas.some((n) => n.id === nota.id)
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
      <header className="wiki-topo">
        <Voltar abre={abre} />
        <div className="linha">
          <ChipTipo tipo={tipo} />
          {setor && <span className="pilula pequena">{setor.nome}</span>}
          {nota.estado === 'arquivada' && <Etiqueta papel="neutro">{t('library.reading.archived')}</Etiqueta>}
        </div>
        <div className="linha">
          <h2>{nota.titulo}</h2>
          <span className="espaco" />
          <button
            type="button"
            className={`botao-icone ${nota.fixada ? 'ativo' : ''}`}
            aria-pressed={nota.fixada}
            aria-label={nota.fixada ? t('library.reading.unpin') : t('library.reading.pin')}
            title={nota.fixada ? t('library.reading.unpin') : t('library.reading.pin')}
            onClick={() => age(() => api.mudaPagina(ws, nota.id, { fixada: !nota.fixada }))}
          >
            <Icone nome="fixar" tamanho={15} />
          </button>
          <button
            type="button"
            className={`botao-icone ${nota.sempre ? 'ativo' : ''}`}
            aria-pressed={nota.sempre}
            aria-label={nota.sempre ? t('library.reading.unrule') : t('library.reading.rule')}
            title={nota.sempre ? t('library.reading.unrule') : t('library.reading.rule')}
            onClick={() => age(() => api.mudaPagina(ws, nota.id, { sempre: !nota.sempre }))}
          >
            <Icone nome="regras" tamanho={15} />
          </button>
          <Botao pequeno tipo="secundario" icone="lapis" onClick={edita}>
            {t('library.reading.edit')}
          </Botao>
        </div>
        {nota.resumo ? (
          <p className="cerebro-resumo">{nota.resumo}</p>
        ) : (
          <p className="cerebro-resumo falta">{t('library.reading.noSummary')}</p>
        )}
        <p className="discreto pequeno cerebro-meta">
          <code>{nota.slug}</code>
          <span>
            {t('library.reading.editedBy', { name: editor?.nome ?? '?', when: quando(nota.atualizadoEm) })}
          </span>
          <span title={t('library.reading.cost')}>{tokens(tokensDe(nota.corpo))}</span>
          {nota.tags.map((tag) => (
            <span key={tag} className="cerebro-tag">
              #{tag}
            </span>
          ))}
        </p>
      </header>

      {nota.estado === 'sugerida' && (
        <Aviso icone="ia" papel="ia">
          <span>
            <b>{autor(nota.autorTipo, nota.autorId)?.nome ?? t('library.review.anAgent')}</b>{' '}
            {t('library.reading.suggested')}
          </span>
          <Botao pequeno tipo="principal" onClick={() => age(() => api.revisaNota(ws, nota.id, 'aceitar'))}>
            {t('library.review.accept')}
          </Botao>
          <Botao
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
          </Botao>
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
          <Botao pequeno tipo="secundario" onClick={() => age(() => api.confirmaNota(ws, nota.id))}>
            {t('library.reading.stillValid')}
          </Botao>
          <Botao pequeno tipo="fantasma" onClick={edita}>
            {t('library.reading.update')}
          </Botao>
        </Aviso>
      )}
      {nota.sempre && (
        <Aviso icone="regras" papel={foraDoTeto ? 'atencao' : 'ia'}>
          <span>
            {foraDoTeto
              ? t('library.reading.overBudget', { n: fmt.format(Math.ceil(LIMITE_SEMPRE / 4)) })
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

      {(secoes.length > 1 || faltam.length > 0) && (
        <p className="cerebro-secoes pequeno discreto">
          {secoes.map((s) => (
            <span key={s.titulo}>
              {s.titulo} <small>{fmt.format(tokensDe(s.texto))}</small>
            </span>
          ))}
          {faltam.length > 0 && (
            <span className="falta">
              {t('library.reading.missing', { list: faltam.map((f) => f.titulo).join(', ') })}
            </span>
          )}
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
        <footer className="wiki-mencoes cerebro-ligacoes">
          {saem.length > 0 && (
            <div>
              <p className="secao-titulo">{t('library.reading.linksTo')}</p>
              <div className="filtros">
                {saem.map((s) => {
                  const alvo = notas.find((p) => p.slug === s)
                  return alvo ? (
                    <button key={s} type="button" className="pilula" onClick={() => abre(alvo)}>
                      {alvo.titulo}
                    </button>
                  ) : (
                    <span key={s} className="pilula quebrada" title={t('library.reading.noNote')}>
                      {s}
                    </span>
                  )
                })}
              </div>
            </div>
          )}
          {mencionam.length > 0 && (
            <div>
              <p className="secao-titulo">{t('library.reading.mentionedIn')}</p>
              <div className="filtros">
                {mencionam.map((p) => (
                  <button key={p.id} type="button" className="pilula" onClick={() => abre(p)}>
                    {p.titulo}
                  </button>
                ))}
              </div>
            </div>
          )}
        </footer>
      )}
      <div className="linha wiki-rodape">
        {apagar ? (
          <>
            <span className="papel-texto-erro">
              {t('library.reading.confirmDelete', { title: nota.titulo })}
            </span>
            <Botao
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
            </Botao>
            <Botao pequeno tipo="fantasma" onClick={() => setApagar(false)}>
              {t('library.reading.cancel')}
            </Botao>
          </>
        ) : (
          <>
            <button
              type="button"
              className="link-botao pequeno discreto"
              onClick={() =>
                age(() =>
                  api.mudaPagina(ws, nota.id, {
                    estado: nota.estado === 'arquivada' ? 'ativa' : 'arquivada',
                  }),
                )
              }
            >
              <Icone nome="pasta" tamanho={13} />{' '}
              {nota.estado === 'arquivada' ? t('library.reading.restore') : t('library.reading.archive')}
            </button>
            <button type="button" className="link-botao pequeno discreto" onClick={() => setApagar(true)}>
              <Icone nome="lixo" tamanho={13} /> {t('library.reading.delete')}
            </button>
          </>
        )}
      </div>
    </>
  )
}
