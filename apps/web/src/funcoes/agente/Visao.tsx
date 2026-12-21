import { type Agente as Ag, acessoEfetivo, type Execucao, localeDaTela } from '@broto/tipos'
import { useState } from 'react'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { ComQuem } from '../../comum/ComQuem'
import { DetalheExecucao } from '../../comum/DetalheExecucao'
import { type Chave, useT } from '../../comum/i18n'
import { Etiqueta, quando } from '../../primitivas/base'
import { Texto } from '../../primitivas/Texto'

const ESTADO_EXEC: Record<
  Execucao['estado'],
  { papel: 'ao-vivo' | 'atencao' | 'pronto' | 'erro' | 'neutro'; texto: Chave }
> = {
  na_fila: { papel: 'neutro', texto: 'agent.overview.state.queued' },
  rodando: { papel: 'ao-vivo', texto: 'agent.overview.state.running' },
  esperando: { papel: 'atencao', texto: 'agent.overview.state.waiting' },
  pronta: { papel: 'neutro', texto: 'agent.overview.state.done' },
  falhou: { papel: 'erro', texto: 'agent.overview.state.failed' },
  parada: { papel: 'neutro', texto: 'agent.overview.state.stopped' },
}

export function Visao({
  agente,
  execucoes,
  uso,
}: {
  agente: Ag
  execucoes: Execucao[]
  uso: { execucoes: number; entrada: number; saida: number }
}) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [detalhe, setDetalhe] = useState<string | null>(null)
  if (!painel) return null
  const nFerramentas = painel.grupos.filter(
    (g) => acessoEfetivo(agente, g.id, painel.workspace.ajustes.principalId) !== 'nenhum',
  ).length
  const nApps = Object.entries(agente.acessos).filter(
    ([k, v]) => k.startsWith('app:') && v !== 'nenhum',
  ).length
  return (
    <div className="perfil-grade">
      {detalhe && <DetalheExecucao id={detalhe} fecha={() => setDetalhe(null)} />}
      <div className="coluna">
        <section className="cartao">
          <div className="cartao-topo">
            <h2>{t('agent.overview.does', { name: agente.nome })}</h2>
            <button
              type="button"
              className="link-botao pequeno"
              onClick={() => vai(`/w/${ws}/a/${agente.id}/instrucoes`)}
            >
              {t('agent.overview.edit')}
            </button>
          </div>
          {agente.instrucoes ? (
            <Texto texto={agente.instrucoes.slice(0, 600)} />
          ) : (
            <p className="discreto">{t('agent.overview.noInstructions')}</p>
          )}
        </section>
        <section className="cartao">
          <h2>{t('agent.overview.recent')}</h2>
          {execucoes.length === 0 ? (
            <p className="discreto">{t('agent.overview.nothing')}</p>
          ) : (
            <ul className="lista-execucoes">
              {execucoes.map((e) => (
                <li key={e.id}>
                  <Etiqueta papel={ESTADO_EXEC[e.estado].papel}>{t(ESTADO_EXEC[e.estado].texto)}</Etiqueta>
                  <span className="item-textos">
                    <span className="item-nome">{e.titulo}</span>
                    <span className="item-sub">
                      {quando(e.criadoEm)}
                      {e.passos.length ? ` · ${plural('agent.overview.steps', e.passos.length)}` : ''}
                      {e.erro ? ` · ${e.erro}` : ''}
                    </span>
                  </span>
                  <button type="button" className="link-botao pequeno" onClick={() => setDetalhe(e.id)}>
                    {t('agent.overview.details')}
                  </button>
                  {e.conversaId && (
                    <button
                      type="button"
                      className="link-botao pequeno"
                      onClick={() => vai(`/w/${ws}/c/${e.conversaId}`)}
                    >
                      {t('agent.overview.view')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <div className="coluna">
        <section className="cartao">
          <div className="cartao-topo">
            <h2>{t('agent.overview.withWhom')}</h2>
            <button
              type="button"
              className="link-botao pequeno"
              onClick={() => vai(`/w/${ws}/equipe/organograma`)}
            >
              {t('agent.overview.orgChart')}
            </button>
          </div>
          <ComQuem agente={agente} />
        </section>
        <section className="cartao">
          <h2>{t('agent.overview.week')}</h2>
          <p className="numero-grande">{uso.execucoes}</p>
          <p className="discreto">
            {t('agent.overview.runs', { tokens: (uso.entrada + uso.saida).toLocaleString(localeDaTela()) })}
          </p>
        </section>
        <section className="cartao">
          <h2>{t('agent.overview.access')}</h2>
          <p className="discreto">
            {t('agent.overview.tools', { n: nFerramentas, total: painel.grupos.length })}
            {nApps ? ` · ${plural('agent.overview.apps', nApps)}` : ''}
            {agente.sitesLiberados
              ? ` · ${t('agent.overview.sites', { n: agente.sitesLiberados.length })}`
              : ''}
          </p>
          <button
            type="button"
            className="link-botao pequeno"
            onClick={() => vai(`/w/${ws}/a/${agente.id}/acesso`)}
          >
            {t('agent.overview.seeChange')}
          </button>
        </section>
      </div>
    </div>
  )
}
