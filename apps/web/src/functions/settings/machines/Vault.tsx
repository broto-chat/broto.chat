import type { Agent, BrotoEvent, VaultItem } from '@broto/types'
import { type FormEvent, useState } from 'react'
import { api } from '../../../client/api'
import { useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { useFetched } from '../../../hooks/fetched'
import { useNotices } from '../../../hooks/notices'
import { Broto } from '../../../primitives/Broto'
import { Button, Label, when } from '../../../primitives/base'
import { DateChoice } from '../../../primitives/Choice'
import { Icon } from '../../../primitives/Icon'
import { Loaded } from '../../../primitives/Loaded'
import { Menu } from '../../../primitives/Menu'
import { SettingsTop } from '../SettingsTop'

export function VaultSection() {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const [type, setType] = useState<VaultItem['tipo'] | null>(null)
  const [nome, setName] = useState('')
  const [site, setSite] = useState('')
  const [user, setUser] = useState('')
  const [value, setValue] = useState('')
  const [description, setDescription] = useState('')
  const [who, setWho] = useState<string[] | null>(null)
  const [expire, setExpire] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [error, setError] = useState('')
  const ws = panel?.workspace.id ?? ''
  const vault = useFetched(() => (ws ? api.cofre(ws) : new Promise<VaultItem[]>(() => {})), [ws])
  useNotices((a) => {
    if (a.tipo !== 'cofre') return
    vault.change((l) => {
      const without = l.filter((x) => x.id !== a.item.id)
      return a.removido ? without : [...without, a.item].sort((x, y) => x.nome.localeCompare(y.nome))
    })
  }, Boolean(ws))
  if (!panel) return null
  const can = panel.permissoes.includes('cofre.gerenciar')
  const clear = () => {
    setType(null)
    setName('')
    setSite('')
    setUser('')
    setValue('')
    setDescription('')
    setWho(null)
    setExpire('')
  }
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!type) return
    setError('')
    try {
      await api.criaItemCofre(ws, {
        tipo: type,
        nome,
        site,
        usuario: user,
        valor: value,
        descricao: description,
        agentes: who,
        expiraEm: expire ? new Date(`${expire}T23:59:00`).getTime() : null,
      })
      clear()
    } catch (x) {
      setError((x as Error).message)
    }
  }
  const agentName = (ids: string[] | null) =>
    !ids
      ? t('settings.vault.allAgents')
      : !ids.length
        ? t('settings.vault.noAgent')
        : ids.map((id) => panel.agentes.find((a) => a.id === id)?.nome ?? '?').join(', ')

  return (
    <>
      <SettingsTop titulo={t('settings.vault.title')} texto={t('settings.vault.intro')}>
        {can && (
          <Menu
            rotulo={t('settings.vault.save')}
            classeBase="botao botao-principal botao-p"
            gatilho={
              <>
                {t('settings.vault.save')}
                <Icon nome="baixo" tamanho={14} />
              </>
            }
            itens={[
              { rotulo: t('settings.vault.saveLogin'), icone: 'cadeado', faz: () => setType('login') },
              { rotulo: t('settings.vault.saveKey'), icone: 'chave', faz: () => setType('chave') },
            ]}
          />
        )}
      </SettingsTop>
      {!can && (
        <p className="aviso-faixa">
          <Icon nome="cadeado" tamanho={15} /> {t('settings.vault.readOnly')}
        </p>
      )}
      <section className="grupo-ajustes">
        <Loaded work={vault} loading={<p className="discreto">{t('settings.vault.opening')}</p>}>
          {(items) =>
            items.length === 0 ? (
              <p className="discreto margem-baixo">{t('settings.vault.empty')}</p>
            ) : (
              <div className="lista-ajustes">
                {items.map((it) => {
                  const expired = it.expiraEm !== null && it.expiraEm < Date.now()
                  const expireNear =
                    !expired && it.expiraEm !== null && it.expiraEm < Date.now() + 7 * 86_400_000
                  return (
                    <div key={it.id} className={`linha-ajuste linha-cofre ${open === it.id ? 'aberta' : ''}`}>
                      <button
                        type="button"
                        className="linha-cofre-abre"
                        aria-expanded={open === it.id}
                        onClick={() => setOpen(open === it.id ? null : it.id)}
                      >
                        <span className="maquina-icone">
                          <Icon nome={it.tipo === 'login' ? 'cadeado' : 'chave'} tamanho={17} />
                        </span>
                        <div className="item-textos">
                          <span className="item-nome">
                            {it.tipo === 'chave' ? <code>{it.nome}</code> : it.nome}
                          </span>
                          <span className="item-sub">
                            {it.tipo === 'login'
                              ? `${it.usuario} · ${it.site}`
                              : [it.descricao || t('settings.vault.keyFallback'), it.site]
                                  .filter(Boolean)
                                  .join(' · ')}{' '}
                            · {agentName(it.agentes)}
                            {it.usadoEm
                              ? ` · ${t('settings.vault.usedAt', { quando: when(it.usadoEm) })}`
                              : ` · ${t('settings.vault.neverUsed')}`}
                          </span>
                        </div>
                        {expired ? (
                          <Label papel="erro" icone="aviso">
                            {t('settings.vault.expired')}
                          </Label>
                        ) : expireNear && it.expiraEm ? (
                          <Label papel="atencao">
                            {t('settings.vault.expires', { quando: when(it.expiraEm) })}
                          </Label>
                        ) : (
                          <span className="valor-escondido">{'••••••••'}</span>
                        )}
                        <Icon nome={open === it.id ? 'cima' : 'baixo'} tamanho={14} />
                      </button>
                      {open === it.id && <VaultDetail item={it} pode={can} />}
                    </div>
                  )
                })}
              </div>
            )
          }
        </Loaded>
      </section>
      {can && type !== null && (
        <section className="grupo-ajustes">
          <form className="cartao form-cofre" onSubmit={save}>
            <strong>{type === 'login' ? t('settings.vault.newLogin') : t('settings.vault.newKey')}</strong>
            <div className="grade-2">
              <label className="campo-painel">
                <span>{type === 'login' ? t('settings.vault.name') : t('settings.vault.variableName')}</span>
                <input
                  value={nome}
                  onChange={(e) =>
                    setName(
                      type === 'chave'
                        ? e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_')
                        : e.target.value,
                    )
                  }
                  placeholder={type === 'login' ? t('settings.vault.namePlaceholder') : 'GITHUB_TOKEN'}
                  required
                />
              </label>
              {type === 'login' ? (
                <label className="campo-painel">
                  <span>{t('settings.vault.site')}</span>
                  <input
                    value={site}
                    onChange={(e) => setSite(e.target.value)}
                    placeholder={'https://github.com'}
                    required
                  />
                </label>
              ) : (
                <label className="campo-painel">
                  <span>{t('settings.vault.purpose')}</span>
                  <input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t('settings.vault.purposePlaceholder')}
                  />
                </label>
              )}
              {type === 'chave' && (
                <label className="campo-painel">
                  <span>{t('settings.vault.siteOptional')}</span>
                  <input
                    value={site}
                    onChange={(e) => setSite(e.target.value)}
                    placeholder={'https://github.com'}
                  />
                </label>
              )}
              {type === 'login' && (
                <label className="campo-painel">
                  <span>{t('settings.vault.user')}</span>
                  <input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="off" required />
                </label>
              )}
              <label className="campo-painel">
                <span>{type === 'login' ? t('settings.vault.password') : t('settings.vault.value')}</span>
                <input
                  type="password"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  autoComplete="new-password"
                  required
                />
              </label>
            </div>
            {type === 'chave' && <p className="discreto pequeno">{t('settings.vault.keySiteHint')}</p>}
            {type === 'chave' && /^postgres(ql)?:\/\//i.test(value.trim()) && (
              <p className="discreto pequeno">{t('settings.vault.hintPostgres')}</p>
            )}
            {type === 'chave' && /aws_access_key_id\s*=/i.test(value) && (
              <p className="discreto pequeno">{t('settings.vault.hintAws')}</p>
            )}
            {type === 'chave' && /^ssh:\/\//i.test(value.trim()) && (
              <p className="discreto pequeno">{t('settings.vault.hintSsh')}</p>
            )}
            <div className="campo-painel campo-vence">
              <span>{t('settings.vault.expiresOptional')}</span>
              <DateChoice
                rotulo={t('settings.vault.expiresOn')}
                vazio={t('settings.vault.neverExpires')}
                valor={expire}
                muda={setExpire}
              />
            </div>
            <div className="quem-usa">
              <span className="discreto pequeno">{t('settings.vault.whoCanUse')}</span>
              <button
                type="button"
                className={`pilula ${who === null ? 'sel' : ''}`}
                onClick={() => setWho(null)}
              >
                {t('settings.vault.everyone')}
              </button>
              {panel.agentes.map((a: Agent) => {
                const sel = who?.includes(a.id) ?? false
                return (
                  <button
                    key={a.id}
                    type="button"
                    className={`pilula ${sel ? 'sel' : ''}`}
                    onClick={() =>
                      setWho((q) => {
                        const current = q ?? []
                        return sel ? current.filter((x) => x !== a.id) : [...current, a.id]
                      })
                    }
                  >
                    <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={16} /> {a.nome}
                  </button>
                )
              })}
            </div>
            {who?.length === 0 && <p className="discreto pequeno">{t('settings.vault.nobody')}</p>}
            {error && <p className="erro-texto">{error}</p>}
            <div className="linha">
              <span className="espaco" />
              <Button tipo="fantasma" onClick={clear}>
                {t('settings.vault.cancel')}
              </Button>
              <Button tipo="principal" type="submit">
                {t('settings.vault.save')}
              </Button>
            </div>
          </form>
        </section>
      )}
    </>
  )
}

function VaultDetail({ item: it, pode }: { item: VaultItem; pode: boolean }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const members = useAppState((e) => e.painel?.membros) ?? []
  const [fresh, setNew] = useState('')
  const [address, setAddress] = useState(it.site)
  const [remove, setDelete] = useState(false)
  const [error, setError] = useState('')
  const history = useFetched<BrotoEvent[]>(
    () => api.historicoCofre(ws, it.id),
    [ws, it.id, it.atualizadoEm, it.usadoEm],
  )
  const change = async (d: Parameters<typeof api.mudaItemCofre>[2]) => {
    setError('')
    try {
      await api.mudaItemCofre(ws, it.id, d)
    } catch (x) {
      setError((x as Error).message)
    }
  }
  const who = (e: BrotoEvent) =>
    e.atorTipo === 'agent'
      ? (agents.find((a) => a.id === e.atorId)?.nome ?? t('settings.vault.agent'))
      : (members.find((m) => m.id === e.atorId)?.nome ?? t('settings.vault.someone'))
  const day = (ms: number | null) => {
    if (!ms) return ''
    const d = new Date(ms)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  return (
    <div className="cofre-detalhe">
      <div className="quem-usa">
        <span className="discreto pequeno">{t('settings.vault.whoCanUse')}</span>
        <button
          type="button"
          disabled={!pode}
          className={`pilula ${it.agentes === null ? 'sel' : ''}`}
          onClick={() => change({ agentes: null })}
        >
          {t('settings.vault.everyone')}
        </button>
        {agents.map((a) => {
          const sel = it.agentes?.includes(a.id) ?? false
          return (
            <button
              key={a.id}
              type="button"
              disabled={!pode}
              className={`pilula ${sel ? 'sel' : ''}`}
              onClick={() => {
                const current = it.agentes ?? []
                change({ agentes: sel ? current.filter((x) => x !== a.id) : [...current, a.id] })
              }}
            >
              <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={16} /> {a.nome}
            </button>
          )
        })}
      </div>
      {it.agentes?.length === 0 && <p className="discreto pequeno">{t('settings.vault.nobodyNow')}</p>}
      {pode && it.tipo === 'chave' && (
        <>
          <form
            className="linha cofre-campos"
            onSubmit={(e) => {
              e.preventDefault()
              change({ site: address.trim() })
            }}
          >
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={t('settings.vault.siteOptional')}
              aria-label={t('settings.vault.siteOf', { nome: it.nome })}
            />
            <Button pequeno type="submit" disabled={address.trim() === it.site}>
              {t('settings.vault.saveSite')}
            </Button>
          </form>
          <p className="discreto pequeno">{t('settings.vault.keySiteHint')}</p>
        </>
      )}
      {pode && (
        <div className="linha cofre-campos">
          <form
            className="linha"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!fresh) return
              await change({ valor: fresh })
              setNew('')
            }}
          >
            <input
              type="password"
              autoComplete="new-password"
              value={fresh}
              onChange={(e) => setNew(e.target.value)}
              placeholder={
                it.tipo === 'login' ? t('settings.vault.newPassword') : t('settings.vault.newValue')
              }
              aria-label={t('settings.vault.newValueOf', { nome: it.nome })}
            />
            <Button pequeno type="submit" disabled={!fresh}>
              {t('settings.vault.change')}
            </Button>
          </form>
          <span className="linha pequeno">
            {t('settings.vault.expiresOn')}
            <DateChoice
              rotulo={t('settings.vault.expiryDate')}
              vazio={t('settings.vault.neverExpires')}
              tamanho="p"
              valor={day(it.expiraEm)}
              muda={(v) => change({ expiraEm: v ? new Date(`${v}T23:59:00`).getTime() : null })}
            />
          </span>
        </div>
      )}
      {error && <p className="erro-texto pequeno">{error}</p>}
      <p className="campo-rotulo">{t('settings.vault.history')}</p>
      <Loaded
        work={history}
        level="h4"
        loading={<p className="discreto pequeno">{t('settings.vault.loading')}</p>}
      >
        {(historico) =>
          historico.length === 0 ? (
            <p className="discreto pequeno">{t('settings.vault.historyEmpty')}</p>
          ) : (
            <ul className="historico-rotina">
              {historico.slice(0, 12).map((e) => (
                <li key={e.id}>
                  <Icon nome={e.tipo === 'cofre.usado' ? 'chave' : 'historico'} tamanho={14} />
                  <span className="item-textos">
                    <span className="item-nome">{e.resumo}</span>
                    <span className="item-sub">
                      {who(e)} · {when(e.criadoEm)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
      {pode && (
        <div className="linha">
          <span className="espaco" />
          <Button
            pequeno
            tipo={remove ? 'perigo' : 'fantasma'}
            icone="lixo"
            onClick={() => {
              if (!remove) {
                setDelete(true)
                setTimeout(() => setDelete(false), 3000)
                return
              }
              api.apagaItemCofre(ws, it.id)
            }}
          >
            {remove ? t('settings.vault.removeConfirm') : t('settings.vault.remove')}
          </Button>
        </div>
      )}
    </div>
  )
}
