import type { Agente as Ag, ContaIa, Provedor } from '@broto/tipos'
import { useState } from 'react'
import { api, type Provedores } from '../../cliente/api'
import type { ProvedoresComCodex } from '../../cliente/codex'
import { recarrega, useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { nomeDoModelo } from '../../comum/Modelo'
import { useCarrega } from '../../ganchos/carga'
import { Botao, Etiqueta, Segmentado } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { Salvar, useSalva } from './comum'

export function CerebroAba({ agente }: { agente: Ag }) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const provedores = useEstado((e) => e.painel?.provedores)
  const [prov, setProv] = useState<Provedores | null>(null)
  const [contas, setContas] = useState<ContaIa[]>([])
  const { salva, estado } = useSalva(agente)
  useCarrega(() => {
    api
      .provedores(ws)
      .then(setProv)
      .catch(() => {})
    api
      .contasIa(ws)
      .then((cs) => setContas(cs.filter((c) => !c.removidaEm)))
      .catch(() => {})
  }, [ws])
  const contasDe = (p: Provedor) => contas.filter((c) => c.provedor === p && c.estado !== 'desativada')
  const status = (p: Provedor) => {
    const n = contasDe(p).length
    if (n) return plural('agent.brain.status.accounts', n)
    if (!prov) return ''
    if (p === 'ollama')
      return prov.ollama.ligado
        ? t('agent.brain.status.ollamaOn', { n: prov.ollama.modelos.length })
        : t('agent.brain.status.ollamaOff')
    if (p === 'claude-code')
      return prov.claudeCode.instalado
        ? t('agent.brain.status.installed')
        : t('agent.brain.status.notInstalled')
    if (p === 'codex')
      return (prov as ProvedoresComCodex).codex?.instalado
        ? t('agent.brain.status.installed')
        : t('agent.brain.status.notInstalled')
    if (p === 'anthropic')
      return prov.segredos.some((s) => s.nome === 'ANTHROPIC_API_KEY' && (s.guardado || s.noAmbiente))
        ? t('agent.brain.status.keySet')
        : t('agent.brain.status.keyMissing')
    if (p === 'openai')
      return prov.segredos.some((s) => s.nome === 'OPENAI_API_KEY' && (s.guardado || s.noAmbiente))
        ? t('agent.brain.status.keySet')
        : t('agent.brain.status.keyMissing')
    return t('agent.brain.status.keywords')
  }
  const modelos = (p: Provedor) =>
    p === 'ollama' && prov?.ollama.modelos.length
      ? prov.ollama.modelos
      : (provedores?.find((x) => x.id === p)?.modelos ?? [])
  return (
    <div className="perfil-grade">
      <section className="cartao coluna-larga">
        <div className="cartao-topo">
          <h2>{t('agent.brain.thinksFor', { name: agente.nome })}</h2>
          <Salvar {...estado} />
        </div>
        <ul className="lista-provedores">
          {provedores?.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                aria-pressed={agente.provedor === p.id}
                className={agente.provedor === p.id ? 'sel' : ''}
                onClick={() =>
                  salva({ provedor: p.id, modelo: modelos(p.id)[0] ?? p.modelos[0] ?? '', contaIaId: null })
                }
              >
                <Icone nome={p.local ? 'computador' : 'ia'} tamanho={18} />
                <span className="item-textos">
                  <span className="item-nome">
                    {p.nome} {p.local && <Etiqueta papel="pronto">{t('agent.brain.local')}</Etiqueta>}
                  </span>
                  <span className="item-sub">{status(p.id)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <div className="coluna">
        <section className="cartao">
          <h2>{t('agent.brain.model')}</h2>
          <Escolha
            rotulo={t('agent.brain.model')}
            cheia
            valor={agente.modelo}
            opcoes={[...new Set([agente.modelo, ...modelos(agente.provedor)])].map((m) => ({
              valor: m,
              rotulo: nomeDoModelo(agente.provedor, m),
              sub: m,
            }))}
            muda={(m) => salva({ modelo: m })}
          />
          <p className="campo-rotulo">{t('agent.brain.effort')}</p>
          <Segmentado
            rotulo={t('agent.brain.effort')}
            valor={agente.esforco}
            opcoes={[
              { valor: 'baixo', texto: t('agent.brain.effort.low') },
              { valor: 'medio', texto: t('agent.brain.effort.medium') },
              { valor: 'alto', texto: t('agent.brain.effort.high') },
            ]}
            muda={(v) => salva({ esforco: v })}
          />
        </section>
        {contasDe(agente.provedor).length > 0 && (
          <section className="cartao">
            <h2>{t('agent.brain.account.title')}</h2>
            <p className="discreto">{t('agent.brain.account.hint', { name: agente.nome })}</p>
            <Escolha
              rotulo={t('agent.brain.account.title')}
              cheia
              valor={agente.contaIaId ?? ''}
              opcoes={[
                {
                  valor: '',
                  rotulo: t('agent.brain.account.auto'),
                  sub: t('agent.brain.account.autoSub'),
                },
                ...contasDe(agente.provedor).map((c) => ({
                  valor: c.id,
                  rotulo: c.apelido,
                  ...(c.plano ? { sub: c.plano } : {}),
                })),
              ]}
              muda={(id) => salva({ contaIaId: id || null })}
            />
          </section>
        )}
        <section className="cartao">
          <h2>{t('agent.brain.backup.title')}</h2>
          <p className="discreto">{t('agent.brain.backup.hint', { name: agente.nome })}</p>
          <Escolha
            rotulo={t('agent.brain.backup.title')}
            cheia
            valor={agente.reserva ? `${agente.reserva.provedor}|${agente.reserva.modelo}` : ''}
            opcoes={[
              { valor: '', rotulo: t('agent.brain.backup.none') },
              ...(provedores ?? []).flatMap((p) =>
                modelos(p.id)
                  .filter((m) => !(p.id === agente.provedor && m === agente.modelo))
                  .map((m) => ({ valor: `${p.id}|${m}`, rotulo: nomeDoModelo(p.id, m), grupo: p.nome })),
              ),
            ]}
            muda={(v) => {
              const [p, m] = v.split('|')
              salva({ reserva: p && m ? { provedor: p as Provedor, modelo: m } : null })
            }}
          />
        </section>
        <LimiteDeGasto agente={agente} />
        <Principal agente={agente} />
      </div>
    </div>
  )
}

function LimiteDeGasto({ agente }: { agente: Ag }) {
  const { t } = useT()
  const { salva, estado } = useSalva(agente)
  const [valor, setValor] = useState(agente.limiteMensal === null ? '' : String(agente.limiteMensal))
  const n = Number(valor.replace(',', '.'))
  const valido = valor === '' || (Number.isFinite(n) && n > 0)
  const mudou = valor === '' ? agente.limiteMensal !== null : n !== agente.limiteMensal
  return (
    <section className="cartao">
      <div className="cartao-topo">
        <h2>{t('agent.brain.limit.title')}</h2>
        <Salvar {...estado} />
      </div>
      <p className="discreto">{t('agent.brain.limit.hint', { name: agente.nome })}</p>
      <form
        className="linha"
        onSubmit={(e) => {
          e.preventDefault()
          if (valido) salva({ limiteMensal: valor === '' ? null : n })
        }}
      >
        <span className="prefixo-campo">{t('agent.brain.limit.currency')}</span>
        <input
          inputMode="decimal"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          placeholder={t('agent.brain.limit.placeholder')}
          className="campo-curto"
          aria-label={t('agent.brain.limit.label')}
          aria-invalid={!valido}
        />
        {mudou && (
          <Botao pequeno type="submit" disabled={!valido}>
            {t('agent.common.save')}
          </Botao>
        )}
      </form>
    </section>
  )
}

function Principal({ agente }: { agente: Ag }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  if (!painel) return null
  const ws = painel.workspace
  const eh = ws.ajustes.principalId === agente.id
  const atual = painel.agentes.find((a) => a.id === ws.ajustes.principalId)
  return (
    <section className="cartao">
      <h2>
        <Icone nome="estrela" tamanho={15} className="inline" /> {t('agent.brain.main.title')}
      </h2>
      <p className="discreto">
        {eh
          ? t('agent.brain.main.is', { name: agente.nome })
          : atual
            ? t('agent.brain.main.current', { name: atual.nome })
            : t('agent.brain.main.none')}
      </p>
      {!eh && (
        <Botao
          pequeno
          tipo="secundario"
          icone="estrela"
          onClick={() => api.ajusta(ws.id, { ajustes: { principalId: agente.id } }).then(() => recarrega())}
        >
          {t('agent.brain.main.make', { name: agente.nome })}
        </Botao>
      )}
    </section>
  )
}
