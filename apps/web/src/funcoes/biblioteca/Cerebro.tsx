import { type PaginaWiki, saudeDo, TIPO_SOLTO, type TipoNota, tipoDe } from '@broto/tipos'
import { useMemo, useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useAvisos } from '../../ganchos/avisos'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { Botao, Etiqueta, Vazio } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'

import { Atalho, limpa, ordena, Ponto, VISTAS, type Vista } from './cerebro/comum'
import { Editor } from './cerebro/Editor'
import { Leitura } from './cerebro/Leitura'
import { Regras } from './cerebro/Regras'
import { Revisar } from './cerebro/Revisar'
import { Saude } from './cerebro/Saude'

export function Cerebro({ id }: { id: string | undefined }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [notas, setNotas] = useState<PaginaWiki[] | null>(null)
  const [busca, setBusca] = useState('')
  const [achados, setAchados] = useState<{ id: string; trecho: string }[] | null>(null)
  const [editando, setEditando] = useState<PaginaWiki | 'nova' | null>(null)
  const [fechados, setFechados] = useState<Set<string>>(new Set())
  const [arquivadas, setArquivadas] = useState(false)

  useCarrega(
    () =>
      api
        .wiki(ws)
        .then((ps) => setNotas(ps.sort(ordena)))
        .catch(() => setNotas([])),
    [ws],
  )
  useAvisos((a) => {
    if (a.tipo !== 'pagina') return
    setNotas((ps) => {
      if (!ps) return ps
      const sem = ps.filter((p) => p.id !== a.pagina.id)
      return a.removida ? sem : [a.pagina, ...sem].sort(ordena)
    })
  })

  const q = busca.trim()
  useCarrega(
    () => {
      if (!q) return setAchados(null)
      api
        .buscaCerebro(ws, q)
        .then(setAchados)
        .catch(() => setAchados([]))
    },
    [busca, ws],
    { espera: q ? 180 : 0 },
  )

  const regras = painel?.workspace.ajustes.cerebro
  const saude = useMemo(() => (notas && regras ? saudeDo(notas, regras) : null), [notas, regras])

  if (!notas || !painel || !regras || !saude) return <p className="discreto">{t('library.brain.loading')}</p>

  const vista = VISTAS.includes(id as Vista) ? (id as Vista) : null
  const visiveis = notas.filter((n) => arquivadas || n.estado !== 'arquivada')
  const aberta = vista ? null : ((id ? notas.find((p) => p.id === id || p.slug === id) : visiveis[0]) ?? null)
  const abre = (p: PaginaWiki | Vista | null) => {
    setEditando(null)
    vai(`/w/${ws}/biblioteca/wiki${p ? `/${typeof p === 'string' ? p : p.id}` : ''}`)
  }
  const autor = (tipo: string, quem: string | null) =>
    tipo === 'agente' ? painel.agentes.find((a) => a.id === quem) : painel.membros.find((m) => m.id === quem)
  const paraRevisar = saude.sugeridas.length + saude.propostas.length
  const problemas = saude.quebrados.length + saude.vencidas.length + saude.semResumo.length

  if (notas.length === 0 && !editando && !vista)
    return (
      <Vazio titulo={t('library.brain.empty.title')} texto={t('library.brain.empty.text')} estado="parado">
        <div className="linha">
          <Botao tipo="principal" icone="mais" onClick={() => setEditando('nova')}>
            {t('library.brain.firstNote')}
          </Botao>
          <Botao tipo="secundario" icone="regras" onClick={() => abre('_regras')}>
            {t('library.brain.pickTemplates')}
          </Botao>
        </div>
      </Vazio>
    )

  const grupos: { tipo: TipoNota; notas: PaginaWiki[] }[] = []
  for (const tp of [...regras.tipos, TIPO_SOLTO]) {
    const ns = visiveis.filter((n) => tipoDe(regras, n.tipo).id === tp.id)
    if (ns.length) grupos.push({ tipo: tp, notas: ns })
  }

  return (
    <div className={`wiki cerebro ${id || editando || vista ? 'com-pagina' : ''}`}>
      <aside className="wiki-indice">
        <div className="linha">
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder={t('library.brain.search')}
            aria-label={t('library.brain.search')}
          />
          <button
            type="button"
            className="botao-icone"
            aria-label={t('library.brain.newNote')}
            title={t('library.brain.newNote')}
            onClick={() => setEditando('nova')}
          >
            <Icone nome="mais" tamanho={16} />
          </button>
        </div>
        <nav className="cerebro-atalhos" aria-label={t('library.brain.care')}>
          <Atalho
            icone="caixa"
            texto={t('library.brain.toReview')}
            conta={paraRevisar}
            sel={vista === '_revisar'}
            destaque
            onClick={() => abre('_revisar')}
          />
          <Atalho
            icone="escudo"
            texto={t('library.brain.health')}
            conta={problemas}
            sel={vista === '_saude'}
            onClick={() => abre('_saude')}
          />
          <Atalho
            icone="regras"
            texto={t('library.brain.rules')}
            sel={vista === '_regras'}
            onClick={() => abre('_regras')}
          />
        </nav>

        {achados ? (
          <ul>
            {achados.map((r) => {
              const n = notas.find((x) => x.id === r.id)
              if (!n) return null
              const tp = tipoDe(regras, n.tipo)
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    className={`wiki-item ${aberta?.id === n.id ? 'sel' : ''}`}
                    onClick={() => abre(n)}
                  >
                    <span className="wiki-item-titulo">
                      <Ponto cor={tp.cor} /> {n.titulo}
                    </span>
                    <span className="item-sub cerebro-trecho">{limpa(r.trecho) || n.resumo}</span>
                  </button>
                </li>
              )
            })}
            {achados.length === 0 && <li className="discreto pequeno">{t('library.brain.noResults')}</li>}
          </ul>
        ) : (
          <div className="cerebro-grupos">
            {grupos.map(({ tipo, notas: ns }) => {
              const fechado = fechados.has(tipo.id)
              return (
                <section key={tipo.id}>
                  <button
                    type="button"
                    className="cerebro-grupo"
                    aria-expanded={!fechado}
                    title={tipo.descricao}
                    onClick={() =>
                      setFechados((s) => {
                        const n = new Set(s)
                        if (n.has(tipo.id)) n.delete(tipo.id)
                        else n.add(tipo.id)
                        return n
                      })
                    }
                  >
                    <Icone nome={fechado ? 'direita' : 'baixo'} tamanho={11} />
                    <Ponto cor={tipo.cor} />
                    <span>{tipo.nome}</span>
                    <span className="espaco" />
                    <span className="discreto">{ns.length}</span>
                  </button>
                  {!fechado && (
                    <ul>
                      {ns.map((p) => (
                        <li key={p.id}>
                          <button
                            type="button"
                            className={`wiki-item ${aberta?.id === p.id ? 'sel' : ''} ${p.estado !== 'ativa' ? 'apagado' : ''}`}
                            onClick={() => abre(p)}
                          >
                            <span className="wiki-item-titulo">
                              {p.fixada && <Icone nome="fixar" tamanho={12} />}
                              {p.sempre && <Icone nome="regras" tamanho={12} />}
                              {p.titulo}
                              {p.estado === 'sugerida' && (
                                <Etiqueta papel="ia">{t('library.brain.suggested')}</Etiqueta>
                              )}
                              {p.proposta && <Etiqueta papel="atencao">{t('library.brain.change')}</Etiqueta>}
                            </span>
                            {p.resumo && <span className="item-sub">{p.resumo}</span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )
            })}
            {notas.some((n) => n.estado === 'arquivada') && (
              <button
                type="button"
                className="link-botao pequeno discreto"
                onClick={() => setArquivadas((v) => !v)}
              >
                {arquivadas ? t('library.brain.hideArchived') : t('library.brain.showArchived')}
              </button>
            )}
          </div>
        )}
      </aside>

      <article className="wiki-pagina">
        {editando ? (
          <Editor
            nota={editando === 'nova' ? null : editando}
            regras={regras}
            fecha={(p) => {
              setEditando(null)
              if (p) abre(p)
            }}
          />
        ) : vista === '_revisar' ? (
          <Revisar
            notas={notas}
            saude={saude}
            regras={regras}
            autor={autor}
            abre={abre}
            edita={setEditando}
          />
        ) : vista === '_saude' ? (
          <Saude notas={notas} saude={saude} regras={regras} abre={abre} />
        ) : vista === '_regras' ? (
          <Regras regras={regras} notas={notas} abre={abre} />
        ) : aberta ? (
          <Leitura
            nota={aberta}
            notas={notas}
            regras={regras}
            autor={autor}
            abre={abre}
            edita={() => setEditando(aberta)}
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
