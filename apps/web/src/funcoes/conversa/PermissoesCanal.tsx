import {
  CHANNEL_ACTIONS,
  type ChannelAction,
  type ChannelException,
  type Conversation,
  canInChannel,
  type ExceptionValue,
} from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { t, useT } from '../../comum/i18n'
import { myContext } from '../../comum/team'
import { Choice } from '../../primitivas/Choice'
import { Icon } from '../../primitivas/Icon'
import { Modal } from '../../primitivas/Modal'
import { noticesNotify, notifyError } from '../../primitivas/Notices'
import { AvatarPerson, DepartmentMark, ROLE_NAME } from '../../primitivas/People'

export function usePodeNoCanal(conversa: Conversation | null | undefined, acao: ChannelAction) {
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  if (!painel || !conversa || conversa.tipo !== 'channel') return true
  return canInChannel(acao, eu, myContext(painel, eu), conversa.permissoes ?? []).pode
}

export function resumoPermissoes(c: Conversation) {
  const n = (c.permissoes ?? []).filter((e) => e.enviar || e.chamar || e.gerenciar).length
  return n
    ? t(n === 1 ? 'chat.perms.exceptions.one' : 'chat.perms.exceptions.other', { n })
    : t('chat.perms.followsRoles')
}

export function PermissoesCanal({ conversa, fecha }: { conversa: Conversation; fecha: () => void }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const [lista, setLista] = useState<ChannelException[]>(conversa.permissoes ?? [])
  const [salvando, setSalvando] = useState(false)
  if (!painel) return null
  const pode = canInChannel('gerenciar', eu, myContext(painel, eu), conversa.permissoes ?? []).pode
  const souDono = painel.cargo === 'owner'

  const alvos: { alvo: string; nome: string; sub: string; marca: React.ReactNode; acima: boolean }[] = [
    {
      alvo: 'todos',
      nome: t('chat.perms.everyone'),
      sub: t('chat.perms.everyoneHint'),
      marca: <Icon nome="pessoas" tamanho={16} />,
      acima: false,
    },
    {
      alvo: 'cargo:admin',
      nome: t('chat.perms.admins'),
      sub: t('chat.perms.role'),
      marca: <DepartmentMark setor={{ cor: 'bleu' }} />,
      acima: !souDono,
    },
    {
      alvo: 'cargo:membro',
      nome: t('chat.perms.members'),
      sub: t('chat.perms.role'),
      marca: <DepartmentMark setor={{ cor: 'vert' }} />,
      acima: false,
    },
    ...painel.cargosTime.map((c) => ({
      alvo: `cargo:${c.id}`,
      nome: c.nome,
      sub: t('chat.perms.teamRole'),
      marca: <DepartmentMark setor={c} />,
      acima: false,
    })),
    ...painel.membros
      .filter((m) => m.cargo !== 'owner')
      .map((m) => ({
        alvo: `pessoa:${m.id}`,
        nome: m.id === eu ? t('chat.perms.you', { nome: m.nome }) : m.nome,
        sub: ROLE_NAME[m.cargo],
        marca: <AvatarPerson nome={m.nome} tamanho={18} />,
        acima: m.cargo === 'admin' && !souDono && painel.cargo !== 'admin',
      })),
  ]
  const comExcecao = alvos.filter((a) => lista.some((e) => e.alvo === a.alvo))
  const semExcecao = alvos.filter((a) => !lista.some((e) => e.alvo === a.alvo) && !a.acima)

  const padraoDe = (alvo: string, acao: ChannelAction) => {
    const info = CHANNEL_ACTIONS.find((a) => a.id === acao)
    if (!info) return ''
    if (alvo.startsWith('pessoa:')) {
      const m = painel.membros.find((x) => `pessoa:${x.id}` === alvo)
      if (!m) return ''
      const r = canInChannel(
        acao,
        m.id,
        {
          cargo: m.cargo,
          cargos: m.cargos,
          todos: painel.workspace.ajustes.permissoesTodos,
          cargosTime: painel.cargosTime,
        },
        lista.filter((e) => e.alvo !== alvo),
      )
      const why =
        r.por === 'padrao'
          ? t('chat.perms.byRoles')
          : r.por === 'cargo'
            ? t('chat.perms.byRoleException')
            : t('chat.perms.byEveryoneException')
      return t(r.pode ? 'chat.perms.defaultCan' : 'chat.perms.defaultCannot', { why })
    }
    if (alvo === 'todos') return t('chat.perms.defaultFollows')
    const id = alvo.slice(6)
    const perms =
      id === 'admin'
        ? null
        : id === 'member'
          ? painel.workspace.ajustes.permissoesTodos
          : [
              ...painel.workspace.ajustes.permissoesTodos,
              ...(painel.cargosTime.find((c) => c.id === id)?.permissoes ?? []),
            ]
    const tem = !perms || perms.includes(info.padrao)
    return t(tem ? 'chat.perms.defaultAllowed' : 'chat.perms.defaultDenied')
  }

  const muda = (alvo: string, acao: ChannelAction, v: ExceptionValue | 'padrao') =>
    setLista((l) =>
      l
        .map((e) => {
          if (e.alvo !== alvo) return e
          const n = { ...e }
          if (v === 'padrao') delete n[acao]
          else n[acao] = v
          return n
        })
        .filter((e) => e.enviar || e.chamar || e.gerenciar || e.alvo === alvo),
    )

  const salva = async () => {
    setSalvando(true)
    const antes = conversa.permissoes ?? []
    const limpa = lista.filter((e) => e.enviar || e.chamar || e.gerenciar)
    try {
      await api.mudaConversa(ws, conversa.id, { permissoes: limpa })
      noticesNotify(t('chat.perms.saved', { nome: conversa.nome }), {
        desfazer: () => api.mudaConversa(ws, conversa.id, { permissoes: antes }).then(() => {}),
      })
      fecha()
    } catch (e) {
      notifyError(e)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Modal
      titulo={t('chat.perms.title', { nome: conversa.nome })}
      texto={t('chat.perms.intro')}
      largura="largo"
      fecha={fecha}
      rodape={
        pode ? (
          <>
            <span className="espaco" />
            <button type="button" className="botao botao-fantasma" onClick={fecha}>
              {t('chat.perms.cancel')}
            </button>
            <button type="button" className="botao botao-principal" disabled={salvando} onClick={salva}>
              {salvando ? t('chat.perms.saving') : t('chat.perms.save')}
            </button>
          </>
        ) : undefined
      }
    >
      {!pode && (
        <p className="aviso-faixa">
          <Icon nome="cadeado" tamanho={14} /> {t('chat.perms.readOnly')}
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
        {comExcecao.length === 0 && (
          <p className="discreto pequeno pc-vazio">{t('chat.perms.noExceptions')}</p>
        )}
        {comExcecao.map((a) => {
          const e = lista.find((x) => x.alvo === a.alvo)
          return (
            <div key={a.alvo} className="pc-linha">
              <span className="pc-alvo">
                {a.marca}
                <span className="pc-alvo-textos">
                  <strong>{a.nome}</strong>
                  <span className="discreto pequeno">{a.sub}</span>
                </span>
                {pode && !a.acima && (
                  <button
                    type="button"
                    className="botao-icone"
                    aria-label={t('chat.perms.removeException', { nome: a.nome })}
                    data-dica={t('chat.perms.removeExceptionHint')}
                    onClick={() => setLista((l) => l.filter((x) => x.alvo !== a.alvo))}
                  >
                    <Icon nome="x" tamanho={13} />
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
                      disabled={!pode || a.acima}
                    >
                      {(
                        [
                          ['negar', t('chat.perms.deny')],
                          ['padrao', t('chat.perms.default')],
                          ['permitir', t('chat.perms.allow')],
                        ] as const
                      ).map(([k, rotulo]) => (
                        <button
                          key={k}
                          type="button"
                          aria-pressed={v === k}
                          className={v === k ? 'sel' : ''}
                          onClick={() => muda(a.alvo, ac.id, k)}
                        >
                          {rotulo}
                        </button>
                      ))}
                    </fieldset>
                    {v === 'padrao' && <span className="discreto mini">{padraoDe(a.alvo, ac.id)}</span>}
                  </span>
                )
              })}
            </div>
          )
        })}
        {pode && semExcecao.length > 0 && (
          <div className="pc-adiciona">
            <Choice
              rotulo={t('chat.perms.addRolePerson')}
              valor=""
              vazio={t('chat.perms.addRolePerson')}
              tamanho="p"
              muda={(alvo) => setLista((l) => [...l, { alvo }])}
              opcoes={semExcecao.map((a) => ({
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
