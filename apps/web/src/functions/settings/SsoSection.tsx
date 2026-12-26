import type { SsoSettings } from '@broto/types'
import { mayChangeCompanyLogin, screenLocale } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { reload, useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { useLoad } from '../../hooks/load'
import { useWhenChange } from '../../hooks/whenChange'
import { Button, Interruptor } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { Line } from '../../primitives/Line'
import { SettingsTop } from './SettingsTop'

export function SsoSection() {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const [info, setInfo] = useState<{ segredoGuardado: boolean; volta: string; entrar: string } | null>(null)
  const [draft, setDraft] = useState<SsoSettings | null>(null)
  const [secret, setSecret] = useState('')
  const [domain, setDomain] = useState('')
  const [teste, setTest] = useState<{ ok: boolean; texto: string } | null>(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const can = panel?.permissoes.includes('workspace.ajustes') ?? false
  const ws = panel?.workspace.id ?? ''

  useLoad(() => {
    if (!can || !ws) return
    api
      .sso(ws)
      .then(setInfo)
      .catch(() => {})
  }, [can, ws])
  const savedSso = panel?.workspace.ajustes.sso
  useWhenChange([JSON.stringify(savedSso)], () => {
    if (savedSso) setDraft(savedSso)
  })

  if (!panel || !draft) return null
  if (!can)
    return (
      <>
        <SettingsTop titulo={t('settings.sso.title')} texto={t('settings.sso.hint')} />
        <section className="grupo-ajustes">
          <h3>{t('settings.sso.domains.title')}</h3>
          <p className="discreto">
            {draft.ativo
              ? t('settings.sso.on', { dominios: draft.dominios.join(', ') })
              : t('settings.sso.off')}
          </p>
        </section>
      </>
    )
  const s = draft
  const locked = !mayChangeCompanyLogin(panel.cargo)
  const put = (d: Partial<SsoSettings>) => {
    setSaved(false)
    setDraft({ ...s, ...d })
  }
  const saml = s.protocolo === 'saml'
  const ready = Boolean(
    s.dominios.length && (saml ? s.saml.entrada && s.saml.certificado : s.emissor && s.clienteId),
  )
  const base = info?.volta.replace(/\/volta$/, '') ?? ''
  const save = async () => {
    setError('')
    try {
      if (secret && !locked) {
        const r = await api.ssoSegredo(ws, secret)
        setInfo((i) => (i ? { ...i, segredoGuardado: r.segredoGuardado } : i))
        setSecret('')
      }
      await api.ajusta(ws, { ajustes: { sso: s } })
      await reload()
      setSaved(true)
    } catch (x) {
      setError((x as Error).message)
    }
  }
  const testa = async () => {
    setTest(null)
    try {
      const r = await api.ssoTesta(ws, s.emissor)
      setTest(
        r.ok
          ? { ok: true, texto: t('settings.sso.found', { emissor: r.emissor ?? '' }) }
          : { ok: false, texto: r.erro ?? t('settings.sso.failedTest') },
      )
    } catch (x) {
      setTest({ ok: false, texto: (x as Error).message })
    }
  }
  const putDomain = () => {
    const d = domain.trim().toLowerCase().replace(/^@/, '')
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) || s.dominios.includes(d)) return
    put({ dominios: [...s.dominios, d] })
    setDomain('')
  }

  return (
    <>
      <SettingsTop titulo={t('settings.sso.title')} texto={t('settings.sso.hint')}>
        <fieldset className="sso-conexao" disabled={locked}>
          <span className="sso-ligado">
            {t('settings.sso.toggle')}
            <Interruptor
              rotulo={t('settings.sso.toggle')}
              ligado={s.ativo}
              muda={(v) =>
                v && !ready
                  ? setError(saml ? t('settings.sso.missing.saml') : t('settings.sso.missing.oidc'))
                  : put({ ativo: v })
              }
            />
          </span>
        </fieldset>
        <Button tipo="principal" onClick={save} disabled={s.grupos.some((g) => !g.grupo.trim())}>
          {t('settings.sso.save')}
        </Button>
      </SettingsTop>
      {error && (
        <p className="erro-texto" role="alert">
          {error}
        </p>
      )}
      {saved && <p className="papel-texto-pronto pequeno">{t('settings.sso.saved')}</p>}
      <section className="grupo-ajustes">
        <h3>{t('settings.sso.domains.title')}</h3>
        {locked && <p className="discreto pequeno">{t('settings.sso.locked')}</p>}
        <fieldset className="sso-conexao" disabled={locked}>
          <div className="lista-ajustes">
            <Line titulo={t('settings.sso.protocol')} texto={t('settings.sso.protocol.hint')}>
              <Choice<'oidc' | 'saml'>
                rotulo={t('settings.sso.protocol')}
                valor={s.protocolo}
                muda={(v) => put({ protocolo: v })}
                opcoes={[
                  { valor: 'oidc', rotulo: 'OIDC', sub: t('settings.sso.protocol.oidcHint') },
                  { valor: 'saml', rotulo: 'SAML 2.0', sub: t('settings.sso.protocol.samlHint') },
                ]}
              />
            </Line>
            {saml ? (
              <>
                <Line titulo={t('settings.sso.saml.entry.title')} texto={t('settings.sso.saml.entry.hint')}>
                  <input
                    value={s.saml.entrada}
                    onChange={(e) => put({ saml: { ...s.saml, entrada: e.target.value.trim() } })}
                    placeholder={t('settings.sso.saml.entry.placeholder')}
                    aria-label={t('settings.sso.saml.entry.label')}
                  />
                </Line>
                <Line titulo={t('settings.sso.saml.issuer.title')} texto={t('settings.sso.saml.issuer.hint')}>
                  <input
                    value={s.saml.emissor}
                    onChange={(e) => put({ saml: { ...s.saml, emissor: e.target.value.trim() } })}
                    placeholder={t('settings.example.samlIssuer')}
                    aria-label={t('settings.sso.saml.issuer.label')}
                  />
                </Line>
                <Line titulo={t('settings.sso.saml.cert.title')} texto={t('settings.sso.saml.cert.hint')}>
                  <textarea
                    className="sso-certificado"
                    rows={4}
                    value={s.saml.certificado}
                    onChange={(e) => put({ saml: { ...s.saml, certificado: e.target.value.trim() } })}
                    placeholder={t('settings.example.pem')}
                    aria-label={t('settings.sso.saml.cert.title')}
                  />
                </Line>
                {base && (
                  <Line
                    titulo={t('settings.sso.saml.register.title')}
                    texto={t('settings.sso.saml.register.hint')}
                  >
                    <dl className="sso-urls">
                      <dt>{t('settings.sso.saml.entity')}</dt>
                      <dd>
                        <code className="sso-url">{`${base}/saml/metadata`}</code>
                      </dd>
                      <dt>{t('settings.sso.saml.acs')}</dt>
                      <dd>
                        <code className="sso-url">{`${base}/saml/acs`}</code>
                      </dd>
                    </dl>
                  </Line>
                )}
              </>
            ) : (
              <>
                <Line titulo={t('settings.sso.oidc.issuer.title')} texto={t('settings.sso.oidc.issuer.hint')}>
                  <div className="linha sso-campo">
                    <input
                      value={s.emissor}
                      onChange={(e) => put({ emissor: e.target.value.trim() })}
                      placeholder={t('settings.example.oidcIssuer')}
                      aria-label={t('settings.sso.oidc.issuer.label')}
                    />
                    <Button pequeno tipo="secundario" disabled={!s.emissor} onClick={testa}>
                      {t('settings.sso.test')}
                    </Button>
                  </div>
                  {teste && (
                    <p className={`pequeno ${teste.ok ? 'papel-texto-pronto' : 'erro-texto'}`}>
                      <Icon nome={teste.ok ? 'ok' : 'aviso'} tamanho={12} /> {teste.texto}
                    </p>
                  )}
                </Line>
                <Line titulo={t('settings.sso.oidc.client.title')} texto={t('settings.sso.oidc.client.hint')}>
                  <input
                    value={s.clienteId}
                    onChange={(e) => put({ clienteId: e.target.value.trim() })}
                    aria-label={t('settings.sso.oidc.client.title')}
                  />
                </Line>
                <Line
                  titulo={t('settings.sso.oidc.secret.title')}
                  texto={
                    info?.segredoGuardado
                      ? t('settings.sso.oidc.secret.stored')
                      : t('settings.sso.oidc.secret.hint')
                  }
                >
                  <input
                    type="password"
                    autoComplete="off"
                    value={secret}
                    onChange={(e) => {
                      setSaved(false)
                      setSecret(e.target.value)
                    }}
                    placeholder={
                      info?.segredoGuardado ? '••••••••' : t('settings.sso.oidc.secret.placeholder')
                    }
                    aria-label={t('settings.sso.oidc.secret.title')}
                  />
                </Line>
                {info && (
                  <Line
                    titulo={t('settings.sso.oidc.return.title')}
                    texto={t('settings.sso.oidc.return.hint')}
                  >
                    <code className="sso-url">{info.volta}</code>
                  </Line>
                )}
              </>
            )}
            <Line
              titulo={t('settings.sso.domains.company.title')}
              texto={t('settings.sso.domains.company.hint')}
            >
              <div className="sso-dominios">
                {s.dominios.map((d) => (
                  <span key={d} className="pilula">
                    @{d}
                    <button
                      type="button"
                      className="botao-icone"
                      aria-label={t('settings.sso.domains.remove', { dominio: d })}
                      onClick={() => put({ dominios: s.dominios.filter((x) => x !== d) })}
                    >
                      <Icon nome="x" tamanho={11} />
                    </button>
                  </span>
                ))}
                <input
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      putDomain()
                    }
                  }}
                  onBlur={putDomain}
                  placeholder={t('settings.sso.domains.placeholder')}
                  aria-label={t('settings.sso.domains.new')}
                />
              </div>
            </Line>
          </div>
        </fieldset>
      </section>

      <section className="grupo-ajustes">
        <h3>{t('settings.sso.who.title')}</h3>
        <div className="lista-ajustes">
          <Line titulo={t('settings.sso.only.title')} texto={t('settings.sso.only.hint')}>
            <Interruptor
              rotulo={t('settings.sso.only.label')}
              ligado={s.exigir}
              muda={(v) => put({ exigir: v })}
            />
          </Line>
          <Line titulo={t('settings.sso.auto.title')} texto={t('settings.sso.auto.hint')}>
            <Interruptor
              rotulo={t('settings.sso.auto.title')}
              ligado={s.provisionar}
              muda={(v) => put({ provisionar: v })}
            />
          </Line>
          <Line titulo={t('settings.sso.role.title')} texto={t('settings.sso.role.hint')}>
            <Choice<'admin' | 'member'>
              rotulo={t('settings.sso.role.title')}
              valor={s.cargoPadrao}
              muda={(v) => put({ cargoPadrao: v })}
              opcoes={[
                { valor: 'member', rotulo: t('settings.sso.role.member') },
                { valor: 'admin', rotulo: t('settings.sso.role.admin') },
              ]}
            />
          </Line>
        </div>
      </section>

      <section className="grupo-ajustes">
        <h3>{t('settings.sso.groups.title')}</h3>
        <p className="discreto pequeno">
          {t('settings.sso.groups.before')}
          <code>groups</code>
          {t('settings.sso.groups.mid')}
          <code>roles</code>
          {t('settings.sso.groups.after')}
        </p>
        <ul className="sso-grupos">
          {s.grupos.map((g, i) => (
            <li key={`${g.grupo}-${i}`}>
              <input
                value={g.grupo}
                onChange={(e) =>
                  put({ grupos: s.grupos.map((x, j) => (j === i ? { ...x, grupo: e.target.value } : x)) })
                }
                placeholder={t('settings.sso.groups.placeholder')}
                aria-label={t('settings.sso.groups.label')}
              />
              <Choice
                rotulo={t('settings.sso.groups.role')}
                tamanho="p"
                valor={g.cargoTimeId ?? ''}
                muda={(v) =>
                  put({ grupos: s.grupos.map((x, j) => (j === i ? { ...x, cargoTimeId: v || null } : x)) })
                }
                opcoes={[
                  { valor: '', rotulo: t('settings.sso.groups.noRole') },
                  ...panel.cargosTime.map((c) => ({ valor: c.id, rotulo: c.nome })),
                ]}
              />
              <Choice
                rotulo={t('settings.sso.groups.sector')}
                tamanho="p"
                valor={g.setorId ?? ''}
                muda={(v) =>
                  put({ grupos: s.grupos.map((x, j) => (j === i ? { ...x, setorId: v || null } : x)) })
                }
                opcoes={[
                  { valor: '', rotulo: t('settings.sso.groups.noSector') },
                  ...panel.setores.map((x) => ({ valor: x.id, rotulo: x.nome })),
                ]}
              />
              <button
                type="button"
                className="botao-icone"
                aria-label={t('settings.sso.groups.remove')}
                onClick={() => put({ grupos: s.grupos.filter((_, j) => j !== i) })}
              >
                <Icon nome="x" tamanho={13} />
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="link-botao pequeno sso-mais"
          onClick={() => put({ grupos: [...s.grupos, { grupo: '', cargoTimeId: null, setorId: null }] })}
        >
          <Icon nome="mais" tamanho={12} />
          {t('settings.sso.groups.add')}
        </button>
      </section>

      <ScimSection ws={ws} ligado={s.scim} muda={(v) => put({ scim: v })} />
    </>
  )
}

function ScimSection({ ws, ligado, muda }: { ws: string; ligado: boolean; muda: (v: boolean) => void }) {
  const { t } = useT()
  const [info, setInfo] = useState<Awaited<ReturnType<typeof api.scim>> | null>(null)
  const [fresh, setNew] = useState('')
  const [copied, setCopied] = useState(false)
  const [revoke, setRevoke] = useState(false)
  const load = () =>
    api
      .scim(ws)
      .then(setInfo)
      .catch(() => {})
  useLoad(load, [ws])
  const when = (ms: number) =>
    new Date(ms).toLocaleString(screenLocale(), { dateStyle: 'short', timeStyle: 'short' })
  return (
    <section className="grupo-ajustes">
      <div className="linha">
        <h3>{t('settings.scim.title')}</h3>
        <span className="espaco" />
        <Interruptor rotulo={t('settings.scim.label')} ligado={ligado} muda={muda} />
      </div>
      <p className="discreto pequeno">{t('settings.scim.hint')}</p>
      <div className="lista-ajustes">
        {info && (
          <Line titulo={t('settings.scim.address.title')} texto={t('settings.scim.address.hint')}>
            <code className="sso-url">{info.url}</code>
          </Line>
        )}
        <Line
          titulo={t('settings.scim.token.title')}
          texto={
            info?.token
              ? t('settings.scim.token.created', { quando: when(info.token.criadoEm) }) +
                (info.token.usadoEm
                  ? t('settings.scim.token.used', { quando: when(info.token.usadoEm) })
                  : t('settings.scim.token.unused'))
              : t('settings.scim.token.none')
          }
        >
          <div className="linha">
            <Button
              pequeno
              tipo="secundario"
              onClick={async () => {
                const r = await api.scimToken(ws)
                setNew(r.token)
                setCopied(false)
                load()
              }}
            >
              {info?.token ? t('settings.scim.token.another') : t('settings.scim.token.generate')}
            </Button>
            {info?.token && (
              <Button
                pequeno
                tipo="fantasma"
                className={revoke ? 'perigo' : ''}
                onClick={async () => {
                  if (!revoke) {
                    setRevoke(true)
                    setTimeout(() => setRevoke(false), 3000)
                    return
                  }
                  await api.scimRevoga(ws)
                  setNew('')
                  setRevoke(false)
                  load()
                }}
              >
                {revoke ? t('settings.scim.token.revokeAgain') : t('settings.scim.token.revoke')}
              </Button>
            )}
          </div>
        </Line>
        {fresh && (
          <output className="scim-token">
            <p className="pequeno">
              <Icon nome="aviso" tamanho={12} /> {t('settings.scim.token.copyNow')}
            </p>
            <div className="linha">
              <code className="sso-url">{fresh}</code>
              <Button
                pequeno
                tipo="secundario"
                icone={copied ? 'ok' : 'copiar'}
                onClick={async () => {
                  await navigator.clipboard?.writeText(fresh).catch(() => {})
                  setCopied(true)
                }}
              >
                {copied ? t('settings.scim.copied') : t('settings.scim.copy')}
              </Button>
            </div>
          </output>
        )}
      </div>
    </section>
  )
}
