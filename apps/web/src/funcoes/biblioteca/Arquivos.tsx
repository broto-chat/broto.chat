import type { Delivery } from '@broto/types'
import { useMemo, useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { quando, Vazio } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { opcoesAgentes } from '../../primitivas/opcoes'
import { AcoesDaPagina } from '../../primitivas/Pagina'
import { PreviaArquivo } from './PreviaArquivo'

const TIPOS_ARQUIVO: [string, Chave][] = [
  ['todos', 'library.type.all'],
  ['documento', 'library.type.document'],
  ['planilha', 'library.type.spreadsheet'],
  ['codigo', 'library.type.code'],
  ['imagem', 'library.type.image'],
  ['outro', 'library.type.other'],
]

export const tipoDoFormato = (f: string) =>
  ['md', 'txt', 'pdf', 'docx', 'doc', 'html'].includes(f)
    ? 'documento'
    : ['csv', 'xlsx', 'xls', 'tsv'].includes(f)
      ? 'planilha'
      : ['ts', 'tsx', 'js', 'py', 'json', 'sh', 'sql', 'css'].includes(f)
        ? 'codigo'
        : ['png', 'jpg', 'jpeg', 'svg', 'gif', 'webp'].includes(f)
          ? 'imagem'
          : 'outro'

export function Arquivos() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [lista, setLista] = useState<Delivery[] | null>(null)
  const [busca, setBusca] = useState('')
  const [agente, setAgente] = useState('')
  const [tipo, setTipo] = useState('todos')
  const [aberto, setAberto] = useState<string | null>(null)
  useCarrega(
    () =>
      api
        .entregas(ws)
        .then(setLista)
        .catch(() => setLista([])),
    [ws],
    { aviso: (a) => a.tipo === 'entrega' },
  )
  const filtrada = useMemo(
    () =>
      (lista ?? []).filter(
        (e) =>
          (!agente || e.agenteId === agente) &&
          (tipo === 'todos' || tipoDoFormato(e.formato) === tipo) &&
          (!busca || `${e.titulo} ${e.caminho}`.toLowerCase().includes(busca.toLowerCase())),
      ),
    [lista, busca, agente, tipo],
  )
  if (lista === null) return null
  if (lista.length === 0)
    return (
      <Vazio titulo={t('library.files.empty.title')} texto={t('library.files.empty.text')} estado="idle" />
    )
  const fixa = async (e: Delivery) => {
    const nova = await api.fixaEntrega(ws, e.id, !e.fixada)
    setLista((l) =>
      (l ?? [])
        .map((x) => (x.id === nova.id ? nova : x))
        .sort((a, b) => Number(b.fixada) - Number(a.fixada) || b.criadoEm - a.criadoEm),
    )
  }
  const escolhido = lista.find((e) => e.id === aberto)
  const fixadas = filtrada.filter((e) => e.fixada)
  const outras = filtrada.filter((e) => !e.fixada)
  const linha = (e: Delivery) => {
    const a = agentes.find((x) => x.id === e.agenteId)
    return (
      <li key={e.id} className={`arquivo ${aberto === e.id ? 'sel' : ''}`}>
        <button
          type="button"
          className="arquivo-abre"
          aria-current={aberto === e.id || undefined}
          onClick={() => setAberto(e.id)}
        >
          <span className={`arquivo-tipo tipo-${tipoDoFormato(e.formato)}`}>
            {e.formato.slice(0, 4).toUpperCase()}
          </span>
          <span className="arquivo-textos">
            <span>{e.titulo}</span>
            <small>
              {a && <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={18} />}
              {a ? `${a.nome} · ` : ''}
              {quando(e.criadoEm)}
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
          onClick={() => fixa(e)}
        >
          <Icone nome="fixar" tamanho={15} />
        </button>
        <a
          className="secoes-icone arquivo-baixa"
          href={api.urlEntrega(ws, e.id)}
          download
          aria-label={t('library.files.download', { title: e.titulo })}
          title={t('library.files.downloadTitle')}
        >
          <Icone nome="download" tamanho={15} />
        </a>
      </li>
    )
  }
  return (
    <div className={`arquivos ${escolhido ? 'com-previa' : ''}`}>
      <AcoesDaPagina>
        <label className="biblioteca-busca">
          <Icone nome="busca" tamanho={14} />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder={t('library.files.search')}
            aria-label={t('library.files.search')}
          />
        </label>
      </AcoesDaPagina>
      <section className="arquivos-lista">
        <div className="arquivos-filtros">
          <fieldset className="arquivos-tipos" aria-label={t('library.files.kind')}>
            {TIPOS_ARQUIVO.map(([k, rotulo]) => {
              const n = lista.filter((e) => k === 'todos' || tipoDoFormato(e.formato) === k).length
              if (!n && k !== 'todos') return null
              return (
                <button
                  key={k}
                  type="button"
                  className={tipo === k ? 'sel' : ''}
                  aria-pressed={tipo === k}
                  onClick={() => setTipo(k)}
                >
                  {t(rotulo)} <span>{n}</span>
                </button>
              )
            })}
          </fieldset>
          <Escolha
            rotulo={t('library.files.filterAgent')}
            valor={agente}
            opcoes={opcoesAgentes(agentes, [{ valor: '', rotulo: t('library.files.allAgents') }])}
            muda={setAgente}
          />
        </div>
        {fixadas.length > 0 && (
          <>
            <h2>{t('library.files.pinned')}</h2>
            <ul>{fixadas.map(linha)}</ul>
          </>
        )}
        {outras.length > 0 && (
          <>
            {fixadas.length > 0 && <h2>{t('library.files.all')}</h2>}
            <ul>{outras.map(linha)}</ul>
          </>
        )}
        {filtrada.length === 0 && <p className="arquivos-nada">{t('library.files.noMatch')}</p>}
      </section>
      {escolhido && <PreviaArquivo key={escolhido.id} entrega={escolhido} fecha={() => setAberto(null)} />}
    </div>
  )
}
