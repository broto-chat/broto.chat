import { PERMISSION_GROUPS, type Permission, type TeamRole } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { reload, useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { Broto } from '../../primitives/Broto'
import { Button, Interruptor } from '../../primitives/base'
import { ChooseColor } from '../../primitives/ChooseColor'
import { Icon } from '../../primitives/Icon'
import { Confirm, Modal } from '../../primitives/Modal'
import { noticesNotify, notifyError } from '../../primitives/Notices'
import { AvatarPerson, DepartmentMark } from '../../primitives/People'
import { PeopleTabs } from './PeopleTabs'
import { SettingsTop } from './SettingsTop'

type Sel = 'todos' | 'owner' | 'admin' | string

export function RolesSection() {
  const { t, plural } = useT()
  const panel = useAppState((e) => e.painel)
  const [sel, setSel] = useState<Sel>('todos')
  const [fresh, setNew] = useState(false)
  if (!panel) return null
  const manage = panel.permissoes.includes('cargos.gerenciar')
  const members = panel.membros
  const n = (f: (m: (typeof members)[number]) => boolean) => members.filter(f).length
  const items: { id: Sel; nome: string; sub: string; cor: string }[] = [
    {
      id: 'todos',
      nome: t('settings.roles.all.name'),
      sub: plural('settings.roles.all.sub', panel.membros.length),
      cor: 'vert',
    },
    {
      id: 'owner',
      nome: t('settings.roles.owner.name'),
      sub: t('settings.roles.owner.sub', { n: n((m) => m.cargo === 'owner') }),
      cor: 'ouro',
    },
    {
      id: 'admin',
      nome: t('settings.roles.admin.name'),
      sub: t('settings.roles.admin.sub', { n: n((m) => m.cargo === 'admin') }),
      cor: 'bleu',
    },
    ...panel.cargosTime.map((c) => ({
      id: c.id,
      nome: c.nome,
      sub: plural('settings.roles.custom.sub', c.permissoes.length, {
        membros: n((m) => m.cargos.includes(c.id)),
      }),
      cor: c.cor,
    })),
  ]
  const current = items.find((i) => i.id === sel) ?? items[0]
  return (
    <>
      <SettingsTop title={t('settings.nav.people')} text={t('settings.people.intro')}>
        {manage && (
          <Button tipo="principal" onClick={() => setNew(true)}>
            {t('settings.roles.new')}
          </Button>
        )}
      </SettingsTop>
      <PeopleTabs current="roles" />
      <p className="nota-cargos discreto pequeno">
        <Icon name="bot" size={13} /> {t('settings.roles.peopleNote')}
      </p>
      <div className="cargos">
        <nav className="cargos-lista" aria-label={t('settings.roles.title')}>
          {items.map((i) => (
            <button
              key={i.id}
              type="button"
              className={`cargos-item ${current?.id === i.id ? 'sel' : ''}`}
              aria-current={current?.id === i.id ? 'true' : undefined}
              onClick={() => setSel(i.id)}
            >
              <DepartmentMark department={{ cor: i.cor }} />
              <span>
                <strong>{i.nome}</strong>
                <span className="discreto pequeno">{i.sub}</span>
              </span>
            </button>
          ))}
        </nav>
        {current && <RoleDetail key={current.id} id={current.id} onBack={() => setSel('todos')} />}
      </div>
      {fresh && (
        <NewRole
          onClose={() => setNew(false)}
          onCreated={(c) => {
            setNew(false)
            setSel(c.id)
          }}
        />
      )}
    </>
  )
}

function RoleDetail({ id, onBack }: { id: Sel; onBack: () => void }) {
  const { t, plural } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const [tab, setTab] = useState<'permissoes' | 'pessoas' | 'agentes'>('permissoes')
  const [edit, setEdit] = useState(false)
  const [remove, setDelete] = useState(false)
  if (!panel) return null
  const manage = panel.permissoes.includes('cargos.gerenciar')
  const my = new Set(panel.permissoes)
  const own = panel.cargosTime.find((c) => c.id === id)
  const base = panel.workspace.ajustes.permissoesTodos
  const fixed = id === 'owner' || id === 'admin'
  const has = (p: Permission) =>
    fixed ? true : id === 'todos' ? base.includes(p) : (own?.permissoes.includes(p) ?? false)
  const nome =
    own?.nome ??
    (id === 'todos'
      ? t('settings.roles.all.name')
      : id === 'owner'
        ? t('settings.roles.owner.name')
        : t('settings.roles.admin.name'))

  const toggle = async (p: Permission, enable: boolean) => {
    try {
      if (id === 'todos') {
        const before = base
        const fresh = enable ? [...base, p] : base.filter((x) => x !== p)
        await api.ajusta(ws, { ajustes: { permissoesTodos: fresh } })
        await reload()
        noticesNotify(enable ? t('settings.roles.gainedAll') : t('settings.roles.lostAll'), {
          desfazer: async () => {
            await api.ajusta(ws, { ajustes: { permissoesTodos: before } })
            await reload()
          },
        })
      } else if (own) {
        const before = own.permissoes
        await api.mudaCargoTime(ws, own.id, {
          permissoes: enable ? [...before, p] : before.filter((x) => x !== p),
        })
        noticesNotify(t(enable ? 'settings.roles.gained' : 'settings.roles.lost', { nome: own.nome }), {
          desfazer: () => api.mudaCargoTime(ws, own.id, { permissoes: before }).then(() => {}),
        })
      }
    } catch (e) {
      notifyError(e)
    }
  }

  const people = panel.membros.filter((m) =>
    id === 'todos' ? true : id === 'owner' || id === 'admin' ? m.cargo === id : m.cargos.includes(id),
  )

  return (
    <section className="cargo-detalhe">
      <header className="cargo-detalhe-topo">
        <DepartmentMark
          department={{ cor: own?.cor ?? (id === 'owner' ? 'ouro' : id === 'admin' ? 'bleu' : 'vert') }}
          size={14}
        />
        <div>
          <h2>{nome}</h2>
          <p className="discreto pequeno">
            {id === 'todos'
              ? t('settings.roles.desc.all')
              : id === 'owner'
                ? t('settings.roles.desc.owner')
                : id === 'admin'
                  ? t('settings.roles.desc.admin')
                  : own?.descricao || t('settings.roles.desc.custom')}
          </p>
        </div>
        {own && manage && (
          <>
            <button type="button" className="botao botao-fantasma botao-p" onClick={() => setEdit(true)}>
              <Icon name="lapis" size={14} /> {t('settings.roles.edit')}
            </button>
            <button
              type="button"
              className="botao botao-fantasma botao-p perigo"
              onClick={() => setDelete(true)}
            >
              <Icon name="lixo" size={14} /> {t('settings.roles.delete')}
            </button>
          </>
        )}
      </header>
      <nav className="abas-pagina" aria-label={t('settings.roles.sectionsOf', { nome })}>
        {(
          [
            ['permissoes', t('settings.roles.tab.permissions')],
            ['pessoas', t('settings.roles.tab.people', { n: people.length })],
            ['agentes', t('settings.roles.tab.agents')],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            className={tab === k ? 'sel' : ''}
            aria-current={tab === k ? 'true' : undefined}
            onClick={() => setTab(k)}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === 'permissoes' &&
        PERMISSION_GROUPS.map((g) => (
          <div key={g.titulo} className="grupo-permissoes">
            <p className="grupo-permissoes-titulo">{g.titulo}</p>
            {g.itens.map((p) => {
              const ofBase = id !== 'todos' && !fixed && base.includes(p.id)
              const enabled = has(p.id) || ofBase
              const cannot = !my.has(p.id)
              const locked = fixed || !manage || ofBase || (cannot && !enabled)
              return (
                <div key={p.id} className={`linha-permissao ${locked ? 'travada' : ''}`}>
                  <span className="linha-permissao-textos">
                    <strong>{p.titulo}</strong>
                    <span className="discreto pequeno">{p.descricao}</span>
                  </span>
                  {ofBase && <span className="etiqueta papel-neutro">{t('settings.roles.fromAll')}</span>}
                  {cannot && !fixed && !ofBase && (
                    <span className="etiqueta papel-atencao" data-dica={t('settings.roles.noGiving')}>
                      {t('settings.roles.onlyWhoHas')}
                    </span>
                  )}
                  <Interruptor
                    label={p.titulo}
                    enabled={enabled}
                    onChange={(v) => !locked && toggle(p.id, v)}
                  />
                </div>
              )
            })}
          </div>
        ))}

      {tab === 'pessoas' && <RolePeople id={id} />}
      {tab === 'agentes' && <RoleAgents id={id} />}

      {edit && own && <EditRole memberRole={own} onClose={() => setEdit(false)} />}
      {remove && own && (
        <Confirm
          title={t('settings.roles.deleteTitle', { nome: own.nome })}
          text={plural('settings.roles.deleteText', people.length)}
          action={t('settings.roles.deleteAction')}
          onClose={() => setDelete(false)}
          onConfirm={async () => {
            try {
              await api.apagaCargoTime(ws, own.id)
              noticesNotify(t('settings.roles.deleted', { nome: own.nome }))
              onBack()
            } catch (e) {
              notifyError(e)
            }
          }}
        />
      )}
    </section>
  )
}

function RolePeople({ id }: { id: Sel }) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  if (!panel) return null
  const own = panel.cargosTime.find((c) => c.id === id)
  const manage = panel.permissoes.includes('pessoas.gerenciar')
  if (!own) {
    const list = panel.membros.filter((m) => (id === 'todos' ? true : m.cargo === id))
    return (
      <div className="lista-marcavel">
        {list.map((m) => (
          <div key={m.id} className="linha-marcavel">
            <AvatarPerson name={m.nome} size={24} you={m.id === eu} />
            <span className="linha-marcavel-textos">
              <strong>{m.id === eu ? t('settings.roles.you', { nome: m.nome }) : m.nome}</strong>
              <span className="discreto pequeno">{m.email}</span>
            </span>
          </div>
        ))}
        {id !== 'todos' && <p className="discreto pequeno">{t('settings.roles.ownerChanges')}</p>}
      </div>
    )
  }
  const toggle = async (person: string, enable: boolean) => {
    const m = panel.membros.find((x) => x.id === person)
    if (!m) return
    const before = m.cargos
    try {
      await api.mudaCargosDe(ws, m.id, enable ? [...m.cargos, own.id] : m.cargos.filter((x) => x !== own.id))
      noticesNotify(
        t(enable ? 'settings.roles.nowIs' : 'settings.roles.noLonger', { nome: m.nome, cargo: own.nome }),
        {
          desfazer: () => api.mudaCargosDe(ws, m.id, before).then(() => {}),
        },
      )
    } catch (e) {
      notifyError(e)
    }
  }
  return (
    <div className="lista-marcavel">
      {panel.membros.map((m) => (
        <label key={m.id} className={`linha-marcavel ${!manage ? 'desativada' : ''}`}>
          <input
            type="checkbox"
            className="caixinha"
            disabled={!manage}
            checked={m.cargos.includes(own.id)}
            onChange={(e) => toggle(m.id, e.target.checked)}
          />
          <AvatarPerson name={m.nome} size={24} you={m.id === eu} />
          <span className="linha-marcavel-textos">
            <strong>{m.id === eu ? t('settings.roles.you', { nome: m.nome }) : m.nome}</strong>
            <span className="discreto pequeno">
              {m.cargo === 'member'
                ? m.email
                : t('settings.roles.canDoAll', {
                    cargo:
                      m.cargo === 'owner' ? t('settings.roles.owner.name') : t('settings.roles.admin.name'),
                  })}
            </span>
          </span>
        </label>
      ))}
    </div>
  )
}

function RoleAgents({ id }: { id: Sel }) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  if (!panel) return null
  const key = id === 'todos' ? 'member' : id
  const fixed = id === 'owner' || id === 'admin'
  const toggle = async (agentId: string, enable: boolean) => {
    const a = panel.agentes.find((x) => x.id === agentId)
    if (!a) return
    const before = a.quemFala
    const roles = enable ? [...a.quemFala.cargos, key] : a.quemFala.cargos.filter((x) => x !== key)
    try {
      await api.mudaAgente(ws, a.id, { quemFala: { ...a.quemFala, todos: false, cargos: roles } })
      noticesNotify(t('settings.roles.speakChanged', { nome: a.nome }), {
        desfazer: () => api.mudaAgente(ws, a.id, { quemFala: before }).then(() => {}),
      })
    } catch (e) {
      notifyError(e)
    }
  }
  return (
    <div className="lista-marcavel">
      <p className="discreto pequeno">
        {fixed ? t('settings.roles.agents.fixed') : t('settings.roles.agents.hint')}
      </p>
      {panel.agentes.map((a) => {
        const aberto = a.quemFala.todos
        const can = fixed || aberto || a.quemFala.cargos.includes(key)
        return (
          <div key={a.id} className="linha-marcavel">
            <Broto color={a.cor} agentId={a.id} expression={a.expressao} size={24} />
            <span className="linha-marcavel-textos">
              <strong>{a.nome}</strong>
              <span className="discreto pequeno">
                {aberto ? t('settings.roles.agents.open') : a.funcao || t('settings.roles.agents.closed')}
              </span>
            </span>
            <Interruptor
              label={t('settings.roles.agents.toggle', { nome: a.nome, cargo: id })}
              enabled={can}
              onChange={(v) => !fixed && !aberto && toggle(a.id, v)}
            />
          </div>
        )
      })}
    </div>
  )
}

function NewRole({ onClose, onCreated }: { onClose: () => void; onCreated: (c: TeamRole) => void }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [nome, setName] = useState('')
  const [description, setDescription] = useState('')
  const [color, setColor] = useState('bleu')
  const [error, setError] = useState('')
  const create = async () => {
    try {
      const c = await api.criaCargoTime(ws, { nome: nome.trim(), descricao: description, cor: color })
      noticesNotify(t('settings.roles.created', { nome: c.nome }))
      onCreated(c)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <Modal
      title={t('settings.roles.new')}
      text={t('settings.roles.new.hint')}
      onClose={onClose}
      footer={
        <>
          {error && <span className="erro-texto pequeno">{error}</span>}
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={onClose}>
            {t('settings.roles.cancel')}
          </button>
          <button type="button" className="botao botao-principal" disabled={!nome.trim()} onClick={create}>
            {t('settings.roles.create')}
          </button>
        </>
      }
    >
      <form
        className="form-setor"
        onSubmit={(e) => {
          e.preventDefault()
          if (nome.trim()) create()
        }}
      >
        <label className="campo">
          <span className="campo-rotulo">{t('settings.roles.field.name')}</span>
          <input
            value={nome}
            maxLength={40}
            placeholder={t('settings.roles.field.namePlaceholder')}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <label className="campo">
          <span className="campo-rotulo">{t('settings.roles.field.purpose')}</span>
          <input
            value={description}
            maxLength={200}
            placeholder={t('settings.roles.field.optional')}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <div className="campo">
          <span className="campo-rotulo">{t('settings.roles.field.color')}</span>
          <ChooseColor color={color} onChange={setColor} />
        </div>
      </form>
    </Modal>
  )
}

function EditRole({ memberRole, onClose }: { memberRole: TeamRole; onClose: () => void }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [nome, setName] = useState(memberRole.nome)
  const [description, setDescription] = useState(memberRole.descricao)
  const [color, setColor] = useState(memberRole.cor)
  const [error, setError] = useState('')
  const save = async () => {
    try {
      await api.mudaCargoTime(ws, memberRole.id, { nome: nome.trim(), descricao: description, cor: color })
      onClose()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <Modal
      title={t('settings.roles.editTitle', { nome: memberRole.nome })}
      onClose={onClose}
      footer={
        <>
          {error && <span className="erro-texto pequeno">{error}</span>}
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={onClose}>
            {t('settings.roles.cancel')}
          </button>
          <button type="button" className="botao botao-principal" disabled={!nome.trim()} onClick={save}>
            {t('settings.roles.save')}
          </button>
        </>
      }
    >
      <form
        className="form-setor"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <label className="campo">
          <span className="campo-rotulo">{t('settings.roles.field.name')}</span>
          <input value={nome} maxLength={40} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label className="campo">
          <span className="campo-rotulo">{t('settings.roles.field.purpose')}</span>
          <input value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <div className="campo">
          <span className="campo-rotulo">{t('settings.roles.field.color')}</span>
          <ChooseColor color={color} onChange={setColor} />
        </div>
      </form>
    </Modal>
  )
}
