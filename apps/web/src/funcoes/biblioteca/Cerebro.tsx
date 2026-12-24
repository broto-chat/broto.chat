import { healthOf, LOOSE_TYPE, type NoteType, typeOf, type WikiPage } from '@broto/types'
import { useMemo, useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useAvisos } from '../../ganchos/avisos'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { Botao, Segmentado, Vazio } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { AcoesDaPagina } from '../../primitivas/Pagina'
import { limpa, ordena, VISTAS, type Vista } from './cerebro/comum'
import { Editor } from './cerebro/Editor'
import { Leitura } from './cerebro/Leitura'
import { Regras } from './cerebro/Regras'
import { Revisar } from './cerebro/Revisar'
import { Saude } from './cerebro/Saude'

export function Cerebro({ id }: { id: string | undefined }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [notas, setNotas] = useState<WikiPage[] | null>(null)
  const [busca, setBusca] = useState('')
  const [achados, setAchados] = useState<{ id: string; trecho: string }[] | null>(null)
  const [editando, setEditando] = useState<WikiPage | 'nova' | null>(null)
  const [todosGrupos, setTodosGrupos] = useState(false)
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
  const saude = useMemo(() => (notas && regras ? healthOf(notas, regras) : null), [notas, regras])

  if (!notas || !painel || !regras || !saude) return <p className="discreto">{t('library.brain.loading')}</p>

  const vista = VISTAS.includes(id as Vista) ? (id as Vista) : null
  const visiveis = notas.filter((n) => arquivadas || n.estado !== 'archived')
  const aberta = vista ? null : ((id ? notas.find((p) => p.id === id || p.slug === id) : visiveis[0]) ?? null)
  const abre = (p: WikiPage | Vista | null) => {
    setEditando(null)
    vai(`/w/${ws}/biblioteca/wiki${p ? `/${typeof p === 'string' ? p : p.id}` : ''}`)
  }
  const autor = (tipo: string, quem: string | null) =>
    tipo === 'agent' ? painel.agentes.find((a) => a.id === quem) : painel.membros.find((m) => m.id === quem)
  const paraRevisar = saude.sugeridas.length + saude.propostas.length
  const problemas = saude.quebrados.length + saude.vencidas.length + saude.semResumo.length

  if (notas.length === 0 && !editando && !vista)
    return (
      <Vazio titulo={t('library.brain.empty.title')} texto={t('library.brain.empty.text')} estado="idle">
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

  const grupos: { tipo: NoteType; notas: WikiPage[] }[] = []
  for (const tp of [...regras.tipos, LOOSE_TYPE]) {
    const ns = visiveis.filter((n) => typeOf(regras, n.tipo).id === tp.id)
    if (ns.length) grupos.push({ tipo: tp, notas: ns })
  }

  const LIMITE_DE_GRUPOS = 4
  const escondidos = todosGrupos ? [] : grupos.slice(LIMITE_DE_GRUPOS)
  const mostrados = todosGrupos ? grupos : grupos.slice(0, LIMITE_DE_GRUPOS)
  const nEscondidos = escondidos.reduce((n, g) => n + g.notas.length, 0)
  const item = (p: WikiPage, sub?: string) => (
    <li key={p.id}>
      <button
        type="button"
        className={`cerebro-nota ${aberta?.id === p.id ? 'sel' : ''} ${p.estado === 'archived' ? 'apagada' : ''}`}
        aria-current={aberta?.id === p.id ? 'page' : undefined}
        onClick={() => abre(p)}
      >
        <span>{p.titulo}</span>
        {p.estado === 'suggested' && <small>{t('library.brain.suggested')}</small>}
        {p.proposta && <small>{t('library.brain.change')}</small>}
        {p.fixada && <Icone nome="fixar" tamanho={12} />}
        {sub && <em>{sub}</em>}
      </button>
    </li>
  )

  return (
    <div className={`wiki cerebro ${id || editando || vista ? 'com-pagina' : ''}`}>
      <AcoesDaPagina>
        <button type="button" className="secoes-botao principal" onClick={() => setEditando('nova')}>
          {t('library.brain.newNote')}
        </button>
      </AcoesDaPagina>
      <nav className="wiki-indice" aria-label={t('library.tab.brain')}>
        <label className="biblioteca-busca">
          <Icone nome="busca" tamanho={14} />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder={t('library.brain.search')}
            aria-label={t('library.brain.search')}
          />
        </label>
        <button
          type="button"
          className={`cerebro-revisar ${vista === '_revisar' ? 'sel' : ''}`}
          onClick={() => abre('_revisar')}
        >
          <Icone nome="olho" tamanho={15} />
          <span>{t('library.brain.toReview')}</span>
          {paraRevisar > 0 && <strong>{paraRevisar}</strong>}
        </button>

        {achados ? (
          <ul>
            {achados.map((r) => {
              const n = notas.find((x) => x.id === r.id)
              return n ? item(n, limpa(r.trecho) || n.resumo) : null
            })}
            {achados.length === 0 && <li className="cerebro-nada">{t('library.brain.noResults')}</li>}
          </ul>
        ) : (
          <div className="cerebro-grupos">
            {mostrados.map(({ tipo, notas: ns }) => (
              <section key={tipo.id}>
                <h2 title={tipo.descricao}>{tipo.nome}</h2>
                <ul>{ns.map((p) => item(p))}</ul>
              </section>
            ))}
            {nEscondidos > 0 && (
              <button type="button" className="cerebro-mais" onClick={() => setTodosGrupos(true)}>
                {nEscondidos === 1
                  ? t('library.brain.moreNotes.one', { n: nEscondidos })
                  : t('library.brain.moreNotes.other', { n: nEscondidos })}
                <Icone nome="baixo" tamanho={13} />
              </button>
            )}
            {notas.some((n) => n.estado === 'archived') && (
              <button type="button" className="cerebro-mais" onClick={() => setArquivadas((v) => !v)}>
                {arquivadas ? t('library.brain.hideArchived') : t('library.brain.showArchived')}
              </button>
            )}
          </div>
        )}
        <button type="button" className="cerebro-cuidar" onClick={() => abre('_saude')}>
          <Icone nome="ajustes" tamanho={14} />
          <span>{t('library.brain.healthRules')}</span>
          {problemas > 0 && <small>{problemas}</small>}
        </button>
      </nav>

      <article className="wiki-pagina">
        {(vista === '_saude' || vista === '_regras') && !editando && (
          <div className="cerebro-vistas">
            <Segmentado
              rotulo={t('library.brain.views')}
              valor={vista}
              muda={abre}
              opcoes={[
                { valor: '_saude', texto: t('library.brain.health') },
                { valor: '_regras', texto: t('library.brain.rules') },
              ]}
            />
          </div>
        )}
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
