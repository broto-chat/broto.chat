import type { SsoSettings } from '@broto/types'
import { mayChangeCompanyLogin } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { reload, useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { useLoad } from '../../hooks/load'
import { useWhenChange } from '../../hooks/whenChange'
import { Button, Interruptor, Segmented } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { Line } from '../../primitives/Line'
import { Recolhivel } from '../../primitives/Recolhivel'
import { SettingsTop } from './SettingsTop'
import { CopyValue, ProviderField } from './sso/ProviderField'
import { ScimRow } from './sso/ScimRow'

export function SsoSection() {
  const { t, plural } = useT()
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
        <SettingsTop title={t('settings.sso.title')} text={t('settings.sso.hint')} />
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
  const base = info?.volta.replace(/\/(?:volta|callback)$/, '') ?? ''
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
      <SettingsTop title={t('settings.sso.title')} text={t('settings.sso.hint')}>
        <fieldset className="sso-conexao" disabled={locked}>
          <span className="sso-ligado">
            {t('settings.sso.toggle')}
            <Interruptor
              label={t('settings.sso.toggle')}
              enabled={s.ativo}
              onChange={(v) =>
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
          <div className="sso-provedor">
            <div className="sso-protocolo">
              <span className="item-textos">
                <span className="item-nome">{t('settings.sso.protocol')}</span>
                <span className="item-sub">
                  {t(saml ? 'settings.sso.protocol.samlHint' : 'settings.sso.protocol.oidcHint')}
                </span>
              </span>
              <Segmented<'oidc' | 'saml'>
                label={t('settings.sso.protocol')}
                value={s.protocolo}
                onChange={(v) => put({ protocolo: v })}
                options={[
                  { valor: 'oidc', texto: 'OIDC' },
                  { valor: 'saml', texto: 'SAML 2.0' },
                ]}
              />
            </div>
            {saml ? (
              <>
                <ProviderField
                  integer
                  title={t('settings.sso.saml.entry.title')}
                  note={t('settings.sso.saml.entry.hint')}
                >
                  <input
                    value={s.saml.entrada}
                    onChange={(e) => put({ saml: { ...s.saml, entrada: e.target.value.trim() } })}
                    placeholder={t('settings.sso.saml.entry.placeholder')}
                    aria-label={t('settings.sso.saml.entry.label')}
                  />
                </ProviderField>
                <ProviderField
                  integer
                  title={t('settings.sso.saml.issuer.title')}
                  note={t('settings.sso.saml.issuer.hint')}
                >
                  <input
                    value={s.saml.emissor}
                    onChange={(e) => put({ saml: { ...s.saml, emissor: e.target.value.trim() } })}
                    placeholder={t('settings.example.samlIssuer')}
                    aria-label={t('settings.sso.saml.issuer.label')}
                  />
                </ProviderField>
                <ProviderField
                  integer
                  title={t('settings.sso.saml.cert.title')}
                  note={t('settings.sso.saml.cert.hint')}
                >
                  <textarea
                    className="sso-certificado"
                    rows={4}
                    value={s.saml.certificado}
                    onChange={(e) => put({ saml: { ...s.saml, certificado: e.target.value.trim() } })}
                    placeholder={t('settings.example.pem')}
                    aria-label={t('settings.sso.saml.cert.title')}
                  />
                </ProviderField>
                {base && (
                  <>
                    <ProviderField
                      title={t('settings.sso.saml.entity')}
                      note={t('settings.sso.saml.register.hint')}
                    >
                      <CopyValue value={`${base}/saml/metadata`} label={t('settings.sso.saml.entity')} />
                    </ProviderField>
                    <ProviderField title={t('settings.sso.saml.acs')}>
                      <CopyValue value={`${base}/saml/acs`} label={t('settings.sso.saml.acs')} />
                    </ProviderField>
                  </>
                )}
              </>
            ) : (
              <>
                <ProviderField
                  integer
                  title={t('settings.sso.oidc.issuer.title')}
                  note={
                    teste ? (
                      <span className={teste.ok ? 'papel-texto-pronto' : 'erro-texto'} role="status">
                        <Icon name={teste.ok ? 'ok' : 'aviso'} size={12} /> {teste.texto}
                      </span>
                    ) : (
                      t('settings.sso.oidc.issuer.hint')
                    )
                  }
                >
                  <input
                    value={s.emissor}
                    onChange={(e) => {
                      setTest(null)
                      put({ emissor: e.target.value.trim() })
                    }}
                    placeholder={t('settings.example.oidcIssuer')}
                    aria-label={t('settings.sso.oidc.issuer.label')}
                  />
                  <Button tipo="secundario" disabled={!s.emissor} onClick={testa}>
                    {t('settings.sso.test')}
                  </Button>
                </ProviderField>
                <ProviderField title={t('settings.sso.oidc.client.title')}>
                  <input
                    value={s.clienteId}
                    onChange={(e) => put({ clienteId: e.target.value.trim() })}
                    aria-label={t('settings.sso.oidc.client.title')}
                  />
                </ProviderField>
                <ProviderField
                  title={t('settings.sso.oidc.secret.title')}
                  note={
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
                </ProviderField>
                {info && (
                  <ProviderField
                    title={t('settings.sso.oidc.return.title')}
                    note={t('settings.sso.oidc.return.hint')}
                  >
                    <CopyValue value={info.volta} label={t('settings.sso.oidc.return.title')} />
                  </ProviderField>
                )}
              </>
            )}
            <ProviderField title={t('settings.sso.domains.company.title')}>
              <div className="sso-dominios" title={t('settings.sso.domains.company.hint')}>
                {s.dominios.map((d) => (
                  <span key={d} className="sso-dominio">
                    {d}
                    <button
                      type="button"
                      className="botao-icone"
                      aria-label={t('settings.sso.domains.remove', { dominio: d })}
                      onClick={() => put({ dominios: s.dominios.filter((x) => x !== d) })}
                    >
                      <Icon name="x" size={11} />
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
            </ProviderField>
          </div>
        </fieldset>
      </section>

      <section className="grupo-ajustes">
        <h3>{t('settings.sso.who.title')}</h3>
        <div className="lista-ajustes">
          <Line title={t('settings.sso.only.title')} text={t('settings.sso.only.hint')}>
            <Interruptor
              label={t('settings.sso.only.label')}
              enabled={s.exigir}
              onChange={(v) => put({ exigir: v })}
            />
          </Line>
          <Line title={t('settings.sso.auto.title')} text={t('settings.sso.auto.hint')}>
            <Interruptor
              label={t('settings.sso.auto.title')}
              enabled={s.provisionar}
              onChange={(v) => put({ provisionar: v })}
            />
          </Line>
          <Line title={t('settings.sso.role.title')} text={t('settings.sso.role.hint')}>
            <Segmented<'admin' | 'member'>
              label={t('settings.sso.role.title')}
              value={s.cargoPadrao}
              onChange={(v) => put({ cargoPadrao: v })}
              options={[
                { valor: 'member', texto: t('settings.sso.role.member') },
                { valor: 'admin', texto: t('settings.sso.role.admin') },
              ]}
            />
          </Line>
        </div>
      </section>

      <div className="recolhivel-grupo">
        <Recolhivel
          title={t('settings.sso.groups.title')}
          summary={plural('settings.sso.groups.linked', s.grupos.length)}
        >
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
                  label={t('settings.sso.groups.role')}
                  size="p"
                  value={g.cargoTimeId ?? ''}
                  onChange={(v) =>
                    put({ grupos: s.grupos.map((x, j) => (j === i ? { ...x, cargoTimeId: v || null } : x)) })
                  }
                  options={[
                    { valor: '', rotulo: t('settings.sso.groups.noRole') },
                    ...panel.cargosTime.map((c) => ({ valor: c.id, rotulo: c.nome })),
                  ]}
                />
                <Choice
                  label={t('settings.sso.groups.sector')}
                  size="p"
                  value={g.setorId ?? ''}
                  onChange={(v) =>
                    put({ grupos: s.grupos.map((x, j) => (j === i ? { ...x, setorId: v || null } : x)) })
                  }
                  options={[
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
                  <Icon name="x" size={13} />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="link-botao pequeno sso-mais"
            onClick={() => put({ grupos: [...s.grupos, { grupo: '', cargoTimeId: null, setorId: null }] })}
          >
            <Icon name="mais" size={12} />
            {t('settings.sso.groups.add')}
          </button>
        </Recolhivel>
        <ScimRow ws={ws} enabled={s.scim} onChange={(v) => put({ scim: v })} />
      </div>
    </>
  )
}
