import { leEstados, type ProvaTarefa } from '@broto/tipos'
import { api } from '../../cliente/api'
import { useT } from '../../comum/i18n'
import { Icone } from '../../primitivas/Icone'

export function Provas({ ws, provas }: { ws: string; provas: ProvaTarefa[] }) {
  const { t } = useT()
  if (!provas.length) return <p className="discreto pequeno">{t('work.proofs.none')}</p>
  return (
    <div className="provas">
      {provas.map((p) => (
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
          {p.tipo === 'estados' && <Estados texto={p.texto ?? ''} />}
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

function Estados({ texto }: { texto: string }) {
  const { t } = useT()
  const { transicoes } = leEstados(texto)
  return (
    <ol className="prova-estados" aria-label={t('work.proofs.diagram')}>
      {transicoes.map((tr) => (
        <li key={`${tr.de}>${tr.para}:${tr.acao}`}>
          <span className="prova-estado">{tr.de}</span>
          <Icone nome="direita" tamanho={12} />
          <span className="prova-estado">{tr.para}</span>
          {tr.acao && <small className="discreto">{tr.acao}</small>}
        </li>
      ))}
    </ol>
  )
}
