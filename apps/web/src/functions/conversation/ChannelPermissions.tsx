import {
  CHANNEL_ACTIONS,
  type ChannelAction,
  type ChannelException,
  type Conversation,
  canInChannel,
  type ExceptionValue,
} from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { t, useT } from '../../common/i18n'
import { myContext } from '../../common/team'
import { Choice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { Modal } from '../../primitives/Modal'
import { noticesNotify, notifyError } from '../../primitives/Notices'
import { AvatarPerson, DepartmentMark, ROLE_NAME } from '../../primitives/People'

export function useCanInChannel(conversation: Conversation | null | undefined, action: ChannelAction) {
  const panel = useAppState((e) => e.painel)
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  if (!panel || !conversation || conversation.tipo !== 'channel') return true
  return canInChannel(action, eu, myContext(panel, eu), conversation.permissoes ?? []).pode
}

export function permissionSummary(c: Conversation) {
  const n = (c.permissoes ?? []).filter((e) => e.enviar || e.chamar || e.gerenciar).length
  return n
    ? t(n === 1 ? 'chat.perms.exceptions.one' : 'chat.perms.exceptions.other', { n })
    : t('chat.perms.followsRoles')
}

export function ChannelPermissions({
  conversation,
  onClose,
}: {
  conversation: Conversation
  onClose: () => void
}) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const [list, setList] = useState<ChannelException[]>(conversation.permissoes ?? [])
  const [saving, setSaving] = useState(false)
  if (!panel) return null
  const can = canInChannel('gerenciar', eu, myContext(panel, eu), conversation.permissoes ?? []).pode
  const isOwner = panel.cargo === 'owner'

  const targets: { alvo: string; nome: string; sub: string; marca: React.ReactNode; acima: boolean }[] = [
    {
      alvo: 'todos',
      nome: t('chat.perms.everyone'),
      sub: t('chat.perms.everyoneHint'),
      marca: <Icon name="pessoas" size={16} />,
      acima: false,
    },
    {
      alvo: 'cargo:admin',
      nome: t('chat.perms.admins'),
      sub: t('chat.perms.role'),
      marca: <DepartmentMark department={{ cor: 'bleu' }} />,
      acima: !isOwner,
    },
    {
      alvo: 'cargo:membro',
      nome: t('chat.perms.members'),
      sub: t('chat.perms.role'),
      marca: <DepartmentMark department={{ cor: 'vert' }} />,
      acima: false,
    },
    ...panel.cargosTime.map((c) => ({
      alvo: `cargo:${c.id}`,
      nome: c.nome,
      sub: t('chat.perms.teamRole'),
      marca: <DepartmentMark department={c} />,
      acima: false,
    })),
    ...panel.membros
      .filter((m) => m.cargo !== 'owner')
      .map((m) => ({
        alvo: `pessoa:${m.id}`,
        nome: m.id === eu ? t('chat.perms.you', { nome: m.nome }) : m.nome,
        sub: ROLE_NAME[m.cargo],
        marca: <AvatarPerson name={m.nome} size={18} />,
        acima: m.cargo === 'admin' && !isOwner && panel.cargo !== 'admin',
      })),
  ]
  const withException = targets.filter((a) => list.some((e) => e.alvo === a.alvo))
  const withoutException = targets.filter((a) => !list.some((e) => e.alvo === a.alvo) && !a.acima)

  const defaultOf = (target: string, action: ChannelAction) => {
    const info = CHANNEL_ACTIONS.find((a) => a.id === action)
    if (!info) return ''
    if (target.startsWith('pessoa:')) {
      const m = panel.membros.find((x) => `pessoa:${x.id}` === target)
      if (!m) return ''
      const r = canInChannel(
        action,
        m.id,
        {
          cargo: m.cargo,
          cargos: m.cargos,
          todos: panel.workspace.ajustes.permissoesTodos,
          cargosTime: panel.cargosTime,
        },
        list.filter((e) => e.alvo !== target),
      )
      const why =
        r.por === 'padrao'
          ? t('chat.perms.byRoles')
          : r.por === 'cargo'
            ? t('chat.perms.byRoleException')
            : t('chat.perms.byEveryoneException')
      return t(r.pode ? 'chat.perms.defaultCan' : 'chat.perms.defaultCannot', { why })
    }
    if (target === 'todos') return t('chat.perms.defaultFollows')
    const id = target.slice(6)
    const permissionSet =
      id === 'admin'
        ? null
        : id === 'member'
          ? panel.workspace.ajustes.permissoesTodos
          : [
              ...panel.workspace.ajustes.permissoesTodos,
              ...(panel.cargosTime.find((c) => c.id === id)?.permissoes ?? []),
            ]
    const has = !permissionSet || permissionSet.includes(info.padrao)
    return t(has ? 'chat.perms.defaultAllowed' : 'chat.perms.defaultDenied')
  }

  const change = (target: string, action: ChannelAction, v: ExceptionValue | 'padrao') =>
    setList((l) =>
      l
        .map((e) => {
          if (e.alvo !== target) return e
          const n = { ...e }
          if (v === 'padrao') delete n[action]
          else n[action] = v
          return n
        })
        .filter((e) => e.enviar || e.chamar || e.gerenciar || e.alvo === target),
    )

  const save = async () => {
    setSaving(true)
    const before = conversation.permissoes ?? []
    const clear = list.filter((e) => e.enviar || e.chamar || e.gerenciar)
    try {
      await api.mudaConversa(ws, conversation.id, { permissoes: clear })
      noticesNotify(t('chat.perms.saved', { nome: conversation.nome }), {
        desfazer: () => api.mudaConversa(ws, conversation.id, { permissoes: before }).then(() => {}),
      })
      onClose()
    } catch (e) {
      notifyError(e)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={t('chat.perms.title', { nome: conversation.nome })}
      text={t('chat.perms.intro')}
      width="largo"
      onClose={onClose}
      footer={
        can ? (
          <>
            <span className="espaco" />
            <button type="button" className="botao botao-fantasma" onClick={onClose}>
              {t('chat.perms.cancel')}
            </button>
            <button type="button" className="botao botao-principal" disabled={saving} onClick={save}>
              {saving ? t('chat.perms.saving') : t('chat.perms.save')}
            </button>
          </>
        ) : undefined
      }
    >
      {!can && (
        <p className="aviso-faixa">
          <Icon name="cadeado" size={14} /> {t('chat.perms.readOnly')}
        </p>
      )}
      <div className="permissoes-canal">
        <div className="pc-cabeca">
          <span>{t('chat.perms.header')}</span>
          {CHANNEL_ACTIONS.map((a) => (
            <span key={a.id} className="pc-acao" data-dica={a.descricao}>
              {a.titulo}
            </span>
          ))}
        </div>
        {withException.length === 0 && (
          <p className="discreto pequeno pc-vazio">{t('chat.perms.noExceptions')}</p>
        )}
        {withException.map((a) => {
          const e = list.find((x) => x.alvo === a.alvo)
          return (
            <div key={a.alvo} className="pc-linha">
              <span className="pc-alvo">
                {a.marca}
                <span className="pc-alvo-textos">
                  <strong>{a.nome}</strong>
                  <span className="discreto pequeno">{a.sub}</span>
                </span>
                {can && !a.acima && (
                  <button
                    type="button"
                    className="botao-icone"
                    aria-label={t('chat.perms.removeException', { nome: a.nome })}
                    data-dica={t('chat.perms.removeExceptionHint')}
                    onClick={() => setList((l) => l.filter((x) => x.alvo !== a.alvo))}
                  >
                    <Icon name="x" size={13} />
                  </button>
                )}
              </span>
              {CHANNEL_ACTIONS.map((ac) => {
                const v = e?.[ac.id] ?? 'padrao'
                return (
                  <span key={ac.id} className="pc-celula" data-acao={ac.titulo}>
                    <fieldset
                      className={`tri tri-${v}`}
                      aria-label={t('chat.perms.actionFor', { acao: ac.titulo, nome: a.nome })}
                      disabled={!can || a.acima}
                    >
                      {(
                        [
                          ['negar', t('chat.perms.deny')],
                          ['padrao', t('chat.perms.default')],
                          ['permitir', t('chat.perms.allow')],
                        ] as const
                      ).map(([k, label]) => (
                        <button
                          key={k}
                          type="button"
                          aria-pressed={v === k}
                          className={v === k ? 'sel' : ''}
                          onClick={() => change(a.alvo, ac.id, k)}
                        >
                          {label}
                        </button>
                      ))}
                    </fieldset>
                    {v === 'padrao' && <span className="discreto mini">{defaultOf(a.alvo, ac.id)}</span>}
                  </span>
                )
              })}
            </div>
          )
        })}
        {can && withoutException.length > 0 && (
          <div className="pc-adiciona">
            <Choice
              label={t('chat.perms.addRolePerson')}
              value=""
              empty={t('chat.perms.addRolePerson')}
              size="p"
              onChange={(target) => setList((l) => [...l, { alvo: target }])}
              options={withoutException.map((a) => ({
                valor: a.alvo,
                rotulo: a.nome,
                sub: a.sub,
                marca: a.marca,
                grupo: a.alvo.startsWith('pessoa:')
                  ? t('chat.perms.groupPeople')
                  : t('chat.perms.groupRoles'),
              }))}
            />
            <span className="discreto pequeno">{t('chat.perms.ownersNote')}</span>
          </div>
        )}
      </div>
    </Modal>
  )
}
