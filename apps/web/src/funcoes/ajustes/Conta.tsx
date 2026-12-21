import { IDIOMAS, type Idioma, type Preferencias } from '@broto/tipos'
import { useState } from 'react'
import { api } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { fechaWorkspace, muda, mudaPrefs, useEstado } from '../../cliente/store'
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

export function IrParaOCelular() {
  const ws = useEstado((e) => e.ws)
  return (
    <p className="discreto pequeno">
      Para entrar pelo celular, sem digitar senha:{' '}
      <button type="button" className="link-botao" onClick={() => vai(`/w/${ws}/ajustes/onde`)}>
        Onde o broto roda › Celular
      </button>
    </p>
  )
}

export function Aparencia() {
  const [tema, setTema] = useState<Tema>(temaSalvo())
  return (
    <section className="grupo-ajustes">
      <h3>Aparência</h3>
      <div className="lista-ajustes">
        <Linha titulo="Tema" texto="Escuro é o padrão. Vale só para você, neste navegador.">
          <Segmentado<Tema>
            rotulo="Tema"
            valor={tema}
            opcoes={[
              { valor: 'sistema', texto: 'Sistema' },
              { valor: 'escuro', texto: 'Escuro' },
              { valor: 'claro', texto: 'Claro' },
            ]}
            muda={(t) => {
              setTema(t)
              salvaTema(t)
            }}
          />
        </Linha>
      </div>
    </section>
  )
}

export function ContaSecao() {
  const pessoa = useEstado((e) => e.conta?.pessoa)
  const [nome, setNome] = useState(pessoa?.nome ?? '')
  const [erro, setErro] = useState('')
  const [versaoSessoes, setVersaoSessoes] = useState(0)
  const [escolhendo, setEscolhendo] = useState(false)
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
      <header className="ajustes-topo">
        <h2>Sua conta</h2>
      </header>
      {erro && <p className="erro-texto">{erro}</p>}
      <section className="grupo-ajustes">
        <h3>Perfil</h3>
        <div className="lista-ajustes">
          <Linha titulo="Foto" texto="Aparece nas conversas e na auditoria.">
            <span className="linha">
              <AvatarPessoa
                nome={pessoa.nome}
                foto={pessoa.foto ?? codigoDoPerfil(PERFIL_PADRAO)}
                tamanho={40}
              />
              <Botao pequeno onClick={() => setEscolhendo(true)}>
                Ícone
              </Botao>
              <label className="botao botao-secundario botao-p arquivo-escolhe">
                Foto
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
                  Tirar
                </Botao>
              )}
            </span>
          </Linha>
          {escolhendo && (
            <EscolheIcone
              titulo="Ícone do perfil"
              atual={lePerfil(pessoa.foto) ?? PERFIL_PADRAO}
              fecha={() => setEscolhendo(false)}
              salva={(p) => {
                setEscolhendo(false)
                salva({ foto: codigoDoPerfil(p) })
              }}
            />
          )}
          <Linha titulo="Nome">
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
                aria-label="Seu nome"
                maxLength={80}
              />
              {nome.trim() !== pessoa.nome && (
                <Botao pequeno type="submit">
                  Salvar
                </Botao>
              )}
            </form>
          </Linha>
          <Linha titulo="E-mail" texto="É como você entra.">
            <span className="discreto">{pessoa.email}</span>
          </Linha>
          <Linha titulo="Língua dos agentes" texto="Em que língua os agentes de que você cuida respondem.">
            <Escolha<Idioma>
              rotulo="Língua dos agentes"
              valor={pessoa.idioma ?? 'pt-BR'}
              opcoes={(Object.entries(IDIOMAS) as [Idioma, string][]).map(([k, v]) => ({
                valor: k,
                rotulo: v,
              }))}
              muda={(v) => salva({ idioma: v })}
            />
          </Linha>
        </div>
      </section>
      <Senha aoTrocar={() => setVersaoSessoes((v) => v + 1)} />
      <DoisFatores />
      <Sessoes key={versaoSessoes} />
    </>
  )
}

const TIPOS_AVISO: [keyof Preferencias['notificacoes']['tipos'], string, string][] = [
  ['aprovacoes', 'Pedidos de aprovação', 'Um agente pede o seu ok.'],
  ['mencoes', 'Menções', 'Um agente escreve @seu nome.'],
  ['falhas', 'Problemas', 'Um trabalho não deu certo.'],
  ['entregas', 'Entregas', 'Um agente terminou um documento ou arquivo.'],
]

export function NotificacoesSecao() {
  const prefs = useEstado((e) => e.prefs)
  const [email, setEmail] = useState<boolean | null>(null)
  const ws = useEstado((e) => e.ws) as string
  const [permissao, setPermissao] = useState(
    typeof Notification === 'undefined' ? 'indisponivel' : Notification.permission,
  )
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
  const mudaN = (f: (x: Preferencias['notificacoes']) => Preferencias['notificacoes']) =>
    mudaPrefs((p) => ({ ...p, notificacoes: f(p.notificacoes) }))
  return (
    <>
      <TopoAjustes
        titulo="Notificações"
        texto="Receba um aviso quando um agente pedir seu ok ou terminar algo, mesmo com o app fechado."
      />
      <AvisosNavegador />
      <section className="grupo-ajustes">
        <h3>Onde avisar</h3>
        <div className="lista-ajustes">
          <Linha
            titulo="No navegador"
            texto={
              permissao === 'denied'
                ? 'O navegador bloqueou os avisos deste site. Libere nas permissões do site.'
                : permissao === 'indisponivel'
                  ? 'Este navegador não mostra avisos.'
                  : 'Com o broto.chat aberto numa aba, mesmo em segundo plano.'
            }
          >
            <Interruptor
              rotulo="Avisos no navegador"
              ligado={n.navegador && permissao === 'granted'}
              muda={async (v) => {
                if (v && permissao !== 'granted' && typeof Notification !== 'undefined') {
                  const r = await Notification.requestPermission()
                  setPermissao(r)
                  if (r !== 'granted') return
                }
                mudaN((x) => ({ ...x, navegador: v }))
              }}
            />
          </Linha>
          <Linha
            titulo="Por e-mail"
            texto={
              email === false
                ? 'Este servidor ainda não tem e-mail configurado (SMTP_URL). Quem cuida dele liga.'
                : 'No e-mail da sua conta.'
            }
          >
            <Interruptor
              rotulo="Avisos por e-mail"
              ligado={n.email}
              muda={(v) => mudaN((x) => ({ ...x, email: v }))}
            />
          </Linha>
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>O que avisar</h3>
        <div className="lista-ajustes">
          {TIPOS_AVISO.map(([k, t, d]) => (
            <Linha key={k} titulo={t} texto={d}>
              <Interruptor
                rotulo={t}
                ligado={n.tipos[k]}
                muda={(v) => mudaN((x) => ({ ...x, tipos: { ...x.tipos, [k]: v } }))}
              />
            </Linha>
          ))}
        </div>
      </section>
      <section className="grupo-ajustes">
        <h3>Silêncio</h3>
        <div className="lista-ajustes">
          <Linha titulo="Horário de silêncio" texto="Nada de aviso nesse horário (no fuso do workspace).">
            <Interruptor
              rotulo="Horário de silêncio"
              ligado={Boolean(n.silencio)}
              muda={(v) => mudaN((x) => ({ ...x, silencio: v ? { de: '22:00', ate: '08:00' } : null }))}
            />
          </Linha>
          {n.silencio && (
            <Linha titulo="De … até">
              <span className="linha">
                <HoraEscolha
                  rotulo="Começo do silêncio"
                  valor={n.silencio.de}
                  muda={(de) => mudaN((x) => ({ ...x, silencio: x.silencio ? { ...x.silencio, de } : null }))}
                />
                <span className="discreto">até</span>
                <HoraEscolha
                  rotulo="Fim do silêncio"
                  valor={n.silencio.ate}
                  muda={(ate) =>
                    mudaN((x) => ({ ...x, silencio: x.silencio ? { ...x.silencio, ate } : null }))
                  }
                />
              </span>
            </Linha>
          )}
        </div>
        <p className="discreto pequeno">
          Conversas silenciadas (no ⋯ de cada conversa) nunca avisam e não contam como não lidas.
        </p>
      </section>
    </>
  )
}

export function WorkspaceSecao() {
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
  const dono = painel.cargo === 'dono'
  return (
    <>
      <header className="ajustes-topo">
        <h2>Dados e exclusão</h2>
        <p className="discreto">Seus workspaces, o backup deste e o que não tem volta.</p>
      </header>
      {erro && <p className="erro-texto">{erro}</p>}
      <section className="grupo-ajustes">
        <h3>Seus workspaces</h3>
        <div className="lista-ajustes">
          {(conta.workspaces ?? []).map((w) => (
            <div key={w.id} className="linha-ajuste">
              <Icone nome="grade" tamanho={18} />
              <div className="item-textos">
                <span className="item-nome">{w.nome}</span>
                <span className="item-sub">{CARGOS[w.cargo]}</span>
              </div>
              {w.id === ws.id ? (
                <Etiqueta papel="pronto" icone="ok">
                  aberto
                </Etiqueta>
              ) : (
                <Botao pequeno tipo="secundario" onClick={() => vai(`/w/${w.id}`)}>
                  Abrir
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
                placeholder="Nome do novo time"
                aria-label="Nome do novo workspace"
                maxLength={80}
              />
              <Botao pequeno tipo="principal" type="submit" disabled={!nome.trim()}>
                Criar
              </Botao>
              <Botao pequeno tipo="fantasma" onClick={() => setNovo(false)}>
                Cancelar
              </Botao>
            </form>
          ) : (
            <button type="button" className="linha-ajuste linha-acao" onClick={() => setNovo(true)}>
              <Icone nome="mais" tamanho={18} /> Novo workspace
            </button>
          )}
        </div>
      </section>
      {painel.cargo !== 'membro' && (
        <section className="grupo-ajustes">
          <h3>Backup</h3>
          <div className="lista-ajustes">
            <Linha
              titulo="Exportar tudo"
              texto="Um arquivo JSON com agentes, conversas, tarefas, rotinas, wiki e auditoria. O cofre sai sem os valores."
            >
              <a className="botao botao-secundario botao-p" href={api.urlExportar(ws.id)} download>
                <Icone nome="download" tamanho={14} /> Baixar
              </a>
            </Linha>
            {dono && (
              <Linha
                titulo="Relatório de erros"
                texto="Os erros recentes deste servidor, sem chaves: o motivo de quando um agente não conseguiu terminar."
              >
                <a
                  className="botao botao-secundario botao-p"
                  href={api.urlRelatorioErros(ws.id)}
                  download="erros-broto.json"
                >
                  <Icone nome="download" tamanho={14} /> Baixar
                </a>
              </Linha>
            )}
          </div>
        </section>
      )}
      {dono && (
        <section className="grupo-ajustes zona-perigo">
          <h3>Zona de perigo</h3>
          <div className="lista-ajustes">
            <Linha
              titulo={`Apagar ${ws.nome}`}
              texto="Apaga agentes, conversas, arquivos e o cofre deste workspace. Não dá para desfazer."
            >
              {!apagando && (
                <Botao pequeno tipo="perigo" onClick={() => setApagando(true)}>
                  Apagar
                </Botao>
              )}
            </Linha>
            {apagando && (
              <p className="aviso-linha atencao">
                Antes de apagar, baixe o backup: depois disso não há como recuperar.{' '}
                <a href={api.urlExportar(ws.id)} download>
                  Baixar o backup agora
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
                  placeholder={`Digite ${ws.nome} para confirmar`}
                  aria-label="Nome do workspace para confirmar"
                />
                <Botao pequeno tipo="perigo" type="submit" disabled={confirma.trim() !== ws.nome}>
                  Apagar para sempre
                </Botao>
                <Botao pequeno tipo="fantasma" onClick={() => setApagando(false)}>
                  Cancelar
                </Botao>
              </form>
            )}
          </div>
        </section>
      )}
    </>
  )
}
