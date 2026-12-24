import { type Invite, type Role, SCOPES, type Scope } from '@broto/types'
import { useState } from 'react'
import { api, type Membro } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { fechaWorkspace, recarrega, useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { avisa } from '../../primitivas/Avisos'
import { Botao, Etiqueta, quando, Segmentado } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { Linha } from '../../primitivas/Linha'
import { Confirma, Modal } from '../../primitivas/Modal'
import { AbasDePessoas } from './AbasDePessoas'
import { AvatarPessoa } from './Conta'
import { TopoAjustes } from './TopoAjustes'

export const CARGOS: Record<Role, Chave> = {
  owner: 'settings.roles.owner.name',
  admin: 'settings.roles.admin.name',
  member: 'settings.people.role.member',
}

export function PessoasSecao({ aba = 'pessoas' }: { aba?: 'pessoas' | 'convites' }) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const eu = useEstado((e) => e.conta?.pessoa)
  const [dados, setDados] = useState<{ membros: Membro[]; convites: Invite[]; email: boolean } | null>(null)
  const [email, setEmail] = useState('')
  const [cargo, setCargo] = useState<'member' | 'admin'>('member')
  const [link, setLink] = useState<{ link: string; enviado: boolean; email: string } | null>(null)
  const [erro, setErro] = useState('')
  const [tirar, setTirar] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)
  const [busca, setBusca] = useState('')
  const [visao, setVisao] = useState<Membro | null>(null)
  const carrega = () =>
    api
      .pessoas(ws)
      .then(setDados)
      .catch(() => {})
  useCarrega(carrega, [ws])
  if (!painel || !dados || !eu) return null
  const meuCargo = painel.cargo
  const pode = meuCargo !== 'member'
  const convida = async (e: React.FormEvent) => {
    e.preventDefault()
    setErro('')
    const emails = [...new Set(email.split(/[\s,;]+/).filter(Boolean))]
    if (emails.length === 1) {
      try {
        const r = await api.convida(ws, emails[0] as string, cargo)
        setLink({ link: r.link, enviado: r.enviado, email: r.convite.email })
        setEmail('')
        carrega()
      } catch (x) {
        setErro((x as Error).message)
      }
      return
    }
    setLink(null)
    const falhas: string[] = []
    for (const e of emails)
      await api.convida(ws, e, cargo).catch((x) => falhas.push(`${e}: ${(x as Error).message}`))
    const foram = emails.length - falhas.length
    if (foram) avisa(plural('settings.people.invitesSent', foram))
    setErro(falhas.join(' · '))
    setEmail(falhas.map((f) => f.split(':')[0]).join(', '))
    carrega()
  }
  return (
    <>
      <TopoAjustes titulo={t('settings.nav.people')} texto={t('settings.people.intro')}>
        {pode && aba === 'pessoas' && (
          <Botao tipo="principal" onClick={() => vai(`/w/${ws}/ajustes/pessoas/convites`)}>
            {t('settings.people.invite.button')}
          </Botao>
        )}
      </TopoAjustes>
      <AbasDePessoas atual={aba} convites={dados.convites.length} />
      {pode && aba === 'convites' && (
        <section className="grupo-ajustes">
          <h3>{t('settings.people.invite.title')}</h3>
          <form className="linha convite-form" onSubmit={convida}>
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
              <Escolha<'member' | 'admin'>
                rotulo={t('settings.people.invite.role')}
                valor={cargo}
                opcoes={[
                  {
                    valor: 'member',
                    rotulo: t(CARGOS.member),
                    sub: t('settings.people.invite.memberHint'),
                  },
                  {
                    valor: 'admin',
                    rotulo: t(CARGOS.admin),
                    sub: t('settings.people.invite.adminHint'),
                  },
                ]}
                muda={setCargo}
              />
            </div>
            <Botao tipo="principal" pequeno type="submit" disabled={!email.trim()}>
              {t('settings.people.invite.button')}
            </Botao>
          </form>
          {erro && <p className="erro-texto pequeno">{erro}</p>}
          {link && (
            <output className="token-novo">
              <p>
                {link.enviado
                  ? t('settings.people.invite.sent', { email: link.email })
                  : t('settings.people.invite.noEmail', { email: link.email })}
              </p>
              <code>{link.link}</code>
              <Botao
                pequeno
                tipo="secundario"
                icone={copiado ? 'ok' : 'copiar'}
                onClick={() =>
                  navigator.clipboard?.writeText(link.link).then(() => {
                    setCopiado(true)
                    setTimeout(() => setCopiado(false), 1400)
                  })
                }
              >
                {copiado ? t('settings.people.copied') : t('settings.people.copy')}
              </Botao>
            </output>
          )}
          <p className="discreto pequeno">{t('settings.people.invite.roles')}</p>
        </section>
      )}
      {aba === 'pessoas' && erro && <p className="erro-texto pequeno">{erro}</p>}
      {aba === 'pessoas' && (
        <section className="grupo-ajustes">
          <div className="linha">
            <h3>{t('settings.people.team', { n: dados.membros.length })}</h3>
            <span className="espaco" />
            {dados.membros.length > 6 && (
              <input
                type="search"
                className="busca-pessoas"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder={t('settings.people.search.placeholder')}
                aria-label={t('settings.people.search.label')}
              />
            )}
          </div>
          <div className="lista-ajustes">
            {dados.membros
              .filter(
                (m) =>
                  !busca.trim() || `${m.nome} ${m.email}`.toLowerCase().includes(busca.trim().toLowerCase()),
              )
              .map((m) => {
                const souEu = m.id === eu.id
                return (
                  <div key={m.id} className="linha-ajuste linha-pessoa">
                    <AvatarPessoa nome={m.nome} foto={souEu ? eu.foto : null} />
                    <div className="item-textos">
                      <span className="item-nome">
                        {m.nome} {souEu && <span className="discreto">{t('settings.people.you')}</span>}
                      </span>
                      <span className="item-sub">{m.email}</span>
                    </div>
                    <button
                      type="button"
                      className="visao-pessoa"
                      disabled={!painel.permissoes.includes('pessoas.gerenciar')}
                      title={t('settings.people.seesTitle')}
                      onClick={() => setVisao(m)}
                    >
                      <Icone nome="olho" tamanho={13} />
                      {textoVisao(t, m, painel.workspace.ajustes.visibilidade, painel.setores)}
                    </button>
                    {meuCargo === 'owner' && !souEu ? (
                      <Escolha<Role>
                        rotulo={t('settings.people.roleOf', { nome: m.nome })}
                        tamanho="p"
                        valor={m.cargo}
                        opcoes={(Object.entries(CARGOS) as [Role, Chave][]).map(([k, v]) => ({
                          valor: k,
                          rotulo: t(v),
                        }))}
                        muda={async (v) => {
                          setErro('')
                          try {
                            await api.mudaCargo(ws, m.id, v)
                            carrega()
                          } catch (x) {
                            setErro((x as Error).message)
                          }
                        }}
                      />
                    ) : (
                      <Etiqueta papel={m.cargo === 'owner' ? 'ia' : 'neutro'}>{t(CARGOS[m.cargo])}</Etiqueta>
                    )}
                    {(souEu || (pode && m.cargo !== 'owner') || meuCargo === 'owner') && (
                      <button
                        type="button"
                        className="botao-icone"
                        aria-label={
                          souEu ? t('settings.people.leave') : t('settings.people.remove', { nome: m.nome })
                        }
                        title={souEu ? t('settings.people.leave') : t('settings.people.removeShort')}
                        onClick={() => setTirar(m.id)}
                      >
                        <Icone nome={souEu ? 'sair' : 'x'} tamanho={15} />
                      </button>
                    )}
                  </div>
                )
              })}
          </div>
        </section>
      )}
      {aba === 'pessoas' && (
        <section className="grupo-ajustes">
          <div className="lista-ajustes">
            <Linha titulo={t('settings.people.sees.title')} texto={t('settings.people.sees.hint')}>
              <Segmentado
                rotulo={t('settings.people.sees.label')}
                valor={painel.workspace.ajustes.visibilidade}
                desligado={!painel.permissoes.includes('workspace.ajustes')}
                muda={async (v) => {
                  setErro('')
                  try {
                    await api.ajusta(ws, { ajustes: { visibilidade: v } })
                    await recarrega()
                  } catch (x) {
                    setErro((x as Error).message)
                  }
                }}
                opcoes={SCOPES.map((e) => ({ valor: e.id, texto: e.nome }))}
              />
            </Linha>
          </div>
        </section>
      )}
      {visao && (
        <VisaoPessoa
          membro={visao}
          fecha={() => {
            setVisao(null)
            carrega()
          }}
        />
      )}
      {pode && aba === 'convites' && dados.convites.length > 0 && (
        <section className="grupo-ajustes">
          <h3>{t('settings.people.open.title')}</h3>
          <div className="lista-ajustes">
            {dados.convites.map((c) => (
              <div key={c.id} className="linha-ajuste">
                <Icone nome="envelope" tamanho={18} />
                <div className="item-textos">
                  <span className="item-nome">{c.email}</span>
                  <span className="item-sub">
                    {t('settings.people.open.invited', {
                      cargo: t(CARGOS[c.cargo]),
                      quando: quando(c.criadoEm),
                    })}
                  </span>
                </div>
                <Botao
                  pequeno
                  tipo="fantasma"
                  onClick={() =>
                    navigator.clipboard?.writeText(`${location.origin}/convite/${c.token}`).then(
                      () => avisa(t('settings.people.open.copied')),
                      () => avisa(t('settings.people.open.copyFailed'), { erro: true }),
                    )
                  }
                >
                  {t('settings.people.open.copy')}
                </Botao>
                <Botao
                  pequeno
                  tipo="fantasma"
                  onClick={async () => {
                    try {
                      await api.cancelaConvite(ws, c.id)
                      avisa(t('settings.people.open.canceled', { email: c.email }))
                      carrega()
                    } catch (x) {
                      avisa((x as Error).message, { erro: true })
                    }
                  }}
                >
                  {t('settings.people.open.cancel')}
                </Botao>
              </div>
            ))}
          </div>
        </section>
      )}
      {tirar &&
        (() => {
          const m = dados.membros.find((x) => x.id === tirar)
          if (!m) return null
          const souEu = m.id === eu.id
          return (
            <Confirma
              titulo={
                souEu
                  ? t('settings.people.leaveTitle', { workspace: painel.workspace.nome })
                  : t('settings.people.removeTitle', { nome: m.nome })
              }
              texto={
                souEu ? t('settings.people.leaveText') : t('settings.people.removeText', { nome: m.nome })
              }
              acao={souEu ? t('settings.people.leave') : t('settings.people.removeShort')}
              fecha={() => setTirar(null)}
              confirma={async () => {
                setErro('')
                try {
                  await api.tiraDoTime(ws, m.id)
                  setTirar(null)
                  if (souEu) {
                    fechaWorkspace()
                    vai('/', true)
                  } else {
                    avisa(t('settings.people.left', { nome: m.nome }))
                    carrega()
                  }
                } catch (x) {
                  setTirar(null)
                  setErro((x as Error).message)
                }
              }}
            />
          )
        })()}
    </>
  )
}

const nomeEscopo = (e: Scope) => SCOPES.find((x) => x.id === e)?.nome ?? e

function textoVisao(
  t: ReturnType<typeof useT>['t'],
  m: Membro,
  padrao: Scope,
  setores: { id: string; nome: string }[],
) {
  if (m.cargo !== 'member') return t('settings.people.view.all')
  const e = m.escopo ?? padrao
  const nomes = m.setores.map((id) => setores.find((s) => s.id === id)?.nome).filter(Boolean)
  if (e === 'setores') return nomes.length ? nomes.join(', ') : t('settings.people.view.yourSectors')
  return m.escopo ? nomeEscopo(e) : t('settings.people.view.default', { escopo: nomeEscopo(e) })
}

function VisaoPessoa({ membro: m, fecha }: { membro: Membro; fecha: () => void }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const [escopo, setEscopo] = useState<Scope | 'padrao'>(m.escopo ?? 'padrao')
  const [setores, setSetores] = useState<string[]>(m.setores)
  const [erro, setErro] = useState('')
  if (!painel) return null
  const salva = async () => {
    setErro('')
    try {
      await api.mudaVisao(ws, m.id, { escopo: escopo === 'padrao' ? null : escopo, setores })
      fecha()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const padrao = painel.workspace.ajustes.visibilidade
  return (
    <Modal
      titulo={t('settings.people.view.title', { nome: m.nome.split(' ')[0] ?? m.nome })}
      texto={m.cargo !== 'member' ? t('settings.people.view.adminHint') : undefined}
      fecha={fecha}
      largura="medio"
      rodape={
        <>
          <Botao tipo="fantasma" onClick={fecha}>
            {t('settings.people.view.cancel')}
          </Botao>
          <Botao tipo="principal" onClick={salva}>
            {t('settings.people.view.save')}
          </Botao>
        </>
      }
    >
      <Escolha<Scope | 'padrao'>
        rotulo={t('settings.people.view.scope')}
        cheia
        valor={escopo}
        muda={setEscopo}
        opcoes={[
          {
            valor: 'padrao',
            rotulo: t('settings.people.view.workspaceDefault', { escopo: nomeEscopo(padrao).toLowerCase() }),
          },
          ...SCOPES.map((e) => ({ valor: e.id, rotulo: e.nome, sub: e.descricao })),
        ]}
      />
      <p className="secao-titulo">{t('settings.people.view.sectors')}</p>
      {painel.setores.length === 0 ? (
        <p className="discreto pequeno">{t('settings.people.view.noSectors')}</p>
      ) : (
        <div className="filtros">
          {painel.setores.map((s) => {
            const tem = setores.includes(s.id)
            return (
              <button
                key={s.id}
                type="button"
                className={`pilula ${tem ? 'sel' : ''}`}
                aria-pressed={tem}
                onClick={() => setSetores(tem ? setores.filter((x) => x !== s.id) : [...setores, s.id])}
              >
                {tem && <Icone nome="ok" tamanho={12} />} {s.nome}
              </button>
            )
          })}
        </div>
      )}
      {erro && <p className="erro-texto">{erro}</p>}
    </Modal>
  )
}
