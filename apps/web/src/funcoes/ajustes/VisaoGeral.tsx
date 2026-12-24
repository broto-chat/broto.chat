import type { AiAccount, InboxHealthServer } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Botao, hora } from '../../primitivas/base'
import { dinheiro } from '../../primitivas/Gente'
import { Icone } from '../../primitivas/Icone'
import { useAtualizacaoServidor } from './servidor/Atualizacao'

interface Passo {
  id: string
  titulo: string
  texto: string
  feito: boolean
  onde: string
}

const PROBLEMA_CONTA: Record<AiAccount['estado'], Chave | null> = {
  active: null,
  limit: 'settings.overview.problem.limit',
  invalid: 'settings.overview.problem.invalid',
  disabled: 'settings.overview.problem.disabled',
}

export function VisaoGeral() {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const servidor = useAtualizacaoServidor().estado
  const [contas, setContas] = useState<AiAccount[] | null | undefined>(undefined)
  const [saude, setSaude] = useState<InboxHealthServer | null | undefined>(undefined)
  const ws = painel?.workspace.id
  const podeContas = painel?.permissoes.includes('chaves.ia') ?? false
  const donoDoServidor = !!servidor && servidor.modo !== 'nenhum'
  useCarrega(() => {
    if (!ws || !podeContas) return
    api.contasIa(ws).then(setContas, () => setContas(null))
  }, [ws, podeContas])
  useCarrega(() => {
    if (!ws || !donoDoServidor) return
    api.saudeServidor(ws).then(setSaude, () => setSaude(null))
  }, [ws, donoDoServidor])
  if (!painel || !ws) return null
  const ir = (c: string) => vai(`/w/${ws}/ajustes/${c}`)
  const a = painel.workspace.ajustes

  const passos: Passo[] = [
    {
      id: 'ia',
      titulo: t('settings.overview.step.ai.title'),
      texto: t('settings.overview.step.ai.hint'),
      feito: painel.agentes.some((x) => x.provedor !== 'demo'),
      onde: 'ia',
    },
    {
      id: 'pessoas',
      titulo: t('settings.overview.step.people.title'),
      texto: t('settings.overview.step.people.hint'),
      feito: painel.membros.length > 1,
      onde: 'pessoas',
    },
    {
      id: 'apps',
      titulo: t('settings.overview.step.apps.title'),
      texto: t('settings.overview.step.apps.hint'),
      feito: painel.conexoes.some((c) => c.estado === 'connected'),
      onde: 'apps/loja',
    },
    {
      id: 'maquina',
      titulo: t('settings.overview.step.machine.title'),
      texto: t('settings.overview.step.machine.hint'),
      feito: painel.maquinas.length > 0,
      onde: 'maquinas',
    },
    {
      id: 'marca',
      titulo: t('settings.overview.step.brand.title'),
      texto: t('settings.overview.step.brand.hint'),
      feito: Boolean(a.logo || a.simbolo),
      onde: 'workspace',
    },
  ]
  const feitos = passos.filter((p) => p.feito).length

  const contasComProblema = (contas ?? []).filter((c) => PROBLEMA_CONTA[c.estado])
  const linhasDoServidor = (saude?.linhas ?? []).filter((l) => l.estado !== 'ok')
  const u = painel.meuUso

  return (
    <>
      <header className="ajustes-topo">
        <h2>{t('settings.overview.title')}</h2>
        <p className="discreto">{t('settings.overview.hint')}</p>
      </header>

      {feitos < passos.length && (
        <section className="grupo-ajustes">
          <h3>{t('settings.overview.ready', { feitos, total: passos.length })}</h3>
          <div className="barra-progresso" aria-hidden="true">
            <span style={{ width: `${(feitos / passos.length) * 100}%` }} />
          </div>
          <ul className="passos-prontos">
            {passos.map((p) => (
              <li key={p.id} className={p.feito ? 'feito' : ''}>
                <span className="passo-marca" aria-hidden="true">
                  {p.feito ? <Icone nome="ok" tamanho={13} /> : null}
                </span>
                <span className="passo-texto">
                  <strong>{p.titulo}</strong>
                  <span className="discreto">{p.texto}</span>
                </span>
                {!p.feito && (
                  <Botao pequeno onClick={() => ir(p.onde)}>
                    {t('settings.overview.do')}
                  </Botao>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grupo-ajustes">
        <h3>{t('settings.overview.now')}</h3>
        <div className="cartoes-visao">
          <button type="button" className="cartao-visao" onClick={() => ir('ia/uso')}>
            <span className="discreto pequeno">{t('settings.overview.usage.title')}</span>
            <strong>{dinheiro(u.gasto)}</strong>
            <span className="discreto pequeno">
              {u.limite !== null
                ? plural('settings.overview.usage.withLimit', u.pedidos, { limite: dinheiro(u.limite) })
                : plural('settings.overview.usage.noLimit', u.pedidos)}
            </span>
          </button>
          {podeContas && (
            <button
              type="button"
              className={`cartao-visao ${contasComProblema.length ? 'atencao' : ''}`}
              onClick={() => ir('ia')}
            >
              <span className="discreto pequeno">{t('settings.overview.accounts.title')}</span>
              <strong>
                {contas === undefined
                  ? '…'
                  : contas === null
                    ? t('settings.overview.accounts.see')
                    : contasComProblema.length
                      ? t('settings.overview.accounts.withProblem', { n: contasComProblema.length })
                      : t('settings.overview.accounts.ok', { n: contas.length })}
              </strong>
              <span className="discreto pequeno">
                {contasComProblema
                  .slice(0, 2)
                  .map((c) => {
                    const problema = t(PROBLEMA_CONTA[c.estado] as Chave)
                    return c.estado === 'limit' && c.limiteAte
                      ? t('settings.overview.accounts.lineUntil', {
                          apelido: c.apelido,
                          problema,
                          hora: hora(c.limiteAte),
                        })
                      : t('settings.overview.accounts.line', { apelido: c.apelido, problema })
                  })
                  .join(' · ') || t('settings.overview.accounts.fine')}
              </span>
            </button>
          )}
          {donoDoServidor && (
            <button
              type="button"
              className={`cartao-visao ${linhasDoServidor.length ? 'atencao' : ''}`}
              onClick={() => ir('servidor')}
            >
              <span className="discreto pequeno">{t('settings.overview.server.title')}</span>
              <strong>
                {saude === undefined
                  ? '…'
                  : saude === null
                    ? t('settings.overview.server.see')
                    : linhasDoServidor.length
                      ? t('settings.overview.server.toSee', { n: linhasDoServidor.length })
                      : t('settings.overview.server.allGood')}
              </strong>
              <span className="discreto pequeno">
                {linhasDoServidor
                  .slice(0, 2)
                  .map((l) => l.titulo)
                  .join(' · ') || `broto.chat ${servidor?.atual ?? ''}`}
              </span>
            </button>
          )}
        </div>
      </section>
    </>
  )
}
