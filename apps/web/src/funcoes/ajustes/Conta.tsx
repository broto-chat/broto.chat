import { LANGUAGES, type Preferences, type WorkspaceLanguage } from '@broto/types'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { fechaWorkspace, muda, mudaPrefs, useEstado } from '../../cliente/store'
import { FUNDOS, type Fundo } from '../../comum/fundoConversa'
import { type Chave, useT } from '../../comum/i18n'
import { useFundos } from '../../comum/useFundos'
import { useCarrega } from '../../ganchos/carga'
import { Botao, Etiqueta, Interruptor, iniciais, Segmentado } from '../../primitivas/base'
import { Escolha, HoraEscolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import {
  codigoDoPerfil,
  EscolheIcone,
  IconePerfil,
  lePerfil,
  PERFIL_PADRAO,
} from '../../primitivas/IconePerfil'
import { Linha } from '../../primitivas/Linha'
import { rotuloAtalho } from '../../primitivas/Menu'
import { salvaTema, type Tema, temaSalvo } from '../../primitivas/tema'
import { AvisosNavegador } from './AvisosNavegador'
import { CARGOS } from './PessoasSecao'
import { DoisFatores, Senha, Sessoes } from './SegurancaSecao'
import { TopoAjustes } from './TopoAjustes'

export function AvatarPessoa({
  nome,
  foto,
  tamanho = 36,
}: {
  nome: string
  foto?: string | null
  tamanho?: number
}) {
  const perfil = lePerfil(foto)
  if (perfil)
    return (
      <span className="avatar-pessoa" style={{ width: tamanho, height: tamanho }}>
        <IconePerfil {...perfil} tamanho={tamanho} />
      </span>
    )
  return foto ? (
    <img className="avatar-pessoa foto" src={foto} alt="" width={tamanho} height={tamanho} />
  ) : (
    <span className="avatar-pessoa" style={{ width: tamanho, height: tamanho }}>
      {iniciais(nome)}
    </span>
  )
}

export async function fotoPequena(f: File, lado = 160, tipo: 'image/jpeg' | 'image/png' = 'image/jpeg') {
  const url = URL.createObjectURL(f)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const c = document.createElement('canvas')
    c.width = lado
    c.height = lado
    const ctx = c.getContext('2d')
    if (!ctx) throw new Error('sem canvas')
    const menor = Math.min(img.width, img.height)
    ctx.drawImage(img, (img.width - menor) / 2, (img.height - menor) / 2, menor, menor, 0, 0, lado, lado)
    return c.toDataURL(tipo, 0.85)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export const atualizaPessoa = (p: Awaited<ReturnType<typeof api.mudaConta>>) =>
  muda((e) => ({ conta: e.conta ? { ...e.conta, pessoa: p } : e.conta }))

export function AparenciaSecao() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const pessoa = useEstado((e) => e.conta?.pessoa)
  const [tema, setTema] = useState<Tema>(temaSalvo())
  const [fundos, guardaFundos] = useFundos(ws)
  const [erro, setErro] = useState('')
  if (!pessoa) return null
  const salva = async (d: Parameters<typeof api.mudaConta>[0]) => {
    setErro('')
    try {
      atualizaPessoa(await api.mudaConta(d))
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  return (
    <>
      <TopoAjustes titulo={t('settings.appearance.title')} texto={t('settings.appearance.intro')} />
      {erro && <p className="erro-texto">{erro}</p>}
      <section className="grupo-ajustes">
        <h3>{t('settings.appearance.section')}</h3>
        <div className="lista-ajustes">
          <Linha titulo={t('settings.theme.title')} texto={t('settings.theme.hint')}>
            <Segmentado<Tema>
              rotulo={t('settings.theme.title')}
              valor={tema}
              opcoes={[
                { valor: 'sistema', texto: t('settings.theme.system') },
                { valor: 'escuro', texto: t('settings.theme.dark') },
                { valor: 'claro', texto: t('settings.theme.light') },
              ]}
              muda={(v) => {
                setTema(v)
                salvaTema(v)
              }}
            />
          </Linha>
          <Linha titulo={t('settings.background.title')} texto={t('settings.background.hint')}>
            <div className="fundos-ajustes" role="radiogroup" aria-label={t('settings.background.title')}>
              {FUNDOS.map((f) => (
                // biome-ignore lint/a11y/useSemanticElements: our own swatch; the native radio does not show the background
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={fundos.todas === f.id}
                  className={fundos.todas === f.id ? 'marcada' : ''}
                  onClick={() => guardaFundos({ ...fundos, todas: f.id })}
                >
                  <span className="fundo-conversa amostra" data-fundo={f.id} />
                  <span>{t(NOME_DO_FUNDO[f.id])}</span>
                </button>
              ))}
            </div>
          </Linha>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.appearance.conversation')}</h3>
        <div className="lista-ajustes">
          <Linha titulo={t('settings.language.title')} texto={t('settings.language.hint')}>
            <Escolha<WorkspaceLanguage>
              rotulo={t('settings.language.title')}
              valor={pessoa.idioma ?? 'pt-BR'}
              opcoes={(Object.entries(LANGUAGES) as [WorkspaceLanguage, string][]).map(([k, v]) => ({
                valor: k,
                rotulo: v,
              }))}
              muda={(v) => salva({ idioma: v })}
            />
          </Linha>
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
            <kbd>{rotuloAtalho('⌘/')}</kbd>
            <Icone nome="direita" tamanho={14} />
          </button>
        </div>
      </section>
    </>
  )
}

export function ContaSecao() {
  const { t } = useT()
  const pessoa = useEstado((e) => e.conta?.pessoa)
  const [nome, setNome] = useState(pessoa?.nome ?? '')
  const [erro, setErro] = useState('')
  const [versaoSessoes, setVersaoSessoes] = useState(0)
  const [escolhendo, setEscolhendo] = useState(false)
  const [editando, setEditando] = useState(false)
  if (!pessoa) return null
  const salva = async (d: Parameters<typeof api.mudaConta>[0]) => {
    setErro('')
    try {
      atualizaPessoa(await api.mudaConta(d))
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  return (
    <>
      <TopoAjustes titulo={t('settings.account.title')} texto={t('settings.account.intro')} />
      {erro && <p className="erro-texto">{erro}</p>}
      <section className="grupo-ajustes">
        <h3>{t('settings.account.profile')}</h3>
        <div className="lista-ajustes">
          <div className="linha-ajuste cartao-perfil">
            <AvatarPessoa nome={pessoa.nome} foto={pessoa.foto} tamanho={40} />
            <div className="item-textos">
              <span className="item-nome">{pessoa.nome}</span>
              <span className="item-sub">{pessoa.email}</span>
            </div>
            <Botao pequeno aria-expanded={editando} onClick={() => setEditando((v) => !v)}>
              {editando ? t('settings.account.done') : t('settings.account.edit')}
            </Botao>
          </div>
          {editando && (
            <>
              <Linha titulo={t('settings.account.photo.title')} texto={t('settings.account.photo.hint')}>
                <span className="linha">
                  <AvatarPessoa
                    nome={pessoa.nome}
                    foto={pessoa.foto ?? codigoDoPerfil(PERFIL_PADRAO)}
                    tamanho={40}
                  />
                  <Botao pequeno onClick={() => setEscolhendo(true)}>
                    {t('settings.account.icon')}
                  </Botao>
                  <label className="botao botao-secundario botao-p arquivo-escolhe">
                    {t('settings.account.photo')}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={async (e) => {
                        const f = e.target.files?.[0]
                        e.target.value = ''
                        if (f) salva({ foto: await fotoPequena(f) })
                      }}
                    />
                  </label>
                  {pessoa.foto && (
                    <Botao pequeno tipo="fantasma" onClick={() => salva({ foto: null })}>
                      {t('settings.account.remove')}
                    </Botao>
                  )}
                </span>
              </Linha>
              {escolhendo && (
                <EscolheIcone
                  titulo={t('settings.account.iconTitle')}
                  atual={lePerfil(pessoa.foto) ?? PERFIL_PADRAO}
                  fecha={() => setEscolhendo(false)}
                  salva={(p) => {
                    setEscolhendo(false)
                    salva({ foto: codigoDoPerfil(p) })
                  }}
                />
              )}
              <Linha titulo={t('settings.account.name')}>
                <form
                  className="linha"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (nome.trim()) salva({ nome: nome.trim() })
                  }}
                >
                  <input
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    aria-label={t('settings.account.nameLabel')}
                    maxLength={80}
                  />
                  {nome.trim() !== pessoa.nome && (
                    <Botao pequeno type="submit">
                      {t('settings.account.save')}
                    </Botao>
                  )}
                </form>
              </Linha>
              <Linha titulo={t('settings.account.email.title')} texto={t('settings.account.email.hint')}>
                <span className="discreto">{pessoa.email}</span>
              </Linha>
            </>
          )}
        </div>
      </section>
      <Senha aoTrocar={() => setVersaoSessoes((v) => v + 1)}>
        <DoisFatores />
      </Senha>
      <Sessoes key={versaoSessoes} />
    </>
  )
}

const NOME_DO_FUNDO: Record<Fundo, Chave> = {
  nenhum: 'chat.background.none',
  pontos: 'chat.background.dots',
  brotos: 'chat.background.sprouts',
  ceu: 'chat.background.sky',
  cor: 'chat.background.color',
}

const TIPOS_AVISO: [keyof Preferences['notificacoes']['tipos'], Chave, Chave][] = [
  ['aprovacoes', 'settings.notifications.type.approvals', 'settings.notifications.type.approvalsHint'],
  ['mencoes', 'settings.notifications.type.mentions', 'settings.notifications.type.mentionsHint'],
  ['falhas', 'settings.notifications.type.failures', 'settings.notifications.type.failuresHint'],
  ['entregas', 'settings.notifications.type.deliveries', 'settings.notifications.type.deliveriesHint'],
]

export function NotificacoesSecao() {
  const { t } = useT()
  const prefs = useEstado((e) => e.prefs)
  const [email, setEmail] = useState<boolean | null>(null)
  const ws = useEstado((e) => e.ws) as string
  useCarrega(
    () =>
      api
        .pessoas(ws)
        .then((p) => setEmail(p.email))
        .catch(() => setEmail(false)),
    [ws],
  )
  if (!prefs) return null
  const n = prefs.notificacoes
  const mudaN = (f: (x: Preferences['notificacoes']) => Preferences['notificacoes']) =>
    mudaPrefs((p) => ({ ...p, notificacoes: f(p.notificacoes) }))
  return (
    <>
      <TopoAjustes titulo={t('settings.notifications.title')} texto={t('settings.notifications.intro')} />
      <AvisosNavegador />
      <section className="grupo-ajustes">
        <h3>{t('settings.notifications.where')}</h3>
        <div className="lista-ajustes">
          <Linha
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
              muda={(v) => mudaN((x) => ({ ...x, email: v }))}
            />
          </Linha>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.notifications.what')}</h3>
        <div className="lista-ajustes">
          {TIPOS_AVISO.map(([k, nome, dica]) => (
            <Linha key={k} titulo={t(nome)} texto={t(dica)}>
              <Interruptor
                rotulo={t(nome)}
                ligado={n.tipos[k]}
                muda={(v) => mudaN((x) => ({ ...x, tipos: { ...x.tipos, [k]: v } }))}
              />
            </Linha>
          ))}
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>{t('settings.notifications.quiet.section')}</h3>
        <div className="lista-ajustes">
          <Linha
            titulo={t('settings.notifications.quiet.title')}
            texto={t('settings.notifications.quiet.hint')}
          >
            <Interruptor
              rotulo={t('settings.notifications.quiet.title')}
              ligado={Boolean(n.silencio)}
              muda={(v) => mudaN((x) => ({ ...x, silencio: v ? { de: '22:00', ate: '08:00' } : null }))}
            />
          </Linha>
          {n.silencio && (
            <Linha titulo={t('settings.notifications.quiet.range')}>
              <span className="linha">
                <HoraEscolha
                  rotulo={t('settings.notifications.quiet.start')}
                  valor={n.silencio.de}
                  muda={(de) => mudaN((x) => ({ ...x, silencio: x.silencio ? { ...x.silencio, de } : null }))}
                />
                <span className="discreto">{t('settings.notifications.quiet.until')}</span>
                <HoraEscolha
                  rotulo={t('settings.notifications.quiet.end')}
                  valor={n.silencio.ate}
                  muda={(ate) =>
                    mudaN((x) => ({ ...x, silencio: x.silencio ? { ...x.silencio, ate } : null }))
                  }
                />
              </span>
            </Linha>
          )}
        </div>
        <p className="discreto pequeno">{t('settings.notifications.muted')}</p>
      </section>
    </>
  )
}

export function WorkspaceSecao() {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  const [novo, setNovo] = useState(() => {
    try {
      return new URLSearchParams(location.search).get('novo') === '1'
    } catch {
      return false
    }
  })
  const [nome, setNome] = useState('')
  const [confirma, setConfirma] = useState('')
  const [apagando, setApagando] = useState(false)
  const [erro, setErro] = useState('')
  if (!painel || !conta) return null
  const ws = painel.workspace
  const dono = painel.cargo === 'owner'
  return (
    <>
      {erro && <p className="erro-texto">{erro}</p>}
      <section className="grupo-ajustes">
        <h3>{t('settings.data.mine')}</h3>
        <div className="lista-ajustes">
          {(conta.workspaces ?? []).map((w) => (
            <div key={w.id} className="linha-ajuste">
              <Icone nome="grade" tamanho={18} />
              <div className="item-textos">
                <span className="item-nome">{w.nome}</span>
                <span className="item-sub">{t(CARGOS[w.cargo])}</span>
              </div>
              {w.id === ws.id ? (
                <Etiqueta papel="pronto" icone="ok">
                  {t('settings.data.open')}
                </Etiqueta>
              ) : (
                <Botao pequeno tipo="secundario" onClick={() => vai(`/w/${w.id}`)}>
                  {t('settings.data.openAction')}
                </Botao>
              )}
            </div>
          ))}
          {novo ? (
            <form
              className="linha-ajuste"
              onSubmit={async (e) => {
                e.preventDefault()
                setErro('')
                try {
                  const w = await api.criaWorkspace(nome.trim())
                  const c = await api.conta()
                  muda(() => ({ conta: c }))
                  vai(`/w/${w.id}`)
                } catch (x) {
                  setErro((x as Error).message)
                }
              }}
            >
              <input
                autoFocus
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder={t('settings.data.newName')}
                aria-label={t('settings.data.newLabel')}
                maxLength={80}
              />
              <Botao pequeno tipo="principal" type="submit" disabled={!nome.trim()}>
                {t('settings.data.create')}
              </Botao>
              <Botao pequeno tipo="fantasma" onClick={() => setNovo(false)}>
                {t('settings.data.cancel')}
              </Botao>
            </form>
          ) : (
            <button type="button" className="linha-ajuste linha-acao" onClick={() => setNovo(true)}>
              <Icone nome="mais" tamanho={18} />
              {t('settings.data.new')}
            </button>
          )}
        </div>
      </section>
      {painel.cargo !== 'member' && (
        <section className="grupo-ajustes">
          <h3>{t('settings.data.backup')}</h3>
          <div className="lista-ajustes">
            <Linha titulo={t('settings.data.export.title')} texto={t('settings.data.export.hint')}>
              <a className="botao botao-secundario botao-p" href={api.urlExportar(ws.id)} download>
                <Icone nome="download" tamanho={14} />
                {t('settings.data.download')}
              </a>
            </Linha>
            {dono && (
              <Linha titulo={t('settings.data.errors.title')} texto={t('settings.data.errors.hint')}>
                <a
                  className="botao botao-secundario botao-p"
                  href={api.urlRelatorioErros(ws.id)}
                  download="erros-broto.json"
                >
                  <Icone nome="download" tamanho={14} />
                  {t('settings.data.download')}
                </a>
              </Linha>
            )}
          </div>
        </section>
      )}
      {dono && (
        <section className="grupo-ajustes zona-perigo">
          <h3>{t('settings.data.danger')}</h3>
          <div className="lista-ajustes">
            <Linha
              titulo={t('settings.data.delete.title', { nome: ws.nome })}
              texto={t('settings.data.delete.hint')}
            >
              {!apagando && (
                <Botao pequeno tipo="perigo" onClick={() => setApagando(true)}>
                  {t('settings.data.delete')}
                </Botao>
              )}
            </Linha>
            {apagando && (
              <p className="aviso-linha atencao">
                {t('settings.data.delete.warn')}
                <a href={api.urlExportar(ws.id)} download>
                  {t('settings.data.delete.backupNow')}
                </a>
              </p>
            )}
            {apagando && (
              <form
                className="linha-ajuste form-senha"
                onSubmit={async (e) => {
                  e.preventDefault()
                  setErro('')
                  try {
                    await api.apagaWorkspace(ws.id, confirma)
                    fechaWorkspace()
                    const c = await api.conta()
                    muda(() => ({ conta: c }))
                    vai('/', true)
                  } catch (x) {
                    setErro((x as Error).message)
                  }
                }}
              >
                <input
                  value={confirma}
                  onChange={(e) => setConfirma(e.target.value)}
                  placeholder={t('settings.data.delete.placeholder', { nome: ws.nome })}
                  aria-label={t('settings.data.delete.label')}
                />
                <Botao pequeno tipo="perigo" type="submit" disabled={confirma.trim() !== ws.nome}>
                  {t('settings.data.delete.forever')}
                </Botao>
                <Botao pequeno tipo="fantasma" onClick={() => setApagando(false)}>
                  {t('settings.data.cancel')}
                </Botao>
              </form>
            )}
          </div>
        </section>
      )}
    </>
  )
}
