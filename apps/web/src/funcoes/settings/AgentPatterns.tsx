import { modeName } from '@broto/types'
import { useState } from 'react'
import { go } from '../../cliente/route'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { Interruptor, Segmented } from '../../primitivas/base'
import { Choice } from '../../primitivas/Choice'
import { Icon } from '../../primitivas/Icon'
import { Line } from '../../primitivas/Line'
import { agentOption } from '../../primitivas/options'
import { useAdjustWorkspace } from './adjustWorkspace'

export function AgentPatterns() {
  const { t, plural } = useT()
  const panel = useEstado((e) => e.painel)
  const [error, setError] = useState('')
  const adjust = useAdjustWorkspace(setError)
  if (!panel) return null
  const ws = panel.workspace
  const can = panel.permissoes.includes('workspace.ajustes')
  const agents = panel.agentes.filter((a) => !a.arquivado)
  const main = agents.find((a) => a.id === ws.ajustes.principalId)
  return (
    <>
      <header className="ajustes-topo">
        <h2>{t('settings.agentDefaults.title')}</h2>
        <p className="discreto">{t('settings.agentDefaults.hint')}</p>
      </header>
      {!can && <p className="aviso-linha atencao">{t('settings.agentDefaults.noPermission')}</p>}
      {error && <p className="erro-texto">{error}</p>}
      <section className="grupo-ajustes">
        <div className="lista-ajustes">
          <Line
            titulo={t('settings.agentDefaults.rightHand.title')}
            texto={t('settings.agentDefaults.rightHand.hint')}
          >
            <Choice
              rotulo={t('settings.agentDefaults.rightHand.title')}
              desativado={!can}
              valor={main?.id ?? ''}
              vazio={t('settings.agentDefaults.rightHand.none')}
              opcoes={agents.map((a) => agentOption(a, a.funcao || undefined))}
              muda={(id) =>
                adjust(
                  { ajustes: { principalId: id || null } },
                  t('settings.agentDefaults.rightHand.changed', {
                    nome:
                      agents.find((a) => a.id === id)?.nome ?? t('settings.agentDefaults.rightHand.noAgent'),
                  }),
                  { ajustes: { principalId: ws.ajustes.principalId ?? null } },
                )
              }
            />
          </Line>
          <Line
            titulo={t('settings.agentDefaults.autonomy.title')}
            texto={t('settings.agentDefaults.autonomy.hint')}
          >
            <button
              type="button"
              className="link-botao link-com-seta"
              onClick={() => go(`/w/${ws.id}/ajustes/comportamento/autonomia`)}
            >
              {plural('settings.agentDefaults.autonomy.rules', ws.ajustes.autonomia.regras.length, {
                modo: modeName(ws.ajustes.autonomia.modo),
              })}
              <Icon nome="direita" tamanho={13} />
            </button>
          </Line>
          <Line
            titulo={t('settings.agentDefaults.language.title')}
            texto={t('settings.agentDefaults.language.hint')}
          >
            <Segmented
              rotulo={t('settings.agentDefaults.language.label')}
              valor={ws.ajustes.linguagem}
              opcoes={[
                { valor: 'simples', texto: t('settings.agentDefaults.language.simple') },
                { valor: 'tecnica', texto: t('settings.agentDefaults.language.technical') },
              ]}
              desligado={!can}
              muda={(v) =>
                adjust(
                  { ajustes: { linguagem: v } },
                  v === 'simples'
                    ? t('settings.agentDefaults.language.simpleDone')
                    : t('settings.agentDefaults.language.technicalDone'),
                  { ajustes: { linguagem: ws.ajustes.linguagem } },
                )
              }
            />
          </Line>
          <Line
            titulo={t('settings.agentDefaults.howIDid.title')}
            texto={t('settings.agentDefaults.howIDid.hint')}
          >
            <Interruptor
              rotulo={t('settings.agentDefaults.howIDid.label')}
              ligado={ws.ajustes.comoFizAberto}
              desligado={!can}
              muda={(v) =>
                adjust(
                  { ajustes: { comoFizAberto: v } },
                  v ? t('settings.agentDefaults.howIDid.on') : t('settings.agentDefaults.howIDid.off'),
                  {
                    ajustes: { comoFizAberto: ws.ajustes.comoFizAberto },
                  },
                )
              }
            />
          </Line>
        </div>
      </section>
    </>
  )
}
