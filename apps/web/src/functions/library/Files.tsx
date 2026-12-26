import type { Delivery } from '@broto/types'
import { useMemo, useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { useLoad } from '../../hooks/load'
import { Broto } from '../../primitives/Broto'
import { Empty, when } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { agentOptions } from '../../primitives/options'
import { PageActions } from '../../primitives/Page'
import { FilePreview } from './FilePreview'

const FILE_TYPES: [string, Key][] = [
  ['todos', 'library.type.all'],
  ['documento', 'library.type.document'],
  ['planilha', 'library.type.spreadsheet'],
  ['codigo', 'library.type.code'],
  ['imagem', 'library.type.image'],
  ['outro', 'library.type.other'],
]

export const formatType = (f: string) =>
  ['md', 'txt', 'pdf', 'docx', 'doc', 'html'].includes(f)
    ? 'documento'
    : ['csv', 'xlsx', 'xls', 'tsv'].includes(f)
      ? 'planilha'
      : ['ts', 'tsx', 'js', 'py', 'json', 'sh', 'sql', 'css'].includes(f)
        ? 'codigo'
        : ['png', 'jpg', 'jpeg', 'svg', 'gif', 'webp'].includes(f)
          ? 'imagem'
          : 'outro'

export function Files() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const [list, setList] = useState<Delivery[] | null>(null)
  const [search, setSearch] = useState('')
  const [agent, setAgent] = useState('')
  const [type, setType] = useState('todos')
  const [open, setOpen] = useState<string | null>(null)
  useLoad(
    () =>
      api
        .entregas(ws)
        .then(setList)
        .catch(() => setList([])),
    [ws],
    { aviso: (a) => a.tipo === 'entrega' },
  )
  const filtered = useMemo(
    () =>
      (list ?? []).filter(
        (e) =>
          (!agent || e.agenteId === agent) &&
          (type === 'todos' || formatType(e.formato) === type) &&
          (!search || `${e.titulo} ${e.caminho}`.toLowerCase().includes(search.toLowerCase())),
      ),
    [list, search, agent, type],
  )
  if (list === null) return null
  if (list.length === 0)
    return (
      <Empty titulo={t('library.files.empty.title')} texto={t('library.files.empty.text')} estado="idle" />
    )
  const pin = async (e: Delivery) => {
    const fresh = await api.fixaEntrega(ws, e.id, !e.fixada)
    setList((l) =>
      (l ?? [])
        .map((x) => (x.id === fresh.id ? fresh : x))
        .sort((a, b) => Number(b.fixada) - Number(a.fixada) || b.criadoEm - a.criadoEm),
    )
  }
  const chosen = list.find((e) => e.id === open)
  const pinned = filtered.filter((e) => e.fixada)
  const other = filtered.filter((e) => !e.fixada)
  const line = (e: Delivery) => {
    const a = agents.find((x) => x.id === e.agenteId)
    return (
      <li key={e.id} className={`arquivo ${open === e.id ? 'sel' : ''}`}>
        <button
          type="button"
          className="arquivo-abre"
          aria-current={open === e.id || undefined}
          onClick={() => setOpen(e.id)}
        >
          <span className={`arquivo-tipo tipo-${formatType(e.formato)}`}>
            {e.formato.slice(0, 4).toUpperCase()}
          </span>
          <span className="arquivo-textos">
            <span>{e.titulo}</span>
            <small>
              {a && <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={18} />}
              {a ? `${a.nome} · ` : ''}
              {when(e.criadoEm)}
            </small>
          </span>
        </button>
        <button
          type="button"
          className="secoes-icone arquivo-fixa"
          aria-label={
            e.fixada
              ? t('library.files.unpin', { title: e.titulo })
              : t('library.files.pinToTop', { title: e.titulo })
          }
          aria-pressed={e.fixada}
          title={e.fixada ? t('library.files.unpinTitle') : t('library.files.pinTitle')}
          onClick={() => pin(e)}
        >
          <Icon nome="fixar" tamanho={15} />
        </button>
        <a
          className="secoes-icone arquivo-baixa"
          href={api.urlEntrega(ws, e.id)}
          download
          aria-label={t('library.files.download', { title: e.titulo })}
          title={t('library.files.downloadTitle')}
        >
          <Icon nome="download" tamanho={15} />
        </a>
      </li>
    )
  }
  return (
    <div className={`arquivos ${chosen ? 'com-previa' : ''}`}>
      <PageActions>
        <label className="biblioteca-busca">
          <Icon nome="busca" tamanho={14} />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('library.files.search')}
            aria-label={t('library.files.search')}
          />
        </label>
      </PageActions>
      <section className="arquivos-lista">
        <div className="arquivos-filtros">
          <fieldset className="arquivos-tipos" aria-label={t('library.files.kind')}>
            {FILE_TYPES.map(([k, label]) => {
              const n = list.filter((e) => k === 'todos' || formatType(e.formato) === k).length
              if (!n && k !== 'todos') return null
              return (
                <button
                  key={k}
                  type="button"
                  className={type === k ? 'sel' : ''}
                  aria-pressed={type === k}
                  onClick={() => setType(k)}
                >
                  {t(label)} <span>{n}</span>
                </button>
              )
            })}
          </fieldset>
          <Choice
            rotulo={t('library.files.filterAgent')}
            valor={agent}
            opcoes={agentOptions(agents, [{ valor: '', rotulo: t('library.files.allAgents') }])}
            muda={setAgent}
          />
        </div>
        {pinned.length > 0 && (
          <>
            <h2>{t('library.files.pinned')}</h2>
            <ul>{pinned.map(line)}</ul>
          </>
        )}
        {other.length > 0 && (
          <>
            {pinned.length > 0 && <h2>{t('library.files.all')}</h2>}
            <ul>{other.map(line)}</ul>
          </>
        )}
        {filtered.length === 0 && <p className="arquivos-nada">{t('library.files.noMatch')}</p>}
      </section>
      {chosen && <FilePreview key={chosen.id} entrega={chosen} fecha={() => setOpen(null)} />}
    </div>
  )
}
