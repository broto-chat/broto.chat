import type { Machine } from '@broto/types'
import { type FormEvent, useState } from 'react'
import { api } from '../../client/api'
import { reload, useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { agentMachine, Command, TYPES } from '../../common/machines'
import { approve } from '../../common/team'
import { Button } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { Menu } from '../../primitives/Menu'
import { MachineCard } from './machines/MachineCard'
import { NewInCloud } from './machines/NewInCloud'
import { SettingsTop } from './SettingsTop'

export function MachinesSection() {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const [fresh, setNew] = useState<Machine['tipo'] | null>(null)
  const [nome, setName] = useState('')
  const [error, setError] = useState('')
  const [defaultError, setDefaultError] = useState('')
  const [command, setCommand] = useState<{ maquinaId: string; comando: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  if (!panel) return null
  const ws = panel.workspace.id
  const can = panel.permissoes.includes('maquinas.gerenciar')

  const create = async (e: FormEvent) => {
    e.preventDefault()
    if (!fresh || fresh === 'cloud') return
    setError('')
    setBusy(true)
    try {
      const r = await api.criaMaquina(ws, {
        nome: nome || TYPES.find((x) => x.tipo === fresh)?.titulo || t('settings.machines.defaultName'),
        tipo: fresh,
      })
      if (r.comando) setCommand({ maquinaId: r.maquina.id, comando: r.comando })
      setNew(null)
      setName('')
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const chooseType = (type: Machine['tipo']) => {
    setNew(type)
    setName(
      type === 'server'
        ? t('settings.machines.thisServer')
        : type === 'docker'
          ? t('settings.machines.container')
          : '',
    )
  }

  return (
    <>
      <SettingsTop title={t('settings.machines.title')} text={t('settings.machines.hint')}>
        {can && (
          <Menu
            label={t('settings.machines.addOne')}
            baseClass="botao botao-principal botao-p"
            trigger={
              <>
                {t('settings.machines.addOne')}
                <Icon name="baixo" size={14} />
              </>
            }
            items={TYPES.filter((tp) => !tp.emBreve).map((tp) => ({
              rotulo: tp.titulo,
              icone: tp.icone,
              faz: () => chooseType(tp.tipo),
            }))}
          />
        )}
      </SettingsTop>
      {!can && (
        <p className="aviso-faixa">
          <Icon name="cadeado" size={15} /> {t('settings.machines.readOnly')}
        </p>
      )}

      {command && (
        <section className="cartao aviso-comando">
          <strong>{t('settings.machines.run.title')}</strong>
          <p className="discreto">
            {t('settings.machines.run.before')}
            <code>--tela</code>
            {t('settings.machines.run.mid')}
            <code>--servico</code>
            {t('settings.machines.run.after')}
          </p>
          <Command command={command.comando} />
          <Button pequeno tipo="fantasma" onClick={() => setCommand(null)}>
            {t('settings.machines.done')}
          </Button>
        </section>
      )}

      {panel.maquinas.length > 0 && (
        <section className="grupo-ajustes" aria-label={t('settings.machines.agents.title')}>
          <div className="lista-ajustes">
            <div className="linha-ajuste">
              <div className="item-textos">
                <span className="item-nome">{t('settings.machines.agents.default')}</span>
                <span className="item-sub">{t('settings.machines.agents.hint')}</span>
              </div>
              <Choice
                label={t('settings.machines.agents.title')}
                disabled={!panel.permissoes.includes('maquinas.gerenciar')}
                value={panel.workspace.ajustes.maquinaPadraoId ?? 'nenhuma'}
                options={[
                  ...panel.maquinas.map((x) => ({
                    valor: x.id,
                    rotulo: x.nome,
                    sub: x.estado === 'connected' ? t('settings.machines.on') : t('settings.machines.off'),
                  })),
                  {
                    valor: 'nenhuma',
                    rotulo: t('settings.machines.none'),
                    sub: t('settings.machines.none.hint'),
                  },
                ]}
                onChange={async (v) => {
                  setDefaultError('')
                  try {
                    await api.ajusta(ws, { ajustes: { maquinaPadraoId: v === 'nenhuma' ? null : v } })
                    await reload()
                  } catch (x) {
                    setDefaultError((x as Error).message)
                  }
                }}
              />
            </div>
            {defaultError && (
              <p className="erro-texto" role="alert">
                {defaultError}
              </p>
            )}
          </div>
        </section>
      )}

      <section className="grupo-ajustes">
        <h3>{t('settings.machines.team')}</h3>
        {panel.maquinas.length === 0 ? (
          <p className="discreto margem-baixo">{t('settings.machines.empty')}</p>
        ) : (
          panel.maquinas.map((m) => (
            <MachineCard
              key={m.id}
              machine={m}
              agents={panel.agentes.filter((a) => agentMachine(a, panel.workspace) === m.id)}
              can={can}
              assume={(a) => can || approve(panel, eu, a)}
              onNewCommand={async () => {
                const r = await api.novoTokenMaquina(ws, m.id)
                setCommand({ maquinaId: m.id, comando: r.comando })
              }}
            />
          ))
        )}
      </section>

      {can && (
        <section className="grupo-ajustes">
          <h3>{t('settings.machines.add')}</h3>
          <div className="tipos-maquina">
            {TYPES.map((tp) => (
              <button
                key={tp.tipo}
                type="button"
                className={`tipo-maquina ${fresh === tp.tipo ? 'sel' : ''}`}
                disabled={tp.emBreve}
                onClick={() => chooseType(tp.tipo)}
              >
                <span className="maquina-icone">
                  <Icon name={tp.icone} size={18} />
                </span>
                <strong>
                  {tp.titulo}{' '}
                  {tp.emBreve && <span className="selo-breve">{t('settings.machines.soon')}</span>}
                </strong>
                <span className="discreto pequeno">{tp.texto}</span>
              </button>
            ))}
          </div>
          {fresh && fresh !== 'cloud' && (
            <form className="linha nova-maquina" onSubmit={create}>
              <input
                value={nome}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  fresh === 'connected'
                    ? t('settings.machines.nameHint.connected')
                    : t('settings.machines.name')
                }
                aria-label={t('settings.machines.nameLabel')}
                maxLength={60}
              />
              <Button tipo="principal" type="submit" disabled={busy}>
                {fresh === 'connected' ? t('settings.machines.generate') : t('settings.machines.connect')}
              </Button>
            </form>
          )}
          {fresh === 'cloud' && <NewInCloud ws={ws} onReady={() => setNew(null)} />}
          {error && <p className="erro-texto">{error}</p>}
        </section>
      )}
    </>
  )
}
