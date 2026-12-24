import { vai } from '../../cliente/rota'
import { useEstado, usePode } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { usePreferencia } from '../../ganchos/preferencia'
import { Icone, type NomeIcone } from '../../primitivas/Icone'
import { Menu } from '../../primitivas/Menu'
import { Agentes, type VistaAgentes } from './Agentes'
import { Governanca } from './Governanca'
import { ListaPessoas } from './ListaPessoas'
import { Mapa } from './Mapa'
import { Organograma } from './Organograma'
import { Pedidos } from './Pedidos'
import { Setores } from './Setores'

const ABAS: [string, Chave][] = [
  ['agentes', 'team.tabs.agents'],
  ['pessoas', 'team.tabs.people'],
  ['organograma', 'team.views.orgChart'],
]

const MAIS: [string, Chave, NomeIcone][] = [
  ['mapa', 'team.views.map', 'hash'],
  ['pedidos', 'team.views.requests', 'conversa'],
  ['setores', 'team.views.departments', 'pilha'],
  ['governanca', 'team.views.governance', 'escudo'],
]

export function Equipe({ vista, novoAgente }: { vista: string; novoAgente: () => void }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const criaAgente = usePode('agentes.criar')
  const [preferida, setPreferida] = usePreferencia<VistaAgentes>('equipe-vista', 'galeria')
  if (!painel) return null
  const doAgente = vista === 'lista' || vista === 'galeria' ? vista : null
  const outra = [...ABAS.slice(1), ...MAIS].some((v) => v[0] === vista) ? vista : null
  const atual = outra ?? 'agentes'
  const vazia = painel.agentes.length === 0
  const ir = (v: string) => vai(`/w/${ws}/equipe${v === 'agentes' ? '' : `/${v}`}`)
  return (
    <div className={`tm-pagina tm-vista-${atual}`}>
      <header className="tm-topo">
        <h1 title={t('team.hint')}>{t('team.title')}</h1>
        <nav className="tm-abas" aria-label={t('team.tabs.label')}>
          {ABAS.map(([k, rotulo]) => (
            <button
              key={k}
              type="button"
              className={atual === k ? 'sel' : ''}
              aria-current={atual === k ? 'page' : undefined}
              onClick={() => ir(k)}
            >
              {t(rotulo)}
            </button>
          ))}
          {!vazia && (
            <Menu
              rotulo={t('team.tabs.more')}
              classeBase="tm-aba-mais"
              className={MAIS.some((v) => v[0] === atual) ? 'sel' : ''}
              gatilho={
                <>
                  {t('team.tabs.more')} <Icone nome="baixo" tamanho={12} />
                </>
              }
              itens={MAIS.map(([k, rotulo, icone]) => ({ rotulo: t(rotulo), icone, faz: () => ir(k) }))}
            />
          )}
        </nav>
        {painel.escopo !== 'tudo' && (
          <span className="tm-escopo" title={t('team.scope.hint')}>
            {painel.escopo === 'setores' ? t('team.scope.departments') : t('team.scope.agents')}
          </span>
        )}
        <span className="tm-folga" />
        {criaAgente && (
          <button type="button" className={`tm-btn ${vazia ? '' : 'claro'}`} onClick={novoAgente}>
            {!vazia && <Icone nome="mais" tamanho={15} />}
            {t('team.new')}
          </button>
        )}
      </header>
      {atual === 'agentes' && (
        <Agentes
          vista={doAgente ?? preferida}
          muda={(v) => {
            setPreferida(v)
            ir(v)
          }}
          novoAgente={novoAgente}
          podeCriar={criaAgente}
        />
      )}
      {atual === 'pessoas' && <ListaPessoas />}
      {atual === 'organograma' && <Organograma />}
      {MAIS.some((v) => v[0] === atual) && (
        <div className="tm-rolagem">
          <div className="tm-coluna tm-antiga">
            {atual === 'mapa' && <Mapa />}
            {atual === 'pedidos' && <Pedidos />}
            {atual === 'setores' && <Setores />}
            {atual === 'governanca' && <Governanca />}
          </div>
        </div>
      )}
    </div>
  )
}
