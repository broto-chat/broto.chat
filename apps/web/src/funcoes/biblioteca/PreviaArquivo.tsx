import type { Delivery } from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { quando } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { Texto } from '../../primitivas/Texto'

const LIMITE = 20_000
const DE_TEXTO = ['md', 'txt', 'csv', 'tsv', 'ts', 'tsx', 'js', 'py', 'json', 'sh', 'sql', 'css', 'html']
const DE_IMAGEM = ['png', 'jpg', 'jpeg', 'svg', 'gif', 'webp']

export function PreviaArquivo({ entrega: e, fecha }: { entrega: Delivery; fecha: () => void }) {
  const { t } = useT()
  const ws = useEstado((s) => s.ws) as string
  const a = useEstado((s) => s.painel?.agentes.find((x) => x.id === e.agenteId))
  const [texto, setTexto] = useState<string | null>(null)
  const temTexto = DE_TEXTO.includes(e.formato)
  useCarrega(
    (vivo) => {
      if (!temTexto) return
      api
        .textoEntrega(ws, e.id)
        .then((x) => vivo() && setTexto(x.slice(0, LIMITE)))
        .catch(() => {})
    },
    [ws, e.id],
  )
  const url = api.urlEntrega(ws, e.id)
  return (
    <aside className="arquivo-previa" aria-label={t('library.files.preview')}>
      <header>
        <div>
          <h2>{e.titulo}</h2>
          <span>
            {a && <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={18} />}
            {a ? `${a.nome} · ` : ''}
            {quando(e.criadoEm)} · {e.formato.toUpperCase()}
          </span>
        </div>
        <button
          type="button"
          className="secoes-icone"
          aria-label={t('library.files.closePreview')}
          onClick={fecha}
        >
          <Icone nome="x" tamanho={17} />
        </button>
      </header>
      <div className="arquivo-previa-acoes">
        <a className="secoes-botao principal" href={url} target="_blank" rel="noreferrer">
          {t('library.files.open')}
        </a>
        <a className="secoes-botao" href={url} download>
          <Icone nome="download" tamanho={15} />
          {t('library.files.downloadTitle')}
        </a>
      </div>
      {DE_IMAGEM.includes(e.formato) ? (
        <img src={url} alt={e.titulo} />
      ) : !temTexto ? (
        <p className="arquivos-nada">{t('library.files.noPreview')}</p>
      ) : texto === null ? null : (
        <article>
          {e.formato === 'md' ? (
            <Texto texto={texto.replace(/^\s*#\s+.+\n+/, '')} />
          ) : e.formato === 'csv' || e.formato === 'tsv' ? (
            <Tabela texto={texto} separador={e.formato === 'tsv' ? '\t' : ','} />
          ) : (
            <pre>{texto}</pre>
          )}
        </article>
      )}
    </aside>
  )
}

function Tabela({ texto, separador }: { texto: string; separador: string }) {
  const [cabeca = [], ...linhas] = texto
    .trim()
    .split('\n')
    .map((l) => l.split(separador))
  return (
    <table>
      <thead>
        <tr>
          {cabeca.map((c, i) => (
            <th key={i} scope="col">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {linhas.map((l, i) => (
          <tr key={i}>
            {l.map((c, j) => (
              <td key={j}>{c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
