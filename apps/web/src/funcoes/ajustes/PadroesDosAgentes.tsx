import { modeName } from '@broto/types'
import { useState } from 'react'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { Botao, Interruptor, Segmentado } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { Linha } from '../../primitivas/Linha'
import { opcaoAgente } from '../../primitivas/opcoes'
import { useAjustaWorkspace } from './ajustaWorkspace'

export function PadroesDosAgentes() {
  const { t, plural } = useT()
  const painel = useEstado((e) => e.painel)
  const [erro, setErro] = useState('')
  const ajusta = useAjustaWorkspace(setErro)
  if (!painel) return null
  const ws = painel.workspace
  const pode = painel.permissoes.includes('workspace.ajustes')
  const agentes = painel.agentes.filter((a) => !a.arquivado)
  const principal = agentes.find((a) => a.id === ws.ajustes.principalId)
  return (
    <>
      <header className="ajustes-topo">
        <h2>{t('settings.agentDefaults.title')}</h2>
        <p className="discreto">{t('settings.agentDefaults.hint')}</p>
      </header>
      {!pode && <p className="aviso-linha atencao">{t('settings.agentDefaults.noPermission')}</p>}
      {erro && <p className="erro-texto">{erro}</p>}
      <section className="grupo-ajustes">
        <div className="lista-ajustes">
          <Linha
            titulo={t('settings.agentDefaults.rightHand.title')}
            texto={t('settings.agentDefaults.rightHand.hint')}
          >
            <Escolha
              rotulo={t('settings.agentDefaults.rightHand.title')}
              desativado={!pode}
              valor={principal?.id ?? ''}
              vazio={t('settings.agentDefaults.rightHand.none')}
              opcoes={agentes.map((a) => opcaoAgente(a, a.funcao || undefined))}
              muda={(id) =>
                ajusta(
                  { ajustes: { principalId: id || null } },
                  t('settings.agentDefaults.rightHand.changed', {
                    nome:
                      agentes.find((a) => a.id === id)?.nome ?? t('settings.agentDefaults.rightHand.noAgent'),
                  }),
                  { ajustes: { principalId: ws.ajustes.principalId ?? null } },
                )
              }
            />
          </Linha>
          <Linha
            titulo={t('settings.agentDefaults.autonomy.title')}
            texto={t('settings.agentDefaults.autonomy.hint')}
          >
            <button
              type="button"
              className="link-botao link-com-seta"
              onClick={() => vai(`/w/${ws.id}/ajustes/comportamento/autonomia`)}
            >
              {plural('settings.agentDefaults.autonomy.rules', ws.ajustes.autonomia.regras.length, {
                modo: modeName(ws.ajustes.autonomia.modo),
              })}
              <Icone nome="direita" tamanho={13} />
            </button>
          </Linha>
          <Linha
            titulo={t('settings.agentDefaults.language.title')}
            texto={t('settings.agentDefaults.language.hint')}
          >
            <Segmentado
              rotulo={t('settings.agentDefaults.language.label')}
              valor={ws.ajustes.linguagem}
              opcoes={[
                { valor: 'simples', texto: t('settings.agentDefaults.language.simple') },
                { valor: 'tecnica', texto: t('settings.agentDefaults.language.technical') },
              ]}
              desligado={!pode}
              muda={(v) =>
                ajusta(
                  { ajustes: { linguagem: v } },
                  v === 'simples'
                    ? t('settings.agentDefaults.language.simpleDone')
                    : t('settings.agentDefaults.language.technicalDone'),
                  { ajustes: { linguagem: ws.ajustes.linguagem } },
                )
              }
            />
          </Linha>
          <Linha
            titulo={t('settings.agentDefaults.howIDid.title')}
            texto={t('settings.agentDefaults.howIDid.hint')}
          >
            <Interruptor
              rotulo={t('settings.agentDefaults.howIDid.label')}
              ligado={ws.ajustes.comoFizAberto}
              desligado={!pode}
              muda={(v) =>
                ajusta(
                  { ajustes: { comoFizAberto: v } },
                  v ? t('settings.agentDefaults.howIDid.on') : t('settings.agentDefaults.howIDid.off'),
                  {
                    ajustes: { comoFizAberto: ws.ajustes.comoFizAberto },
                  },
                )
              }
            />
          </Linha>
          <NetworkExceptions list={ws.ajustes.networkExceptions ?? []} disabled={!pode} save={ajusta} />
        </div>
      </section>
    </>
  )
}

function NetworkExceptions({
  list,
  disabled,
  save,
}: {
  list: string[]
  disabled: boolean
  save: ReturnType<typeof useAjustaWorkspace>
}) {
  const { t } = useT()
  const [value, setValue] = useState('')
  const change = (next: string[], text: string) => save({ ajustes: { networkExceptions: next } }, text)
  return (
    <Linha
      titulo={t('settings.agentDefaults.network.title')}
      texto={t('settings.agentDefaults.network.hint')}
    >
      <div>
        {list.map((entry) => (
          <div className="linha" key={entry}>
            <code>{entry}</code>
            <button
              type="button"
              className="link-botao"
              disabled={disabled}
              aria-label={t('settings.agentDefaults.network.remove', { endereco: entry })}
              onClick={() =>
                change(
                  list.filter((x) => x !== entry),
                  t('settings.agentDefaults.network.removed', { endereco: entry }),
                )
              }
            >
              <Icone nome="x" tamanho={13} />
            </button>
          </div>
        ))}
        <form
          className="linha"
          onSubmit={async (e) => {
            e.preventDefault()
            const entry = value.trim()
            if (!entry) return
            await change([...list, entry], t('settings.agentDefaults.network.added', { endereco: entry }))
            setValue('')
          }}
        >
          <input
            value={value}
            disabled={disabled}
            onChange={(e) => setValue(e.target.value)}
            placeholder={t('settings.agentDefaults.network.placeholder')}
            aria-label={t('settings.agentDefaults.network.label')}
          />
          <Botao type="submit" disabled={disabled || !value.trim()}>
            {t('settings.agentDefaults.network.add')}
          </Botao>
        </form>
      </div>
    </Linha>
  )
}
