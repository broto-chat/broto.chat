import { agentColor } from '@broto/tokens'
import type { Agent } from '@broto/types'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { nomeDoModelo } from '../../comum/Modelo'
import { Broto } from '../../primitivas/Broto'
import { AvatarPessoa } from '../../primitivas/Gente'
import { Icone } from '../../primitivas/Icone'
import { useSituacoes } from './Agentes'

export function Galeria({ agentes, novoAgente }: { agentes: Agent[]; novoAgente: (() => void) | null }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const situacoes = useSituacoes()
  if (!painel) return null
  const principal = painel.workspace.ajustes.principalId
  const ordenados = [...agentes].sort(
    (a, b) =>
      situacoes.peso(a) - situacoes.peso(b) ||
      Number(b.id === principal) - Number(a.id === principal) ||
      a.criadoEm - b.criadoEm,
  )
  return (
    <>
      {ordenados.length === 0 && <p className="tm-nada">{t('team.list.emptyFiltered')}</p>}
      <div className="tm-galeria">
        {ordenados.map((a) => {
          const resp = painel.membros.find((m) => m.id === a.responsavelId)
          const s = situacoes.de(a)
          return (
            <button key={a.id} type="button" className="tm-cartao" onClick={() => vai(`/w/${ws}/a/${a.id}`)}>
              <span
                className="tm-faixa"
                style={{ '--cor-agente': agentColor[a.cor as keyof typeof agentColor] } as never}
                aria-hidden="true"
              />
              <span className="tm-cartao-broto">
                <Broto
                  cor={a.cor}
                  agenteId={a.id}
                  expressao={a.expressao}
                  estado={a.pausado ? 'sleeping' : a.estado}
                  tamanho={80}
                />
              </span>
              <span className="tm-cartao-nomes">
                <strong>
                  {a.nome}
                  {a.id === principal && (
                    <span className="tm-principal">
                      <Icone nome="estrela" tamanho={11} />
                      {t('team.gallery.main')}
                    </span>
                  )}
                </strong>
                <span>{a.funcao || t('team.common.defaultRole')}</span>
              </span>
              <span className={`tm-situacao ${s.tom}`}>
                {s.tom !== 'quieto' && <i />}
                <span>{t(s.chave, { title: s.titulo ?? '' })}</span>
              </span>
              <span className="tm-cartao-pe">
                {resp ? <AvatarPessoa nome={resp.nome} tamanho={20} /> : null}
                <span className="tm-corta">
                  {resp ? (resp.id === eu ? t('team.map.you') : resp.nome) : t('team.org.admins')}
                </span>
                <span className="tm-folga" />
                <span>{nomeDoModelo(a.provedor, a.modelo)}</span>
              </span>
            </button>
          )
        })}
        {novoAgente && (
          <button type="button" className="tm-cartao novo" onClick={novoAgente}>
            <span className="tm-mais">
              <Icone nome="mais" tamanho={20} />
            </span>
            <strong>{t('team.gallery.newTitle')}</strong>
            <span>{t('team.gallery.newText')}</span>
          </button>
        )}
      </div>
    </>
  )
}
