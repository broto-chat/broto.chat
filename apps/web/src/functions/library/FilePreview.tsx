import type { Delivery } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { TextBlock } from '../../common/TextBlock'
import { useLoad } from '../../hooks/load'
import { Broto } from '../../primitives/Broto'
import { when } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'

const LIMIT = 20_000
const TEXT_EXTENSIONS = [
  'md',
  'txt',
  'csv',
  'tsv',
  'ts',
  'tsx',
  'js',
  'py',
  'json',
  'sh',
  'sql',
  'css',
  'html',
]
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'svg', 'gif', 'webp']

export function FilePreview({ delivery: e, onClose }: { delivery: Delivery; onClose: () => void }) {
  const { t } = useT()
  const ws = useAppState((s) => s.ws) as string
  const a = useAppState((s) => s.painel?.agentes.find((x) => x.id === e.agenteId))
  const [text, setText] = useState<string | null>(null)
  const hasText = TEXT_EXTENSIONS.includes(e.formato)
  useLoad(
    (alive) => {
      if (!hasText) return
      api
        .textoEntrega(ws, e.id)
        .then((x) => alive() && setText(x.slice(0, LIMIT)))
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
            {a && <Broto color={a.cor} agentId={a.id} expression={a.expressao} size={18} />}
            {a ? `${a.nome} · ` : ''}
            {when(e.criadoEm)} · {e.formato.toUpperCase()}
          </span>
        </div>
        <button
          type="button"
          className="secoes-icone"
          aria-label={t('library.files.closePreview')}
          onClick={onClose}
        >
          <Icon name="x" size={17} />
        </button>
      </header>
      <div className="arquivo-previa-acoes">
        <a className="secoes-botao principal" href={url} target="_blank" rel="noreferrer">
          {t('library.files.open')}
        </a>
        <a className="secoes-botao" href={url} download>
          <Icon name="download" size={15} />
          {t('library.files.downloadTitle')}
        </a>
      </div>
      {IMAGE_EXTENSIONS.includes(e.formato) ? (
        <img src={url} alt={e.titulo} />
      ) : !hasText ? (
        <p className="arquivos-nada">{t('library.files.noPreview')}</p>
      ) : text === null ? null : (
        <article>
          {e.formato === 'md' ? (
            <TextBlock text={text.replace(/^\s*#\s+.+\n+/, '')} />
          ) : e.formato === 'csv' || e.formato === 'tsv' ? (
            <Table text={text} separator={e.formato === 'tsv' ? '\t' : ','} />
          ) : (
            <pre>{text}</pre>
          )}
        </article>
      )}
    </aside>
  )
}

function Table({ text, separator }: { text: string; separator: string }) {
  const [head = [], ...lines] = text
    .trim()
    .split('\n')
    .map((l) => l.split(separator))
  return (
    <table>
      <thead>
        <tr>
          {head.map((c, i) => (
            <th key={i} scope="col">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {lines.map((l, i) => (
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
