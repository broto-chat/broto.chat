import { type Invite, type Role, SCOPES, type Scope } from '@broto/types'
import { useState } from 'react'
import { api, type Member } from '../../client/api'
import { go } from '../../client/route'
import { closeWorkspace, reload, useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { useFetched } from '../../hooks/fetched'
import { Button, Label, Segmented, when } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { Line } from '../../primitives/Line'
import { Loaded } from '../../primitives/Loaded'
import { Confirm, Modal } from '../../primitives/Modal'
import { noticesNotify } from '../../primitives/Notices'
import { Skeleton } from '../../primitives/States'
import { PersonAvatar } from './Account'
import { PeopleTabs } from './PeopleTabs'
import { SettingsTop } from './SettingsTop'

export const ROLES: Record<Role, Key> = {
  owner: 'settings.roles.owner.name',
  admin: 'settings.roles.admin.name',
  member: 'settings.people.role.member',
}

export function PeopleSection({ tab = 'people' }: { tab?: 'people' | 'invites' }) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const eu = useAppState((e) => e.conta?.pessoa)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'member' | 'admin'>('member')
  const [link, setLink] = useState<{ link: string; enviado: boolean; email: string } | null>(null)
  const [error, setError] = useState('')
  const [take, setTake] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [search, setSearch] = useState('')
  const [view, setView] = useState<Member | null>(null)
  const people = useFetched(() => api.pessoas(ws), [ws])
  const data = people.data
  const load = () =>
    api
      .pessoas(ws)
      .then((next) => people.change(() => next))
      .catch(() => {})
  if (!panel || !eu) return <Skeleton />
  const myRole = panel.cargo
  const can = myRole !== 'member'
  const top = (
    <>
      <SettingsTop title={t('settings.nav.people')} text={t('settings.people.intro')}>
        {can && tab === 'people' && (
          <Button tipo="principal" onClick={() => go(`/w/${ws}/settings/people/invites`)}>
            {t('settings.people.invite.button')}
          </Button>
        )}
      </SettingsTop>
      <PeopleTabs current={tab} invites={data?.convites.length ?? 0} />
    </>
  )
  if (!data)
    return (
      <>
        {top}
        <Loaded work={people}>{() => null}</Loaded>
      </>
    )
  const invite = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const emails = [...new Set(email.split(/[\s,;]+/).filter(Boolean))]
    if (emails.length === 1) {
      try {
        const r = await api.convida(ws, emails[0] as string, role)
        setLink({ link: r.link, enviado: r.enviado, email: r.convite.email })
        setEmail('')
        load()
      } catch (x) {
        setError((x as Error).message)
      }
      return
    }
    setLink(null)
    const failures: string[] = []
    for (const e of emails)
      await api.convida(ws, e, role).catch((x) => failures.push(`${e}: ${(x as Error).message}`))
    const were = emails.length - failures.length
    if (were) noticesNotify(plural('settings.people.invitesSent', were))
    setError(failures.join(' · '))
    setEmail(failures.map((f) => f.split(':')[0]).join(', '))
    load()
  }
  return (
    <>
      {top}
      {can && tab === 'invites' && (
        <section className="grupo-ajustes">
          <h3>{t('settings.people.invite.title')}</h3>
          <form className="linha convite-form" onSubmit={invite}>
            <label className="campo-convite campo-convite-email">
              <span>{t('settings.people.invite.email')}</span>
              <input
                type="email"
                multiple
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('settings.people.invite.placeholder')}
                aria-label={t('settings.people.invite.emailsLabel')}
                required
              />
            </label>
            <div className="campo-convite">
              <span aria-hidden="true">{t('settings.people.invite.role')}</span>
              <Choice<'member' | 'admin'>
                label={t('settings.people.invite.role')}
                value={role}
                options={[
                  {
                    valor: 'member',
                    rotulo: t(ROLES.member),
                    sub: t('settings.people.invite.memberHint'),
                  },
                  {
                    valor: 'admin',
                    rotulo: t(ROLES.admin),
                    sub: t('settings.people.invite.adminHint'),
                  },
                ]}
                onChange={setRole}
              />
            </div>
            <Button tipo="principal" pequeno type="submit" disabled={!email.trim()}>
              {t('settings.people.invite.button')}
            </Button>
          </form>
          {error && <p className="erro-texto pequeno">{error}</p>}
          {link && (
            <output className="token-novo">
              <p>
                {link.enviado
                  ? t('settings.people.invite.sent', { email: link.email })
                  : t('settings.people.invite.noEmail', { email: link.email })}
              </p>
              <code>{link.link}</code>
              <Button
                pequeno
                tipo="secundario"
                icone={copied ? 'ok' : 'copiar'}
                onClick={() =>
                  navigator.clipboard?.writeText(link.link).then(() => {
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1400)
                  })
                }
              >
                {copied ? t('settings.people.copied') : t('settings.people.copy')}
              </Button>
            </output>
          )}
          <p className="discreto pequeno">{t('settings.people.invite.roles')}</p>
        </section>
      )}
      {tab === 'people' && error && <p className="erro-texto pequeno">{error}</p>}
      {tab === 'people' && (
        <section className="grupo-ajustes">
          <div className="linha">
            <h3>{t('settings.people.team', { n: data.membros.length })}</h3>
            <span className="espaco" />
            {data.membros.length > 6 && (
              <input
                type="search"
                className="busca-pessoas"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('settings.people.search.placeholder')}
                aria-label={t('settings.people.search.label')}
              />
            )}
          </div>
          <div className="lista-ajustes">
            {data.membros
              .filter(
                (m) =>
                  !search.trim() ||
                  `${m.nome} ${m.email}`.toLowerCase().includes(search.trim().toLowerCase()),
              )
              .map((m) => {
                const souEu = m.id === eu.id
                return (
                  <div key={m.id} className="linha-ajuste linha-pessoa">
                    <PersonAvatar name={m.nome} photo={souEu ? eu.foto : null} />
                    <div className="item-textos">
                      <span className="item-nome">
                        {m.nome} {souEu && <span className="discreto">{t('settings.people.you')}</span>}
                      </span>
                      <span className="item-sub">{m.email}</span>
                    </div>
                    <button
                      type="button"
                      className="visao-pessoa"
                      disabled={!panel.permissoes.includes('pessoas.gerenciar')}
                      title={t('settings.people.seesTitle')}
                      onClick={() => setView(m)}
                    >
                      <Icon name="olho" size={13} />
                      {viewText(t, m, panel.workspace.ajustes.visibilidade, panel.setores)}
                    </button>
                    {myRole === 'owner' && !souEu ? (
                      <Choice<Role>
                        label={t('settings.people.roleOf', { nome: m.nome })}
                        size="p"
                        value={m.cargo}
                        options={(Object.entries(ROLES) as [Role, Key][]).map(([k, v]) => ({
                          valor: k,
                          rotulo: t(v),
                        }))}
                        onChange={async (v) => {
                          setError('')
                          try {
                            await api.mudaCargo(ws, m.id, v)
                            load()
                          } catch (x) {
                            setError((x as Error).message)
                          }
                        }}
                      />
                    ) : (
                      <Label kind={m.cargo === 'owner' ? 'ia' : 'neutro'}>{t(ROLES[m.cargo])}</Label>
                    )}
                    {(souEu || (can && m.cargo !== 'owner') || myRole === 'owner') && (
                      <button
                        type="button"
                        className="botao-icone"
                        aria-label={
                          souEu ? t('settings.people.leave') : t('settings.people.remove', { nome: m.nome })
                        }
                        title={souEu ? t('settings.people.leave') : t('settings.people.removeShort')}
                        onClick={() => setTake(m.id)}
                      >
                        <Icon name={souEu ? 'sair' : 'x'} size={15} />
                      </button>
                    )}
                  </div>
                )
              })}
          </div>
        </section>
      )}
      {tab === 'people' && (
        <section className="grupo-ajustes">
          <div className="lista-ajustes">
            <Line title={t('settings.people.sees.title')} text={t('settings.people.sees.hint')}>
              <Segmented
                label={t('settings.people.sees.label')}
                value={panel.workspace.ajustes.visibilidade}
                disabled={!panel.permissoes.includes('workspace.ajustes')}
                onChange={async (v) => {
                  setError('')
                  try {
                    await api.ajusta(ws, { ajustes: { visibilidade: v } })
                    await reload()
                  } catch (x) {
                    setError((x as Error).message)
                  }
                }}
                options={SCOPES.map((e) => ({ valor: e.id, texto: e.nome }))}
              />
            </Line>
          </div>
        </section>
      )}
      {view && (
        <PersonView
          member={view}
          onClose={() => {
            setView(null)
            load()
          }}
        />
      )}
      {can && tab === 'invites' && data.convites.length > 0 && (
        <section className="grupo-ajustes">
          <h3>{t('settings.people.open.title')}</h3>
          <div className="lista-ajustes">
            {data.convites.map((c) => (
              <div key={c.id} className="linha-ajuste">
                <Icon name="envelope" size={18} />
                <div className="item-textos">
                  <span className="item-nome">{c.email}</span>
                  <span className="item-sub">
                    {t('settings.people.open.invited', {
                      cargo: t(ROLES[c.cargo]),
                      quando: when(c.criadoEm),
                    })}
                  </span>
                </div>
                <Button
                  pequeno
                  tipo="fantasma"
                  onClick={() =>
                    navigator.clipboard?.writeText(`${location.origin}/invite/${c.token}`).then(
                      () => noticesNotify(t('settings.people.open.copied')),
                      () => noticesNotify(t('settings.people.open.copyFailed'), { erro: true }),
                    )
                  }
                >
                  {t('settings.people.open.copy')}
                </Button>
                <Button
                  pequeno
                  tipo="fantasma"
                  onClick={async () => {
                    try {
                      await api.cancelaConvite(ws, c.id)
                      noticesNotify(t('settings.people.open.canceled', { email: c.email }))
                      load()
                    } catch (x) {
                      noticesNotify((x as Error).message, { erro: true })
                    }
                  }}
                >
                  {t('settings.people.open.cancel')}
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}
      {take &&
        (() => {
          const m = data.membros.find((x) => x.id === take)
          if (!m) return null
          const souEu = m.id === eu.id
          return (
            <Confirm
              title={
                souEu
                  ? t('settings.people.leaveTitle', { workspace: panel.workspace.nome })
                  : t('settings.people.removeTitle', { nome: m.nome })
              }
              text={
                souEu ? t('settings.people.leaveText') : t('settings.people.removeText', { nome: m.nome })
              }
              action={souEu ? t('settings.people.leave') : t('settings.people.removeShort')}
              onClose={() => setTake(null)}
              onConfirm={async () => {
                setError('')
                try {
                  await api.tiraDoTime(ws, m.id)
                  setTake(null)
                  if (souEu) {
                    closeWorkspace()
                    go('/', true)
                  } else {
                    noticesNotify(t('settings.people.left', { nome: m.nome }))
                    load()
                  }
                } catch (x) {
                  setTake(null)
                  setError((x as Error).message)
                }
              }}
            />
          )
        })()}
    </>
  )
}

const scopeName = (e: Scope) => SCOPES.find((x) => x.id === e)?.nome ?? e

function viewText(
  t: ReturnType<typeof useT>['t'],
  m: Member,
  defaultValue: Scope,
  departments: { id: string; nome: string }[],
) {
  if (m.cargo !== 'member') return t('settings.people.view.all')
  const e = m.escopo ?? defaultValue
  const names = m.setores.map((id) => departments.find((s) => s.id === id)?.nome).filter(Boolean)
  if (e === 'setores') return names.length ? names.join(', ') : t('settings.people.view.yourSectors')
  return m.escopo ? scopeName(e) : t('settings.people.view.default', { escopo: scopeName(e) })
}

function PersonView({ member: m, onClose }: { member: Member; onClose: () => void }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const [scope, setScope] = useState<Scope | 'padrao'>(m.escopo ?? 'padrao')
  const [departments, setDepartments] = useState<string[]>(m.setores)
  const [error, setError] = useState('')
  if (!panel) return null
  const save = async () => {
    setError('')
    try {
      await api.mudaVisao(ws, m.id, { escopo: scope === 'padrao' ? null : scope, setores: departments })
      onClose()
    } catch (x) {
      setError((x as Error).message)
    }
  }
  const defaultValue = panel.workspace.ajustes.visibilidade
  return (
    <Modal
      title={t('settings.people.view.title', { nome: m.nome.split(' ')[0] ?? m.nome })}
      text={m.cargo !== 'member' ? t('settings.people.view.adminHint') : undefined}
      onClose={onClose}
      width="medio"
      footer={
        <>
          <Button tipo="fantasma" onClick={onClose}>
            {t('settings.people.view.cancel')}
          </Button>
          <Button tipo="principal" onClick={save}>
            {t('settings.people.view.save')}
          </Button>
        </>
      }
    >
      <Choice<Scope | 'padrao'>
        label={t('settings.people.view.scope')}
        full
        value={scope}
        onChange={setScope}
        options={[
          {
            valor: 'padrao',
            rotulo: t('settings.people.view.workspaceDefault', {
              escopo: scopeName(defaultValue).toLowerCase(),
            }),
          },
          ...SCOPES.map((e) => ({ valor: e.id, rotulo: e.nome, sub: e.descricao })),
        ]}
      />
      <p className="secao-titulo">{t('settings.people.view.sectors')}</p>
      {panel.setores.length === 0 ? (
        <p className="discreto pequeno">{t('settings.people.view.noSectors')}</p>
      ) : (
        <div className="filtros">
          {panel.setores.map((s) => {
            const has = departments.includes(s.id)
            return (
              <button
                key={s.id}
                type="button"
                className={`pilula ${has ? 'sel' : ''}`}
                aria-pressed={has}
                onClick={() =>
                  setDepartments(has ? departments.filter((x) => x !== s.id) : [...departments, s.id])
                }
              >
                {has && <Icon name="ok" size={12} />} {s.nome}
              </button>
            )
          })}
        </div>
      )}
      {error && <p className="erro-texto">{error}</p>}
    </Modal>
  )
}
