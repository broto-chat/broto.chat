import { agentColor } from '@broto/tokens'
import type { Agent } from '@broto/types'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { modelName } from '../../common/Model'
import { Broto } from '../../primitives/Broto'
import { ButtonWithPointer } from '../../primitives/CardWithPointer'
import { Icon } from '../../primitives/Icon'
import { AvatarPerson } from '../../primitives/People'
import { useSituations } from './Agents'

export function Galeria({ agentes, novoAgente }: { agentes: Agent[]; novoAgente: (() => void) | null }) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const situations = useSituations()
  if (!panel) return null
  const main = panel.workspace.ajustes.principalId
  const sorted = [...agentes].sort(
    (a, b) =>
      situations.peso(a) - situations.peso(b) ||
      Number(b.id === main) - Number(a.id === main) ||
      a.criadoEm - b.criadoEm,
  )
  return (
    <>
      {sorted.length === 0 && <p className="tm-nada">{t('team.list.emptyFiltered')}</p>}
      <div className="tm-galeria">
        {sorted.map((a) => {
          const response = panel.membros.find((m) => m.id === a.responsavelId)
          const s = situations.de(a)
          return (
            <ButtonWithPointer
              key={a.id}
              agente={a}
              className="tm-cartao"
              onClick={() => go(`/w/${ws}/a/${a.id}`)}
            >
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
                  {a.id === main && (
                    <span className="tm-principal">
                      <Icon nome="estrela" tamanho={11} />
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
                {response ? <AvatarPerson nome={response.nome} tamanho={20} /> : null}
                <span className="tm-corta">
                  {response ? (response.id === eu ? t('team.map.you') : response.nome) : t('team.org.admins')}
                </span>
                <span className="tm-folga" />
                <span>{modelName(a.provedor, a.modelo)}</span>
              </span>
            </ButtonWithPointer>
          )
        })}
        {novoAgente && (
          <button type="button" className="tm-cartao novo" onClick={novoAgente}>
            <span className="tm-mais">
              <Icon nome="mais" tamanho={20} />
            </span>
            <strong>{t('team.gallery.newTitle')}</strong>
            <span>{t('team.gallery.newText')}</span>
          </button>
        )}
      </div>
    </>
  )
}
