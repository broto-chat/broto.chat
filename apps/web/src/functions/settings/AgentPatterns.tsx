import { modeName, pastedException } from '@broto/types'
import { useId, useState } from 'react'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { Button, Interruptor, Segmented } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { Line } from '../../primitives/Line'
import { agentOption } from '../../primitives/options'
import { useAdjustWorkspace } from './adjustWorkspace'

export function AgentPatterns() {
  const { t, plural } = useT()
  const panel = useAppState((e) => e.painel)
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
          <NetworkExceptions list={ws.ajustes.networkExceptions ?? []} disabled={!can} />
        </div>
      </section>
    </>
  )
}

function NetworkExceptions({ list, disabled }: { list: string[]; disabled: boolean }) {
  const { t } = useT()
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const errorId = useId()
  const save = useAdjustWorkspace(setError)
  const change = (next: string[], text: string) => save({ ajustes: { networkExceptions: next } }, text)
  return (
    <Line titulo={t('settings.agentDefaults.network.title')} texto={t('settings.agentDefaults.network.hint')}>
      <div>
        {list.map((entry) => (
          <div className="linha" key={entry}>
            <code>{entry}</code>
            <button
              type="button"
              className="botao-icone"
              disabled={disabled}
              aria-label={t('settings.agentDefaults.network.remove', { address: entry })}
              onClick={() =>
                change(
                  list.filter((x) => x !== entry),
                  t('settings.agentDefaults.network.removed', { address: entry }),
                )
              }
            >
              <Icon nome="x" tamanho={13} />
            </button>
          </div>
        ))}
        <form
          className="linha"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!value.trim()) return
            const entry = pastedException(value)
            if (!entry) return setError(t('settings.agentDefaults.network.invalid'))
            const saved = await change(
              [...list, entry],
              t('settings.agentDefaults.network.added', { address: entry }),
            )
            if (saved) setValue('')
          }}
        >
          <input
            value={value}
            disabled={disabled}
            onChange={(e) => {
              setValue(e.target.value)
              setError('')
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            placeholder={t('settings.agentDefaults.network.placeholder')}
            aria-label={t('settings.agentDefaults.network.label')}
          />
          <Button type="submit" disabled={disabled || !value.trim()}>
            {t('settings.agentDefaults.network.add')}
          </Button>
        </form>
        {error && (
          <p className="erro-texto" id={errorId} role="alert">
            {error}
          </p>
        )}
      </div>
    </Line>
  )
}
