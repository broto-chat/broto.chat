import type { SsoSettings } from '@broto/types'
import { screenLocale } from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { recarrega, useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { useQuandoMuda } from '../../ganchos/quandoMuda'
import { Botao, Interruptor } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { Linha } from '../../primitivas/Linha'
import { TopoAjustes } from './TopoAjustes'

export function SsoSecao() {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const [info, setInfo] = useState<{ segredoGuardado: boolean; volta: string; entrar: string } | null>(null)
  const [rascunho, setRascunho] = useState<SsoSettings | null>(null)
  const [segredo, setSegredo] = useState('')
  const [dominio, setDominio] = useState('')
  const [teste, setTeste] = useState<{ ok: boolean; texto: string } | null>(null)
  const [erro, setErro] = useState('')
  const [salvo, setSalvo] = useState(false)
  const pode = painel?.permissoes.includes('workspace.ajustes') ?? false
  const ws = painel?.workspace.id ?? ''

  useCarrega(() => {
    if (!pode || !ws) return
    api
      .sso(ws)
      .then(setInfo)
      .catch(() => {})
  }, [pode, ws])
  const ssoSalvo = painel?.workspace.ajustes.sso
  useQuandoMuda([JSON.stringify(ssoSalvo)], () => {
    if (ssoSalvo) setRascunho(ssoSalvo)
  })

  if (!painel || !rascunho) return null
  if (!pode)
    return (
      <>
        <TopoAjustes titulo={t('settings.sso.title')} texto={t('settings.sso.hint')} />
        <section className="grupo-ajustes">
          <h3>{t('settings.sso.domains.title')}</h3>
          <p className="discreto">
            {rascunho.ativo
              ? t('settings.sso.on', { dominios: rascunho.dominios.join(', ') })
              : t('settings.sso.off')}
          </p>
        </section>
      </>
    )
  const s = rascunho
  const poe = (d: Partial<SsoSettings>) => {
    setSalvo(false)
    setRascunho({ ...s, ...d })
  }
  const saml = s.protocolo === 'saml'
  const pronto = Boolean(
    s.dominios.length && (saml ? s.saml.entrada && s.saml.certificado : s.emissor && s.clienteId),
  )
  const base = info?.volta.replace(/\/volta$/, '') ?? ''
  const salva = async () => {
    setErro('')
    try {
      if (segredo) {
        const r = await api.ssoSegredo(ws, segredo)
        setInfo((i) => (i ? { ...i, segredoGuardado: r.segredoGuardado } : i))
        setSegredo('')
      }
      await api.ajusta(ws, { ajustes: { sso: s } })
      await recarrega()
      setSalvo(true)
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const testa = async () => {
    setTeste(null)
    try {
      const r = await api.ssoTesta(ws, s.emissor)
      setTeste(
        r.ok
          ? { ok: true, texto: t('settings.sso.found', { emissor: r.emissor ?? '' }) }
          : { ok: false, texto: r.erro ?? t('settings.sso.failedTest') },
      )
    } catch (x) {
      setTeste({ ok: false, texto: (x as Error).message })
    }
  }
  const poeDominio = () => {
    const d = dominio.trim().toLowerCase().replace(/^@/, '')
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) || s.dominios.includes(d)) return
    poe({ dominios: [...s.dominios, d] })
    setDominio('')
  }

  return (
    <>
      <TopoAjustes titulo={t('settings.sso.title')} texto={t('settings.sso.hint')} />
      <section className="grupo-ajustes">
        <div className="linha">
          <h3>{t('settings.sso.domains.title')}</h3>
          <span className="espaco" />
          <Interruptor
            rotulo={t('settings.sso.toggle')}
            ligado={s.ativo}
            muda={(v) =>
              v && !pronto
                ? setErro(saml ? t('settings.sso.missing.saml') : t('settings.sso.missing.oidc'))
                : poe({ ativo: v })
            }
          />
        </div>
        <div className="lista-ajustes">
          <Linha titulo={t('settings.sso.protocol')} texto={t('settings.sso.protocol.hint')}>
            <Escolha<'oidc' | 'saml'>
              rotulo={t('settings.sso.protocol')}
              valor={s.protocolo}
              muda={(v) => poe({ protocolo: v })}
              opcoes={[
                { valor: 'oidc', rotulo: 'OIDC', sub: t('settings.sso.protocol.oidcHint') },
                { valor: 'saml', rotulo: 'SAML 2.0', sub: t('settings.sso.protocol.samlHint') },
              ]}
            />
          </Linha>
          {saml ? (
            <>
              <Linha titulo={t('settings.sso.saml.entry.title')} texto={t('settings.sso.saml.entry.hint')}>
                <input
                  value={s.saml.entrada}
                  onChange={(e) => poe({ saml: { ...s.saml, entrada: e.target.value.trim() } })}
                  placeholder={t('settings.sso.saml.entry.placeholder')}
                  aria-label={t('settings.sso.saml.entry.label')}
                />
              </Linha>
              <Linha titulo={t('settings.sso.saml.issuer.title')} texto={t('settings.sso.saml.issuer.hint')}>
                <input
                  value={s.saml.emissor}
                  onChange={(e) => poe({ saml: { ...s.saml, emissor: e.target.value.trim() } })}
                  placeholder={t('settings.example.samlIssuer')}
                  aria-label={t('settings.sso.saml.issuer.label')}
                />
              </Linha>
              <Linha titulo={t('settings.sso.saml.cert.title')} texto={t('settings.sso.saml.cert.hint')}>
                <textarea
                  className="sso-certificado"
                  rows={4}
                  value={s.saml.certificado}
                  onChange={(e) => poe({ saml: { ...s.saml, certificado: e.target.value.trim() } })}
                  placeholder={t('settings.example.pem')}
                  aria-label={t('settings.sso.saml.cert.title')}
                />
              </Linha>
              {base && (
                <Linha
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
                </Linha>
              )}
            </>
          ) : (
            <>
              <Linha titulo={t('settings.sso.oidc.issuer.title')} texto={t('settings.sso.oidc.issuer.hint')}>
                <div className="linha sso-campo">
                  <input
                    value={s.emissor}
                    onChange={(e) => poe({ emissor: e.target.value.trim() })}
                    placeholder={t('settings.example.oidcIssuer')}
                    aria-label={t('settings.sso.oidc.issuer.label')}
                  />
                  <Botao pequeno tipo="secundario" disabled={!s.emissor} onClick={testa}>
                    {t('settings.sso.test')}
                  </Botao>
                </div>
                {teste && (
                  <p className={`pequeno ${teste.ok ? 'papel-texto-pronto' : 'erro-texto'}`}>
                    <Icone nome={teste.ok ? 'ok' : 'aviso'} tamanho={12} /> {teste.texto}
                  </p>
                )}
              </Linha>
              <Linha titulo={t('settings.sso.oidc.client.title')} texto={t('settings.sso.oidc.client.hint')}>
                <input
                  value={s.clienteId}
                  onChange={(e) => poe({ clienteId: e.target.value.trim() })}
                  aria-label={t('settings.sso.oidc.client.title')}
                />
              </Linha>
              <Linha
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
                  value={segredo}
                  onChange={(e) => {
                    setSalvo(false)
                    setSegredo(e.target.value)
                  }}
                  placeholder={info?.segredoGuardado ? '••••••••' : t('settings.sso.oidc.secret.placeholder')}
                  aria-label={t('settings.sso.oidc.secret.title')}
                />
              </Linha>
              {info && (
                <Linha
                  titulo={t('settings.sso.oidc.return.title')}
                  texto={t('settings.sso.oidc.return.hint')}
                >
                  <code className="sso-url">{info.volta}</code>
                </Linha>
              )}
            </>
          )}
          <Linha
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
                    onClick={() => poe({ dominios: s.dominios.filter((x) => x !== d) })}
                  >
                    <Icone nome="x" tamanho={11} />
                  </button>
                </span>
              ))}
              <input
                value={dominio}
                onChange={(e) => setDominio(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    poeDominio()
                  }
                }}
                onBlur={poeDominio}
                placeholder={t('settings.sso.domains.placeholder')}
                aria-label={t('settings.sso.domains.new')}
              />
            </div>
          </Linha>
        </div>
      </section>

      <section className="grupo-ajustes">
        <h3>{t('settings.sso.who.title')}</h3>
        <div className="lista-ajustes">
          <Linha titulo={t('settings.sso.only.title')} texto={t('settings.sso.only.hint')}>
            <Interruptor
              rotulo={t('settings.sso.only.label')}
              ligado={s.exigir}
              muda={(v) => poe({ exigir: v })}
            />
          </Linha>
          <Linha titulo={t('settings.sso.auto.title')} texto={t('settings.sso.auto.hint')}>
            <Interruptor
              rotulo={t('settings.sso.auto.title')}
              ligado={s.provisionar}
              muda={(v) => poe({ provisionar: v })}
            />
          </Linha>
          <Linha titulo={t('settings.sso.role.title')} texto={t('settings.sso.role.hint')}>
            <Escolha<'admin' | 'member'>
              rotulo={t('settings.sso.role.title')}
              valor={s.cargoPadrao}
              muda={(v) => poe({ cargoPadrao: v })}
              opcoes={[
                { valor: 'member', rotulo: t('settings.sso.role.member') },
                { valor: 'admin', rotulo: t('settings.sso.role.admin') },
              ]}
            />
          </Linha>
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
                  poe({ grupos: s.grupos.map((x, j) => (j === i ? { ...x, grupo: e.target.value } : x)) })
                }
                placeholder={t('settings.sso.groups.placeholder')}
                aria-label={t('settings.sso.groups.label')}
              />
              <Escolha
                rotulo={t('settings.sso.groups.role')}
                tamanho="p"
                valor={g.cargoTimeId ?? ''}
                muda={(v) =>
                  poe({ grupos: s.grupos.map((x, j) => (j === i ? { ...x, cargoTimeId: v || null } : x)) })
                }
                opcoes={[
                  { valor: '', rotulo: t('settings.sso.groups.noRole') },
                  ...painel.cargosTime.map((c) => ({ valor: c.id, rotulo: c.nome })),
                ]}
              />
              <Escolha
                rotulo={t('settings.sso.groups.sector')}
                tamanho="p"
                valor={g.setorId ?? ''}
                muda={(v) =>
                  poe({ grupos: s.grupos.map((x, j) => (j === i ? { ...x, setorId: v || null } : x)) })
                }
                opcoes={[
                  { valor: '', rotulo: t('settings.sso.groups.noSector') },
                  ...painel.setores.map((x) => ({ valor: x.id, rotulo: x.nome })),
                ]}
              />
              <button
                type="button"
                className="botao-icone"
                aria-label={t('settings.sso.groups.remove')}
                onClick={() => poe({ grupos: s.grupos.filter((_, j) => j !== i) })}
              >
                <Icone nome="x" tamanho={13} />
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="link-botao pequeno sso-mais"
          onClick={() => poe({ grupos: [...s.grupos, { grupo: '', cargoTimeId: null, setorId: null }] })}
        >
          <Icone nome="mais" tamanho={12} />
          {t('settings.sso.groups.add')}
        </button>
      </section>

      <ScimSecao ws={ws} ligado={s.scim} muda={(v) => poe({ scim: v })} />

      <div className="linha sso-rodape">
        {erro && <span className="erro-texto">{erro}</span>}
        {salvo && <span className="papel-texto-pronto pequeno">{t('settings.sso.saved')}</span>}
        <span className="espaco" />
        <Botao tipo="principal" onClick={salva} disabled={s.grupos.some((g) => !g.grupo.trim())}>
          {t('settings.sso.save')}
        </Botao>
      </div>
    </>
  )
}

function ScimSecao({ ws, ligado, muda }: { ws: string; ligado: boolean; muda: (v: boolean) => void }) {
  const { t } = useT()
  const [info, setInfo] = useState<Awaited<ReturnType<typeof api.scim>> | null>(null)
  const [novo, setNovo] = useState('')
  const [copiado, setCopiado] = useState(false)
  const [revogar, setRevogar] = useState(false)
  const carrega = () =>
    api
      .scim(ws)
      .then(setInfo)
      .catch(() => {})
  useCarrega(carrega, [ws])
  const quando = (ms: number) =>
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
          <Linha titulo={t('settings.scim.address.title')} texto={t('settings.scim.address.hint')}>
            <code className="sso-url">{info.url}</code>
          </Linha>
        )}
        <Linha
          titulo={t('settings.scim.token.title')}
          texto={
            info?.token
              ? t('settings.scim.token.created', { quando: quando(info.token.criadoEm) }) +
                (info.token.usadoEm
                  ? t('settings.scim.token.used', { quando: quando(info.token.usadoEm) })
                  : t('settings.scim.token.unused'))
              : t('settings.scim.token.none')
          }
        >
          <div className="linha">
            <Botao
              pequeno
              tipo="secundario"
              onClick={async () => {
                const r = await api.scimToken(ws)
                setNovo(r.token)
                setCopiado(false)
                carrega()
              }}
            >
              {info?.token ? t('settings.scim.token.another') : t('settings.scim.token.generate')}
            </Botao>
            {info?.token && (
              <Botao
                pequeno
                tipo="fantasma"
                className={revogar ? 'perigo' : ''}
                onClick={async () => {
                  if (!revogar) {
                    setRevogar(true)
                    setTimeout(() => setRevogar(false), 3000)
                    return
                  }
                  await api.scimRevoga(ws)
                  setNovo('')
                  setRevogar(false)
                  carrega()
                }}
              >
                {revogar ? t('settings.scim.token.revokeAgain') : t('settings.scim.token.revoke')}
              </Botao>
            )}
          </div>
        </Linha>
        {novo && (
          <output className="scim-token">
            <p className="pequeno">
              <Icone nome="aviso" tamanho={12} /> {t('settings.scim.token.copyNow')}
            </p>
            <div className="linha">
              <code className="sso-url">{novo}</code>
              <Botao
                pequeno
                tipo="secundario"
                icone={copiado ? 'ok' : 'copiar'}
                onClick={async () => {
                  await navigator.clipboard?.writeText(novo).catch(() => {})
                  setCopiado(true)
                }}
              >
                {copiado ? t('settings.scim.copied') : t('settings.scim.copy')}
              </Botao>
            </div>
          </output>
        )}
      </div>
    </section>
  )
}
