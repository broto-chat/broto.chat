import { readStates, type TaskProof } from '@broto/types'
import { api } from '../../client/api'
import { useT } from '../../common/i18n'
import { Icon } from '../../primitives/Icon'

export function Proofs({ ws, proofs }: { ws: string; proofs: TaskProof[] }) {
  const { t } = useT()
  if (!proofs.length) return <p className="discreto pequeno">{t('work.proofs.none')}</p>
  return (
    <div className="provas">
      {proofs.map((p) => (
        <figure key={p.id} className={`prova prova-${p.tipo}`}>
          {p.tipo === 'imagem' && p.entregaId && (
            <a href={api.urlEntrega(ws, p.entregaId)} target="_blank" rel="noreferrer">
              <img src={api.urlEntrega(ws, p.entregaId)} alt={p.titulo} loading="lazy" />
            </a>
          )}
          {p.tipo === 'video' && p.entregaId && (
            <video src={api.urlEntrega(ws, p.entregaId)} controls preload="metadata">
              <track kind="captions" />
            </video>
          )}
          {p.tipo === 'estados' && <States text={p.texto ?? ''} />}
          {p.tipo === 'saida' && <pre>{p.texto}</pre>}
          <figcaption>
            {p.titulo}
            {p.funcao && <span className="discreto"> · {p.funcao}</span>}
          </figcaption>
        </figure>
      ))}
    </div>
  )
}

function States({ text }: { text: string }) {
  const { t } = useT()
  const { transicoes } = readStates(text)
  return (
    <ol className="prova-estados" aria-label={t('work.proofs.diagram')}>
      {transicoes.map((tr) => (
        <li key={`${tr.de}>${tr.para}:${tr.acao}`}>
          <span className="prova-estado">{tr.de}</span>
          <Icon name="direita" size={12} />
          <span className="prova-estado">{tr.para}</span>
          {tr.acao && <small className="discreto">{tr.acao}</small>}
        </li>
      ))}
    </ol>
  )
}
