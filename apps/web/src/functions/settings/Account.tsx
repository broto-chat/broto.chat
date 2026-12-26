import { LANGUAGES, type Preferences, type WorkspaceLanguage } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { change, changePreferences, closeWorkspace, useAppState } from '../../client/store'
import { BACKGROUNDS, type Backdrop, useBackgrounds } from '../../common/conversationBackground'
import { type Key, useT } from '../../common/i18n'
import { useLoad } from '../../hooks/load'
import { Button, Interruptor, initial, Label, Segmented } from '../../primitives/base'
import { Choice, HourChoice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { Line } from '../../primitives/Line'
import { shortcutLabel } from '../../primitives/Menu'
import {
  ChooseIcon,
  DEFAULT_PROFILE,
  ProfileIcon,
  profileCode,
  readProfile,
} from '../../primitives/ProfileIcon'
import { savedTheme, saveTheme, type Theme } from '../../primitives/theme'
import { BrowserNotices } from './BrowserNotices'
import { CompanyLogin } from './CompanyLogin'
import { ROLES } from './PeopleSection'
import { Password, Sessions, TwoFactors } from './SecuritySection'
import { SettingsTop } from './SettingsTop'

export function PersonAvatar({
  nome,
  foto,
  tamanho = 36,
}: {
  nome: string
  foto?: string | null
  tamanho?: number
}) {
  const profile = readProfile(foto)
  if (profile)
    return (
      <span className="avatar-pessoa" style={{ width: tamanho, height: tamanho }}>
        <ProfileIcon {...profile} tamanho={tamanho} />
      </span>
    )
  return foto ? (
    <img className="avatar-pessoa foto" src={foto} alt="" width={tamanho} height={tamanho} />
  ) : (
    <span className="avatar-pessoa" style={{ width: tamanho, height: tamanho }}>
      {initial(nome)}
    </span>
  )
}

export async function smallPhoto(f: File, side = 160, type: 'image/jpeg' | 'image/png' = 'image/jpeg') {
  const url = URL.createObjectURL(f)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const c = document.createElement('canvas')
    c.width = side
    c.height = side
    const ctx = c.getContext('2d')
    if (!ctx) throw new Error('sem canvas')
    const smaller = Math.min(image.width, image.height)
    ctx.drawImage(
      image,
      (image.width - smaller) / 2,
      (image.height - smaller) / 2,
      smaller,
      smaller,
      0,
      0,
      side,
      side,
    )
    return c.toDataURL(type, 0.85)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export const updatePerson = (p: Awaited<ReturnType<typeof api.mudaConta>>) =>
  change((e) => ({ conta: e.conta ? { ...e.conta, pessoa: p } : e.conta }))

export function AppearanceSection() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const person = useAppState((e) => e.conta?.pessoa)
  const [theme, setTheme] = useState<Theme>(savedTheme())
  const [backgrounds, saveBackgrounds] = useBackgrounds(ws)
  const [error, setError] = useState('')
  if (!person) return null
  const save = async (d: Parameters<typeof api.mudaConta>[0]) => {
    setError('')
    try {
      updatePerson(await api.mudaConta(d))
    } catch (x) {
      setError((x as Error).message)
    }
  }
  return (
    <>
      <SettingsTop titulo={t('settings.appearance.title')} texto={t('settings.appearance.intro')} />
      {error && <p className="erro-texto">{error}</p>}
      <section className="grupo-ajustes">
        <h3>{t('settings.appearance.section')}</h3>
        <div className="lista-ajustes">
          <Line titulo={t('settings.theme.title')} texto={t('settings.theme.hint')}>
            <Segmented<Theme>
              rotulo={t('settings.theme.title')}
              valor={theme}
              opcoes={[
                { valor: 'sistema', texto: t('settings.theme.system') },
                { valor: 'escuro', texto: t('settings.theme.dark') },
                { valor: 'claro', texto: t('settings.theme.light') },
              ]}
              muda={(v) => {
                setTheme(v)
                saveTheme(v)
              }}
            />
          </Line>
          <Line titulo={t('settings.background.title')} texto={t('settings.background.hint')}>
            <fieldset className="fundos-ajustes" aria-label={t('settings.background.title')}>
              {BACKGROUNDS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={backgrounds.todas === f.id}
                  className={backgrounds.todas === f.id ? 'marcada' : ''}
                  onClick={() => saveBackgrounds({ ...backgrounds, todas: f.id })}
                >
                  <span className="fundo-conversa amostra" data-fundo={f.id} />
                  <span>{t(BACKGROUND_NAME[f.id])}</span>
                </button>
              ))}
            </fieldset>
          </Line>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.appearance.conversation')}</h3>
        <div className="lista-ajustes">
          <Line titulo={t('settings.language.title')} texto={t('settings.language.hint')}>
            <Choice<WorkspaceLanguage>
              rotulo={t('settings.language.title')}
              valor={person.idioma ?? 'pt-BR'}
              opcoes={(Object.entries(LANGUAGES) as [WorkspaceLanguage, string][]).map(([k, v]) => ({
                valor: k,
                rotulo: v,
              }))}
              muda={(v) => save({ idioma: v })}
            />
          </Line>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.appearance.shortcuts')}</h3>
        <div className="lista-ajustes">
          <button
            type="button"
            className="linha-ajuste linha-acao"
            onClick={() => window.dispatchEvent(new CustomEvent('broto:atalhos'))}
          >
            <span className="item-textos">
              <span className="item-nome">{t('settings.appearance.keyboard')}</span>
            </span>
            <kbd>{shortcutLabel('⌘/')}</kbd>
            <Icon nome="direita" tamanho={14} />
          </button>
        </div>
      </section>
    </>
  )
}

export function AccountSection() {
  const { t } = useT()
  const person = useAppState((e) => e.conta?.pessoa)
  const [nome, setName] = useState(person?.nome ?? '')
  const [error, setError] = useState('')
  const [sessionVersion, setSessionVersion] = useState(0)
  const [choosing, setChoosing] = useState(false)
  const [editing, setEditing] = useState(false)
  if (!person) return null
  const save = async (d: Parameters<typeof api.mudaConta>[0]) => {
    setError('')
    try {
      updatePerson(await api.mudaConta(d))
    } catch (x) {
      setError((x as Error).message)
    }
  }
  return (
    <>
      <SettingsTop titulo={t('settings.account.title')} texto={t('settings.account.intro')} />
      {error && <p className="erro-texto">{error}</p>}
      <section className="grupo-ajustes">
        <h3>{t('settings.account.profile')}</h3>
        <div className="lista-ajustes">
          <div className="linha-ajuste cartao-perfil">
            <PersonAvatar nome={person.nome} foto={person.foto} tamanho={40} />
            <div className="item-textos">
              <span className="item-nome">{person.nome}</span>
              <span className="item-sub">{person.email}</span>
            </div>
            <Button pequeno aria-expanded={editing} onClick={() => setEditing((v) => !v)}>
              {editing ? t('settings.account.done') : t('settings.account.edit')}
            </Button>
          </div>
          {editing && (
            <>
              <Line titulo={t('settings.account.photo.title')} texto={t('settings.account.photo.hint')}>
                <span className="linha">
                  <PersonAvatar
                    nome={person.nome}
                    foto={person.foto ?? profileCode(DEFAULT_PROFILE)}
                    tamanho={40}
                  />
                  <Button pequeno onClick={() => setChoosing(true)}>
                    {t('settings.account.icon')}
                  </Button>
                  <label className="botao botao-secundario botao-p arquivo-escolhe">
                    {t('settings.account.photo')}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={async (e) => {
                        const f = e.target.files?.[0]
                        e.target.value = ''
                        if (f) save({ foto: await smallPhoto(f) })
                      }}
                    />
                  </label>
                  {person.foto && (
                    <Button pequeno tipo="fantasma" onClick={() => save({ foto: null })}>
                      {t('settings.account.remove')}
                    </Button>
                  )}
                </span>
              </Line>
              {choosing && (
                <ChooseIcon
                  titulo={t('settings.account.iconTitle')}
                  atual={readProfile(person.foto) ?? DEFAULT_PROFILE}
                  fecha={() => setChoosing(false)}
                  salva={(p) => {
                    setChoosing(false)
                    save({ foto: profileCode(p) })
                  }}
                />
              )}
              <Line titulo={t('settings.account.name')}>
                <form
                  className="linha"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (nome.trim()) save({ nome: nome.trim() })
                  }}
                >
                  <input
                    value={nome}
                    onChange={(e) => setName(e.target.value)}
                    aria-label={t('settings.account.nameLabel')}
                    maxLength={80}
                  />
                  {nome.trim() !== person.nome && (
                    <Button pequeno type="submit">
                      {t('settings.account.save')}
                    </Button>
                  )}
                </form>
              </Line>
              <Line titulo={t('settings.account.email.title')} texto={t('settings.account.email.hint')}>
                <span className="discreto">{person.email}</span>
              </Line>
            </>
          )}
        </div>
      </section>
      <CompanyLogin />
      <Password aoTrocar={() => setSessionVersion((v) => v + 1)}>
        <TwoFactors />
      </Password>
      <Sessions key={sessionVersion} />
    </>
  )
}

const BACKGROUND_NAME: Record<Backdrop, Key> = {
  nenhum: 'chat.background.none',
  pontos: 'chat.background.dots',
  brotos: 'chat.background.sprouts',
  ceu: 'chat.background.sky',
  cor: 'chat.background.color',
}

const NOTICE_TYPES: [keyof Preferences['notificacoes']['tipos'], Key, Key][] = [
  ['aprovacoes', 'settings.notifications.type.approvals', 'settings.notifications.type.approvalsHint'],
  ['mencoes', 'settings.notifications.type.mentions', 'settings.notifications.type.mentionsHint'],
  ['falhas', 'settings.notifications.type.failures', 'settings.notifications.type.failuresHint'],
  ['entregas', 'settings.notifications.type.deliveries', 'settings.notifications.type.deliveriesHint'],
]

export function NotificationsSection() {
  const { t } = useT()
  const preferences = useAppState((e) => e.prefs)
  const [email, setEmail] = useState<boolean | null>(null)
  const ws = useAppState((e) => e.ws) as string
  useLoad(
    () =>
      api
        .pessoas(ws)
        .then((p) => setEmail(p.email))
        .catch(() => setEmail(false)),
    [ws],
  )
  if (!preferences) return null
  const n = preferences.notificacoes
  const changeN = (f: (x: Preferences['notificacoes']) => Preferences['notificacoes']) =>
    changePreferences((p) => ({ ...p, notificacoes: f(p.notificacoes) }))
  return (
    <>
      <SettingsTop titulo={t('settings.notifications.title')} texto={t('settings.notifications.intro')} />
      <BrowserNotices />
      <section className="grupo-ajustes">
        <h3>{t('settings.notifications.where')}</h3>
        <div className="lista-ajustes">
          <Line
            titulo={t('settings.notifications.email.title')}
            texto={
              email === false
                ? t('settings.notifications.email.missing')
                : t('settings.notifications.email.hint')
            }
          >
            <Interruptor
              rotulo={t('settings.notifications.email.label')}
              ligado={n.email}
              muda={(v) => changeN((x) => ({ ...x, email: v }))}
            />
          </Line>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.notifications.what')}</h3>
        <div className="lista-ajustes">
          {NOTICE_TYPES.map(([k, nome, hint]) => (
            <Line key={k} titulo={t(nome)} texto={t(hint)}>
              <Interruptor
                rotulo={t(nome)}
                ligado={n.tipos[k]}
                muda={(v) => changeN((x) => ({ ...x, tipos: { ...x.tipos, [k]: v } }))}
              />
            </Line>
          ))}
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.notifications.quiet.section')}</h3>
        <div className="lista-ajustes">
          <Line
            titulo={t('settings.notifications.quiet.title')}
            texto={t('settings.notifications.quiet.hint')}
          >
            <Interruptor
              rotulo={t('settings.notifications.quiet.title')}
              ligado={Boolean(n.silencio)}
              muda={(v) => changeN((x) => ({ ...x, silencio: v ? { de: '22:00', ate: '08:00' } : null }))}
            />
          </Line>
          {n.silencio && (
            <Line titulo={t('settings.notifications.quiet.range')}>
              <span className="linha">
                <HourChoice
                  rotulo={t('settings.notifications.quiet.start')}
                  valor={n.silencio.de}
                  muda={(from) =>
                    changeN((x) => ({ ...x, silencio: x.silencio ? { ...x.silencio, de: from } : null }))
                  }
                />
                <span className="discreto">{t('settings.notifications.quiet.until')}</span>
                <HourChoice
                  rotulo={t('settings.notifications.quiet.end')}
                  valor={n.silencio.ate}
                  muda={(until) =>
                    changeN((x) => ({ ...x, silencio: x.silencio ? { ...x.silencio, ate: until } : null }))
                  }
                />
              </span>
            </Line>
          )}
        </div>
        <p className="discreto pequeno">{t('settings.notifications.muted')}</p>
      </section>
    </>
  )
}

export function WorkspaceSection() {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const account = useAppState((e) => e.conta)
  const [fresh, setNew] = useState(() => {
    try {
      return new URLSearchParams(location.search).get('novo') === '1'
    } catch {
      return false
    }
  })
  const [nome, setName] = useState('')
  const [confirma, setConfirm] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  if (!panel || !account) return null
  const ws = panel.workspace
  const owner = panel.cargo === 'owner'
  return (
    <>
      {error && <p className="erro-texto">{error}</p>}
      <section className="grupo-ajustes">
        <h3>{t('settings.data.mine')}</h3>
        <div className="lista-ajustes">
          {(account.workspaces ?? []).map((w) => (
            <div key={w.id} className="linha-ajuste">
              <Icon nome="grade" tamanho={18} />
              <div className="item-textos">
                <span className="item-nome">{w.nome}</span>
                <span className="item-sub">{t(ROLES[w.cargo])}</span>
              </div>
              {w.id === ws.id ? (
                <Label papel="pronto" icone="ok">
                  {t('settings.data.open')}
                </Label>
              ) : (
                <Button pequeno tipo="secundario" onClick={() => go(`/w/${w.id}`)}>
                  {t('settings.data.openAction')}
                </Button>
              )}
            </div>
          ))}
          {fresh ? (
            <form
              className="linha-ajuste"
              onSubmit={async (e) => {
                e.preventDefault()
                setError('')
                try {
                  const w = await api.criaWorkspace(nome.trim())
                  const c = await api.conta()
                  change(() => ({ conta: c }))
                  go(`/w/${w.id}`)
                } catch (x) {
                  setError((x as Error).message)
                }
              }}
            >
              <input
                autoFocus
                value={nome}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('settings.data.newName')}
                aria-label={t('settings.data.newLabel')}
                maxLength={80}
              />
              <Button pequeno tipo="principal" type="submit" disabled={!nome.trim()}>
                {t('settings.data.create')}
              </Button>
              <Button pequeno tipo="fantasma" onClick={() => setNew(false)}>
                {t('settings.data.cancel')}
              </Button>
            </form>
          ) : (
            <button type="button" className="linha-ajuste linha-acao" onClick={() => setNew(true)}>
              <Icon nome="mais" tamanho={18} />
              {t('settings.data.new')}
            </button>
          )}
        </div>
      </section>
      {panel.cargo !== 'member' && (
        <section className="grupo-ajustes">
          <h3>{t('settings.data.backup')}</h3>
          <div className="lista-ajustes">
            <Line titulo={t('settings.data.export.title')} texto={t('settings.data.export.hint')}>
              <a className="botao botao-secundario botao-p" href={api.urlExportar(ws.id)} download>
                <Icon nome="download" tamanho={14} />
                {t('settings.data.download')}
              </a>
            </Line>
            {owner && (
              <Line titulo={t('settings.data.errors.title')} texto={t('settings.data.errors.hint')}>
                <a
                  className="botao botao-secundario botao-p"
                  href={api.urlRelatorioErros(ws.id)}
                  download="erros-broto.json"
                >
                  <Icon nome="download" tamanho={14} />
                  {t('settings.data.download')}
                </a>
              </Line>
            )}
          </div>
        </section>
      )}
      {owner && (
        <section className="grupo-ajustes zona-perigo">
          <h3>{t('settings.data.danger')}</h3>
          <div className="lista-ajustes">
            <Line
              titulo={t('settings.data.delete.title', { nome: ws.nome })}
              texto={t('settings.data.delete.hint')}
            >
              {!deleting && (
                <Button pequeno tipo="perigo" onClick={() => setDeleting(true)}>
                  {t('settings.data.delete')}
                </Button>
              )}
            </Line>
            {deleting && (
              <p className="aviso-linha atencao">
                {t('settings.data.delete.warn')}
                <a href={api.urlExportar(ws.id)} download>
                  {t('settings.data.delete.backupNow')}
                </a>
              </p>
            )}
            {deleting && (
              <form
                className="linha-ajuste form-senha"
                onSubmit={async (e) => {
                  e.preventDefault()
                  setError('')
                  try {
                    await api.apagaWorkspace(ws.id, confirma)
                    closeWorkspace()
                    const c = await api.conta()
                    change(() => ({ conta: c }))
                    go('/', true)
                  } catch (x) {
                    setError((x as Error).message)
                  }
                }}
              >
                <input
                  value={confirma}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder={t('settings.data.delete.placeholder', { nome: ws.nome })}
                  aria-label={t('settings.data.delete.label')}
                />
                <Button pequeno tipo="perigo" type="submit" disabled={confirma.trim() !== ws.nome}>
                  {t('settings.data.delete.forever')}
                </Button>
                <Button pequeno tipo="fantasma" onClick={() => setDeleting(false)}>
                  {t('settings.data.cancel')}
                </Button>
              </form>
            )}
          </div>
        </section>
      )}
    </>
  )
}
