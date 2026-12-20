import type { LacoDoProjeto, PrNoPainel } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { useCarrega } from '../../ganchos/carga'
import { Etiqueta } from '../../primitivas/base'
import { PrsVerificados } from './PrsVerificados'

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0)
const diaMes = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

export function LacoProjeto({
  ws,
  repositorio,
  prs,
}: {
  ws: string
  repositorio: string
  prs: PrNoPainel[]
}) {
  const [laco, setLaco] = useState<LacoDoProjeto | null>(null)
  const [motivo, setMotivo] = useState('')
  useCarrega(
    (vivo) =>
      api
        .lacoDoProjeto(ws, repositorio)
        .then((r) => {
          if (!vivo()) return
          if (r.ok) setLaco(r.laco)
          else setMotivo(r.motivo)
        })
        .catch(() => vivo() && setMotivo('Não deu para ler o projeto agora.')),
    [ws, repositorio],
  )

  if (motivo) return <p className="discreto pequeno laco-vazio">{motivo}</p>
  if (!laco) return <p className="discreto pequeno laco-vazio">Lendo o ramo principal…</p>
  const maior = Math.max(1, ...laco.semanas.map((s) => s.entregas))
  const taxa = pct(laco.reversoes, laco.entregas)
  return (
    <div className="laco">
      <div className="laco-numeros">
        <p>
          <strong>{laco.entregas}</strong>
          <span className="discreto pequeno"> entregas em {laco.principal}, 30 dias</span>
        </p>
        <p>
          <strong>{taxa}%</strong>
          <span className="discreto pequeno"> revertidas ({laco.reversoes})</span>
        </p>
        <p>
          <strong>{pct(laco.verificacoes.passaram, laco.verificacoes.feitas)}%</strong>
          <span className="discreto pequeno">
            {' '}
            das últimas {laco.verificacoes.feitas} verificações passaram
          </span>
        </p>
        <p>
          <strong>{laco.regras}</strong>
          <span className="discreto pequeno"> regras e {laco.portoes} portões no contrato</span>
        </p>
      </div>

      <figure className="laco-semanas">
        <div
          className="laco-barras"
          role="img"
          aria-label={`Entregas por semana: ${laco.semanas.map((s) => s.entregas).join(', ')}`}
        >
          {laco.semanas.map((s) => (
            <div
              key={s.inicio}
              className="laco-semana"
              title={`${s.entregas} entregas, ${s.reversoes} revertidas`}
            >
              <span className="laco-barra" style={{ height: `${(s.entregas / maior) * 100}%` }}>
                {s.reversoes > 0 && (
                  <span
                    className="laco-reversao"
                    style={{ height: `${(s.reversoes / s.entregas) * 100}%` }}
                  />
                )}
              </span>
              <span className="discreto pequeno">{diaMes(s.inicio)}</span>
            </div>
          ))}
        </div>
        <figcaption className="discreto pequeno">
          Entregas por semana; em vermelho, as que voltaram atrás
        </figcaption>
      </figure>

      <div className="laco-juntar">
        <p>
          <Etiqueta papel={laco.podeJuntar ? 'pronto' : 'neutro'}>
            {laco.podeJuntar ? 'Agentes juntam sozinhos' : 'Uma pessoa junta'}
          </Etiqueta>
          <span className="discreto pequeno">
            {' '}
            nível {laco.nivel}: {laco.nomeDoNivel}
          </span>
        </p>
        {laco.falta.length > 0 && (
          <ul className="laco-falta">
            {laco.falta.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        )}
        <p className="laco-passo">{laco.proximoPasso}</p>
      </div>

      {prs.length > 0 && (
        <div className="laco-prs">
          <p className="pequeno discreto">Quem escreveu e quem verificou</p>
          <PrsVerificados prs={prs} comRepositorio={false} />
        </div>
      )}
    </div>
  )
}
