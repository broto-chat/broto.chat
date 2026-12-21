import type { PainelOperacao, PrioridadeFila } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { Etiqueta, quando } from '../../primitivas/base'
import { LacoProjeto } from './LacoProjeto'
import { PrsVerificados } from './PrsVerificados'
import { RegrasDoContrato } from './RegrasDoContrato'

const PRIORIDADE: Record<PrioridadeFila, string> = {
  conversa: 'pedido numa conversa',
  tarefa: 'tarefa',
  outro: 'rotina ou gatilho',
}

const ESTADO_DO_TRABALHO: Record<string, { rotulo: string; papel: 'ao-vivo' | 'atencao' | 'neutro' }> = {
  rodando: { rotulo: 'trabalhando', papel: 'ao-vivo' },
  esperando: { rotulo: 'esperando', papel: 'atencao' },
  na_fila: { rotulo: 'na fila', papel: 'neutro' },
}

const pct = (a: number, b: number) => `${b ? Math.round((a / b) * 100) : 0}%`

export function Operacao() {
  const ws = useEstado((e) => e.ws) as string
  const [p, setP] = useState<PainelOperacao | null>(null)
  const [aberto, setAberto] = useState<string | null>(null)
  useCarrega(
    (vivo) =>
      api
        .operacao(ws)
        .then((x) => vivo() && setP(x))
        .catch(() => {}),
    [ws],
    { aCada: 5000, aviso: (a) => a.tipo === 'execucao' },
  )
  if (!p) return null
  const ocupacao = Math.min(100, Math.round((p.rodando / Math.max(1, p.capacidade)) * 100))
  const nome = (id: string) => p.agentes.find((a) => a.id === id)?.nome ?? 'Agente'
  return (
    <div className="operacao">
      <div className="grade-numeros quatro">
        <div className="cartao">
          <p className="numero-grande">
            {p.rodando}
            <span className="discreto pequeno"> de {p.capacidade}</span>
          </p>
          <p className="discreto">trabalhando agora</p>
          <div className="operacao-barra" role="img" aria-label={`${ocupacao}% da capacidade em uso`}>
            <span style={{ width: `${ocupacao}%` }} />
          </div>
        </div>
        <div className="cartao">
          <p className="numero-grande">{p.naFila}</p>
          <p className="discreto">na fila</p>
        </div>
        <div className="cartao">
          <p className="numero-grande">{p.esperando}</p>
          <p className="discreto">esperando alguém</p>
        </div>
        <div className="cartao">
          <p className="numero-grande">{p.dia.prontas}</p>
          <p className="discreto">
            prontos em 24 h{p.dia.falhas ? ` · ${p.dia.falhas} falharam` : ''}
            {p.dia.minutosMedio !== null ? ` · ${p.dia.minutosMedio} min em média` : ''}
          </p>
        </div>
      </div>

      <section className="cartao" aria-label="Agentes">
        <h3 className="pequeno discreto">Agentes</h3>
        <ul className="operacao-agentes">
          {p.agentes.map((a) => {
            const e = a.trabalho ? ESTADO_DO_TRABALHO[a.trabalho.estado] : null
            return (
              <li key={a.id}>
                <button type="button" onClick={() => vai(`/w/${ws}/a/${a.id}/visao`)}>
                  <Broto cor={a.cor} agenteId={a.id} tamanho={28} />
                  <span className="operacao-quem">
                    <strong>{a.nome}</strong>
                    <span className="discreto pequeno">
                      {a.trabalho ? a.trabalho.titulo || a.atividade : 'livre'}
                    </span>
                  </span>
                  {e && <Etiqueta papel={e.papel}>{e.rotulo}</Etiqueta>}
                  {a.naFila > 0 && <span className="discreto pequeno">+{a.naFila} na fila</span>}
                  {a.trabalho && <span className="discreto pequeno">{quando(a.trabalho.desde)}</span>}
                </button>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="cartao" aria-label="Fila">
        <h3 className="pequeno discreto">Fila, na ordem em que vai rodar</h3>
        {p.fila.length ? (
          <ol className="operacao-fila">
            {p.fila.map((f) => (
              <li key={f.id}>
                <strong>{nome(f.agenteId)}</strong>
                <span className="operacao-titulo">{f.titulo}</span>
                <Etiqueta papel={f.prioridade === 'conversa' ? 'atencao' : 'neutro'}>
                  {PRIORIDADE[f.prioridade]}
                </Etiqueta>
                <span className="discreto pequeno">{quando(f.criadoEm)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="discreto pequeno">Fila vazia: tudo que chega já está rodando.</p>
        )}
      </section>

      <section className="cartao" aria-label="PRs e verificação">
        <h3 className="pequeno discreto">PRs e verificação independente, 7 dias</h3>
        <PrsVerificados prs={p.prs} />
      </section>

      <section className="cartao" aria-label="Contratos dos projetos">
        <h3 className="pequeno discreto">Contratos dos projetos, 30 dias</h3>
        {p.projetos.length ? (
          <ul className="operacao-projetos">
            {p.projetos.map((r) => (
              <li key={r.repositorio} className="operacao-projeto">
                <button
                  type="button"
                  className="operacao-projeto-linha"
                  aria-expanded={aberto === r.repositorio}
                  onClick={() => setAberto(aberto === r.repositorio ? null : r.repositorio)}
                >
                  <strong className="operacao-repo">{r.repositorio}</strong>
                  <span>
                    {pct(r.passaram, r.verificacoes)} passaram
                    <span className="discreto"> · {r.verificacoes} verificações</span>
                  </span>
                  <span className="discreto pequeno">
                    {r.portoesQueFalham.length
                      ? `mais falha: ${r.portoesQueFalham.map((x) => `${x.nome} (${x.vezes})`).join(', ')}`
                      : 'nada falhando'}
                  </span>
                  <RegrasDoContrato projeto={r} />
                  <span className="discreto pequeno">{quando(r.ultimaEm)}</span>
                </button>
                {aberto === r.repositorio && (
                  <LacoProjeto
                    ws={ws}
                    repositorio={r.repositorio}
                    prs={p.prs.filter((x) => x.repositorio === r.repositorio)}
                  />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="discreto pequeno">
            Nenhum projeto com contrato ainda. Quando um agente conferir o broto.json de um repositório, ele
            aparece aqui.
          </p>
        )}
      </section>
    </div>
  )
}
