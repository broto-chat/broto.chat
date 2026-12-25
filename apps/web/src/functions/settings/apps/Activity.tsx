import type { Connection, ConnectionUsage } from '@broto/types'
import { useState } from 'react'
import { api } from '../../../client/api'
import { go } from '../../../client/route'
import { useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { useLoad } from '../../../hooks/load'
import { Broto } from '../../../primitives/Broto'
import { Segmented, when } from '../../../primitives/base'
import { Icon } from '../../../primitives/Icon'
import { usagesDuration } from './usages'

type Filter = 'todas' | 'escrever' | 'falharam'

export function ConnectionActivity({ conexao }: { conexao: Connection }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const [usages, setUsages] = useState<ConnectionUsage[] | null | undefined>(undefined)
  const [filter, setFilter] = useState<Filter>('todas')
  const version = conexao.atualizadoEm
  useLoad(
    (alive) =>
      api
        .usosDaConexao(ws, conexao.id)
        .then((u) => alive() && setUsages(u))
        .catch(() => alive() && setUsages(null)),
    [ws, conexao.id, version],
  )

  const list = (usages ?? []).filter((u) =>
    filter === 'falharam' ? !u.ok : filter === 'escrever' ? u.nivel === 'escrever' : true,
  )
  const agent = (id: string) => agents.find((a) => a.id === id)

  return (
    <section className="grupo-apps">
      <div className="titulo-com-acao">
        <h3>{t('settings.apps.activity.title')}</h3>
        {!!usages?.length && (
          <Segmented<Filter>
            rotulo={t('settings.apps.activity.filter')}
            valor={filter}
            opcoes={[
              { valor: 'todas', texto: t('settings.apps.activity.all') },
              { valor: 'escrever', texto: t('settings.apps.activity.writes') },
              { valor: 'falharam', texto: t('settings.apps.activity.failed') },
            ]}
            muda={setFilter}
          />
        )}
      </div>
      {usages === undefined ? (
        <p className="discreto pequeno">{t('settings.apps.activity.loading')}</p>
      ) : usages === null ? (
        <p className="discreto pequeno">{t('settings.apps.activity.unreadable')}</p>
      ) : usages.length === 0 ? (
        <p className="discreto pequeno">{t('settings.apps.activity.empty', { nome: conexao.nome })}</p>
      ) : list.length === 0 ? (
        <p className="discreto pequeno">{t('settings.apps.activity.noMatch')}</p>
      ) : (
        <ul className="lista-usos">
          {list.map((u) => {
            const a = agent(u.agenteId)
            return (
              <li key={u.id} className={u.ok ? '' : 'falhou'}>
                <span className={`uso-estado ${u.ok ? 'papel-texto-pronto' : 'papel-texto-erro'}`}>
                  <Icon nome={u.ok ? 'ok' : 'x'} tamanho={14} />
                </span>
                <span className="item-textos">
                  <span className="item-nome">
                    {u.titulo.replace(`${conexao.nome}: `, '')}
                    {u.nivel === 'escrever' && (
                      <span className="uso-muda">{t('settings.apps.activity.changesSomething')}</span>
                    )}
                  </span>
                  <span className="item-sub">
                    {a ? a.nome : t('settings.apps.activity.removedAgent')} · {when(u.em)} ·{' '}
                    {usagesDuration(u.duracaoMs)}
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
                    onClick={() => go(`/w/${ws}/c/${u.conversaId}`)}
                  >
                    <Icon nome="direita" tamanho={16} />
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
