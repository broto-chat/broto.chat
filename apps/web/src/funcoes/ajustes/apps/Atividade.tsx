import type { Connection, ConnectionUsage } from '@broto/types'
import { useState } from 'react'
import { api } from '../../../cliente/api'
import { vai } from '../../../cliente/rota'
import { useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { useCarrega } from '../../../ganchos/carga'
import { Broto } from '../../../primitivas/Broto'
import { quando, Segmentado } from '../../../primitivas/base'
import { Icone } from '../../../primitivas/Icone'
import { duracao } from './usos'

type Filtro = 'todas' | 'escrever' | 'falharam'

export function AtividadeDaConexao({ conexao }: { conexao: Connection }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [usos, setUsos] = useState<ConnectionUsage[] | null | undefined>(undefined)
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const versao = conexao.atualizadoEm
  useCarrega(
    (vivo) =>
      api
        .usosDaConexao(ws, conexao.id)
        .then((u) => vivo() && setUsos(u))
        .catch(() => vivo() && setUsos(null)),
    [ws, conexao.id, versao],
  )

  const lista = (usos ?? []).filter((u) =>
    filtro === 'falharam' ? !u.ok : filtro === 'escrever' ? u.nivel === 'escrever' : true,
  )
  const agente = (id: string) => agentes.find((a) => a.id === id)

  return (
    <section className="grupo-apps">
      <div className="titulo-com-acao">
        <h3>{t('settings.apps.activity.title')}</h3>
        {!!usos?.length && (
          <Segmentado<Filtro>
            rotulo={t('settings.apps.activity.filter')}
            valor={filtro}
            opcoes={[
              { valor: 'todas', texto: t('settings.apps.activity.all') },
              { valor: 'escrever', texto: t('settings.apps.activity.writes') },
              { valor: 'falharam', texto: t('settings.apps.activity.failed') },
            ]}
            muda={setFiltro}
          />
        )}
      </div>
      {usos === undefined ? (
        <p className="discreto pequeno">{t('settings.apps.activity.loading')}</p>
      ) : usos === null ? (
        <p className="discreto pequeno">{t('settings.apps.activity.unreadable')}</p>
      ) : usos.length === 0 ? (
        <p className="discreto pequeno">{t('settings.apps.activity.empty', { nome: conexao.nome })}</p>
      ) : lista.length === 0 ? (
        <p className="discreto pequeno">{t('settings.apps.activity.noMatch')}</p>
      ) : (
        <ul className="lista-usos">
          {lista.map((u) => {
            const a = agente(u.agenteId)
            return (
              <li key={u.id} className={u.ok ? '' : 'falhou'}>
                <span className={`uso-estado ${u.ok ? 'papel-texto-pronto' : 'papel-texto-erro'}`}>
                  <Icone nome={u.ok ? 'ok' : 'x'} tamanho={14} />
                </span>
                <span className="item-textos">
                  <span className="item-nome">
                    {u.titulo.replace(`${conexao.nome}: `, '')}
                    {u.nivel === 'escrever' && (
                      <span className="uso-muda">{t('settings.apps.activity.changesSomething')}</span>
                    )}
                  </span>
                  <span className="item-sub">
                    {a ? a.nome : t('settings.apps.activity.removedAgent')} · {quando(u.em)} ·{' '}
                    {duracao(u.duracaoMs)}
                  </span>
                  {u.erro && <span className="item-sub papel-texto-erro">{u.erro}</span>}
                </span>
                {a && <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />}
                {u.conversaId && (
                  <button
                    type="button"
                    className="botao-icone"
                    aria-label={t('settings.apps.activity.openChat')}
                    title={t('settings.apps.activity.openChat')}
                    onClick={() => vai(`/w/${ws}/c/${u.conversaId}`)}
                  >
                    <Icone nome="direita" tamanho={16} />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
