import type { Agent, BrotoEvent, VaultItem } from '@broto/tipos'
import { type FormEvent, useState } from 'react'
import { api } from '../../../cliente/api'
import { useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { useAvisos } from '../../../ganchos/avisos'
import { useCarrega } from '../../../ganchos/carga'
import { Broto } from '../../../primitivas/Broto'
import { Botao, Etiqueta, quando } from '../../../primitivas/base'
import { DataEscolha } from '../../../primitivas/Escolha'
import { Icone } from '../../../primitivas/Icone'
import { TopoAjustes } from '../TopoAjustes'

export function CofreSecao() {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const [itens, setItens] = useState<VaultItem[] | null>(null)
  const [tipo, setTipo] = useState<VaultItem['tipo'] | null>(null)
  const [nome, setNome] = useState('')
  const [site, setSite] = useState('')
  const [usuario, setUsuario] = useState('')
  const [valor, setValor] = useState('')
  const [descricao, setDescricao] = useState('')
  const [quem, setQuem] = useState<string[] | null>(null)
  const [vence, setVence] = useState('')
  const [aberto, setAberto] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const ws = painel?.workspace.id ?? ''
  useCarrega(() => {
    if (!ws) return
    api
      .cofre(ws)
      .then(setItens)
      .catch(() => setItens([]))
  }, [ws])
  useAvisos((a) => {
    if (a.tipo !== 'cofre') return
    setItens((l) => {
      const sem = (l ?? []).filter((x) => x.id !== a.item.id)
      return a.removido ? sem : [...sem, a.item].sort((x, y) => x.nome.localeCompare(y.nome))
    })
  }, Boolean(ws))
  if (!painel) return null
  const pode = painel.permissoes.includes('cofre.gerenciar')
  const limpa = () => {
    setTipo(null)
    setNome('')
    setSite('')
    setUsuario('')
    setValor('')
    setDescricao('')
    setQuem(null)
    setVence('')
  }
  const salva = async (e: FormEvent) => {
    e.preventDefault()
    if (!tipo) return
    setErro('')
    try {
      await api.criaItemCofre(ws, {
        tipo,
        nome,
        site,
        usuario,
        valor,
        descricao,
        agentes: quem,
        expiraEm: vence ? new Date(`${vence}T23:59:00`).getTime() : null,
      })
      limpa()
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const nomeAgentes = (ids: string[] | null) =>
    !ids
      ? t('settings.vault.allAgents')
      : !ids.length
        ? t('settings.vault.noAgent')
        : ids.map((id) => painel.agentes.find((a) => a.id === id)?.nome ?? '?').join(', ')

  return (
    <>
      <TopoAjustes titulo={t('settings.vault.title')} texto={t('settings.vault.intro')} />
      <section className="grupo-ajustes">
        {itens === null ? (
          <p className="discreto">{t('settings.vault.opening')}</p>
        ) : itens.length === 0 ? (
          <p className="discreto margem-baixo">{t('settings.vault.empty')}</p>
        ) : (
          <div className="lista-ajustes">
            {itens.map((it) => {
              const vencido = it.expiraEm !== null && it.expiraEm < Date.now()
              const vencePerto = !vencido && it.expiraEm !== null && it.expiraEm < Date.now() + 7 * 86_400_000
              return (
                <div key={it.id} className={`linha-ajuste linha-cofre ${aberto === it.id ? 'aberta' : ''}`}>
                  <button
                    type="button"
                    className="linha-cofre-abre"
                    aria-expanded={aberto === it.id}
                    onClick={() => setAberto(aberto === it.id ? null : it.id)}
                  >
                    <span className="maquina-icone">
                      <Icone nome={it.tipo === 'login' ? 'cadeado' : 'chave'} tamanho={17} />
                    </span>
                    <div className="item-textos">
                      <span className="item-nome">
                        {it.tipo === 'chave' ? <code>{it.nome}</code> : it.nome}
                      </span>
                      <span className="item-sub">
                        {it.tipo === 'login'
                          ? `${it.usuario} · ${it.site}`
                          : it.descricao || t('settings.vault.keyFallback')}{' '}
                        · {nomeAgentes(it.agentes)}
                        {it.usadoEm
                          ? ` · ${t('settings.vault.usedAt', { quando: quando(it.usadoEm) })}`
                          : ` · ${t('settings.vault.neverUsed')}`}
                      </span>
                    </div>
                    {vencido ? (
                      <Etiqueta papel="erro" icone="aviso">
                        {t('settings.vault.expired')}
                      </Etiqueta>
                    ) : vencePerto && it.expiraEm ? (
                      <Etiqueta papel="atencao">
                        {t('settings.vault.expires', { quando: quando(it.expiraEm) })}
                      </Etiqueta>
                    ) : (
                      <span className="valor-escondido">{'••••••••'}</span>
                    )}
                    <Icone nome={aberto === it.id ? 'cima' : 'baixo'} tamanho={14} />
                  </button>
                  {aberto === it.id && <DetalheCofre item={it} pode={pode} />}
                </div>
              )
            })}
          </div>
        )}
      </section>
      {pode && (
        <section className="grupo-ajustes">
          {tipo === null ? (
            <div className="linha">
              <Botao icone="cadeado" onClick={() => setTipo('login')}>
                {t('settings.vault.saveLogin')}
              </Botao>
              <Botao icone="chave" onClick={() => setTipo('chave')}>
                {t('settings.vault.saveKey')}
              </Botao>
            </div>
          ) : (
            <form className="cartao form-cofre" onSubmit={salva}>
              <strong>{tipo === 'login' ? t('settings.vault.newLogin') : t('settings.vault.newKey')}</strong>
              <div className="grade-2">
                <label className="campo-painel">
                  <span>
                    {tipo === 'login' ? t('settings.vault.name') : t('settings.vault.variableName')}
                  </span>
                  <input
                    value={nome}
                    onChange={(e) =>
                      setNome(
                        tipo === 'chave'
                          ? e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_')
                          : e.target.value,
                      )
                    }
                    placeholder={tipo === 'login' ? t('settings.vault.namePlaceholder') : 'GITHUB_TOKEN'}
                    required
                  />
                </label>
                {tipo === 'login' ? (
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
                      value={descricao}
                      onChange={(e) => setDescricao(e.target.value)}
                      placeholder={t('settings.vault.purposePlaceholder')}
                    />
                  </label>
                )}
                {tipo === 'login' && (
                  <label className="campo-painel">
                    <span>{t('settings.vault.user')}</span>
                    <input
                      value={usuario}
                      onChange={(e) => setUsuario(e.target.value)}
                      autoComplete="off"
                      required
                    />
                  </label>
                )}
                <label className="campo-painel">
                  <span>{tipo === 'login' ? t('settings.vault.password') : t('settings.vault.value')}</span>
                  <input
                    type="password"
                    value={valor}
                    onChange={(e) => setValor(e.target.value)}
                    autoComplete="new-password"
                    required
                  />
                </label>
              </div>
              {tipo === 'chave' && /^postgres(ql)?:\/\//i.test(valor.trim()) && (
                <p className="discreto pequeno">{t('settings.vault.hintPostgres')}</p>
              )}
              {tipo === 'chave' && /aws_access_key_id\s*=/i.test(valor) && (
                <p className="discreto pequeno">{t('settings.vault.hintAws')}</p>
              )}
              {tipo === 'chave' && /^ssh:\/\//i.test(valor.trim()) && (
                <p className="discreto pequeno">{t('settings.vault.hintSsh')}</p>
              )}
              <div className="campo-painel campo-vence">
                <span>{t('settings.vault.expiresOptional')}</span>
                <DataEscolha
                  rotulo={t('settings.vault.expiresOn')}
                  vazio={t('settings.vault.neverExpires')}
                  valor={vence}
                  muda={setVence}
                />
              </div>
              <div className="quem-usa">
                <span className="discreto pequeno">{t('settings.vault.whoCanUse')}</span>
                <button
                  type="button"
                  className={`pilula ${quem === null ? 'sel' : ''}`}
                  onClick={() => setQuem(null)}
                >
                  {t('settings.vault.everyone')}
                </button>
                {painel.agentes.map((a: Agent) => {
                  const sel = quem?.includes(a.id) ?? false
                  return (
                    <button
                      key={a.id}
                      type="button"
                      className={`pilula ${sel ? 'sel' : ''}`}
                      onClick={() =>
                        setQuem((q) => {
                          const atual = q ?? []
                          return sel ? atual.filter((x) => x !== a.id) : [...atual, a.id]
                        })
                      }
                    >
                      <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={16} /> {a.nome}
                    </button>
                  )
                })}
              </div>
              {quem?.length === 0 && <p className="discreto pequeno">{t('settings.vault.nobody')}</p>}
              {erro && <p className="erro-texto">{erro}</p>}
              <div className="linha">
                <span className="espaco" />
                <Botao tipo="fantasma" onClick={limpa}>
                  {t('settings.vault.cancel')}
                </Botao>
                <Botao tipo="principal" type="submit">
                  {t('settings.vault.save')}
                </Botao>
              </div>
            </form>
          )}
        </section>
      )}
    </>
  )
}

function DetalheCofre({ item: it, pode }: { item: VaultItem; pode: boolean }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const membros = useEstado((e) => e.painel?.membros) ?? []
  const [novo, setNovo] = useState('')
  const [historico, setHistorico] = useState<BrotoEvent[] | null>(null)
  const [apagar, setApagar] = useState(false)
  const [erro, setErro] = useState('')
  useCarrega(() => {
    api
      .historicoCofre(ws, it.id)
      .then(setHistorico)
      .catch(() => setHistorico([]))
  }, [ws, it.id, it.atualizadoEm, it.usadoEm])
  const muda = async (d: Parameters<typeof api.mudaItemCofre>[2]) => {
    setErro('')
    try {
      await api.mudaItemCofre(ws, it.id, d)
    } catch (x) {
      setErro((x as Error).message)
    }
  }
  const quem = (e: BrotoEvent) =>
    e.atorTipo === 'agent'
      ? (agentes.find((a) => a.id === e.atorId)?.nome ?? t('settings.vault.agent'))
      : (membros.find((m) => m.id === e.atorId)?.nome ?? t('settings.vault.someone'))
  const dia = (ms: number | null) => {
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
          onClick={() => muda({ agentes: null })}
        >
          {t('settings.vault.everyone')}
        </button>
        {agentes.map((a) => {
          const sel = it.agentes?.includes(a.id) ?? false
          return (
            <button
              key={a.id}
              type="button"
              disabled={!pode}
              className={`pilula ${sel ? 'sel' : ''}`}
              onClick={() => {
                const atual = it.agentes ?? []
                muda({ agentes: sel ? atual.filter((x) => x !== a.id) : [...atual, a.id] })
              }}
            >
              <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={16} /> {a.nome}
            </button>
          )
        })}
      </div>
      {it.agentes?.length === 0 && <p className="discreto pequeno">{t('settings.vault.nobodyNow')}</p>}
      {pode && (
        <div className="linha cofre-campos">
          <form
            className="linha"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!novo) return
              await muda({ valor: novo })
              setNovo('')
            }}
          >
            <input
              type="password"
              autoComplete="new-password"
              value={novo}
              onChange={(e) => setNovo(e.target.value)}
              placeholder={
                it.tipo === 'login' ? t('settings.vault.newPassword') : t('settings.vault.newValue')
              }
              aria-label={t('settings.vault.newValueOf', { nome: it.nome })}
            />
            <Botao pequeno type="submit" disabled={!novo}>
              {t('settings.vault.change')}
            </Botao>
          </form>
          <span className="linha pequeno">
            {t('settings.vault.expiresOn')}
            <DataEscolha
              rotulo={t('settings.vault.expiryDate')}
              vazio={t('settings.vault.neverExpires')}
              tamanho="p"
              valor={dia(it.expiraEm)}
              muda={(v) => muda({ expiraEm: v ? new Date(`${v}T23:59:00`).getTime() : null })}
            />
          </span>
        </div>
      )}
      {erro && <p className="erro-texto pequeno">{erro}</p>}
      <p className="campo-rotulo">{t('settings.vault.history')}</p>
      {historico === null ? (
        <p className="discreto pequeno">{t('settings.vault.loading')}</p>
      ) : historico.length === 0 ? (
        <p className="discreto pequeno">{t('settings.vault.historyEmpty')}</p>
      ) : (
        <ul className="historico-rotina">
          {historico.slice(0, 12).map((e) => (
            <li key={e.id}>
              <Icone nome={e.tipo === 'cofre.usado' ? 'chave' : 'historico'} tamanho={14} />
              <span className="item-textos">
                <span className="item-nome">{e.resumo}</span>
                <span className="item-sub">
                  {quem(e)} · {quando(e.criadoEm)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {pode && (
        <div className="linha">
          <span className="espaco" />
          <Botao
            pequeno
            tipo={apagar ? 'perigo' : 'fantasma'}
            icone="lixo"
            onClick={() => {
              if (!apagar) {
                setApagar(true)
                setTimeout(() => setApagar(false), 3000)
                return
              }
              api.apagaItemCofre(ws, it.id)
            }}
          >
            {apagar ? t('settings.vault.removeConfirm') : t('settings.vault.remove')}
          </Botao>
        </div>
      )}
    </div>
  )
}
