import type { Access } from '@broto/types'
import { type FormEvent, useState } from 'react'
import { api } from '../../../cliente/api'
import { go } from '../../../cliente/route'
import { useEstado } from '../../../cliente/store'
import { useT } from '../../../comum/i18n'
import { AppIcon } from '../../../primitivas/AppIcon'
import { Broto } from '../../../primitivas/Broto'
import { Button, Interruptor, Label, Segmented, when } from '../../../primitivas/base'
import { Menu } from '../../../primitivas/Menu'
import { noticesNotify } from '../../../primitivas/Notices'
import { ConectarApp, ESTADO, ListaFerramentas } from '../Apps'
import { AtividadeDaConexao } from './Atividade'
import { chaveDe, OPCOES_ACESSO, ondeRoda, Voltar } from './Hub'
import { RotinaSugerida } from './RotinaSugerida'

export function DetalheConexao({ id, voltar }: { id: string; voltar: () => void }) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const c = useEstado((e) => e.painel?.conexoes.find((x) => x.id === id))
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [entrar, setEntrar] = useState('')
  const [apagar, setApagar] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [janela, setJanela] = useState<'reconectar' | 'outra' | null>(null)
  const [renomeando, setRenomeando] = useState<string | null>(null)
  const [erroNome, setErroNome] = useState('')
  if (!c)
    return (
      <>
        <Voltar voltar={voltar} />
        <p className="discreto">{t('settings.apps.detail.gone')}</p>
      </>
    )
  const info = ESTADO[c.estado]
  const testa = async () => {
    setOcupado(true)
    try {
      const r = await api.testaConexao(ws, c.id)
      if (r.entrar) {
        setEntrar(r.entrar)
        try {
          window.open(r.entrar, '_blank', 'noopener')
        } catch {}
      }
    } finally {
      setOcupado(false)
    }
  }
  const remove = async () => {
    if (!apagar) return setApagar(true)
    try {
      await api.apagaConexao(ws, c.id)
      voltar()
    } catch (e) {
      setApagar(false)
      noticesNotify((e as Error).message, { erro: true })
    }
  }
  const renomeia = async (e: FormEvent) => {
    e.preventDefault()
    const novo = (renomeando ?? '').trim()
    if (!novo || novo === c.nome) return setRenomeando(null)
    try {
      await api.mudaConexao(ws, c.id, { nome: novo })
      setRenomeando(null)
      setErroNome('')
    } catch (x) {
      setErroNome((x as Error).message)
    }
  }
  return (
    <>
      <Voltar voltar={voltar} />
      <header className="detalhe-app-topo">
        <AppIcon app={c.app} nome={c.nome} tamanho={56} />
        <div className="item-textos">
          {renomeando === null ? (
            <h2>{c.nome}</h2>
          ) : (
            <form className="renomear-conexao" onSubmit={renomeia}>
              <input
                aria-label={t('settings.apps.detail.nameLabel')}
                value={renomeando}
                maxLength={60}
                onChange={(e) => setRenomeando(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setRenomeando(null)}
              />
              <Button pequeno tipo="principal" type="submit">
                {t('settings.apps.detail.save')}
              </Button>
              <Button pequeno tipo="fantasma" onClick={() => setRenomeando(null)}>
                {t('settings.apps.detail.cancel')}
              </Button>
            </form>
          )}
          {erroNome && <span className="erro-texto">{erroNome}</span>}
          <span className="item-sub">
            <Label papel={info.papel}>{info.texto}</Label> {ondeRoda(c)} ·{' '}
            {t('settings.apps.detail.since', { quando: when(c.criadoEm) })}
          </span>
          {c.cabecalhos.length > 0 && (
            <span className="item-sub">
              {t('settings.apps.detail.alsoSends')} <code>{c.cabecalhos.join(', ')}</code>.{' '}
              {t('settings.apps.detail.alsoSendsHint')}
            </span>
          )}
        </div>
        <span className="espaco" />
        <Button pequeno icone={c.estado === 'needs-login' ? 'link' : 'ok'} onClick={testa} disabled={ocupado}>
          {c.estado === 'needs-login'
            ? t('settings.apps.detail.signin')
            : ocupado
              ? t('settings.apps.detail.testing')
              : t('settings.apps.detail.test')}
        </Button>
        <Interruptor
          rotulo={t('settings.apps.detail.on', { nome: c.nome })}
          ligado={c.estado !== 'disconnected'}
          muda={(v) => api.mudaConexao(ws, c.id, { ligada: v })}
        />
        <Menu
          rotulo={t('settings.apps.detail.moreActions', { nome: c.nome })}
          itens={[
            ...(c.autenticacao === 'github-app'
              ? []
              : [
                  {
                    rotulo: t('settings.apps.detail.reconnect'),
                    icone: 'reiniciar' as const,
                    faz: () => setJanela('reconectar'),
                  },
                ]),
            { rotulo: t('settings.apps.detail.rename'), icone: 'lapis', faz: () => setRenomeando(c.nome) },
            ...(c.autenticacao === 'github-app'
              ? []
              : [
                  {
                    rotulo: t('settings.apps.detail.addAccount', { nome: c.nome }),
                    icone: 'mais' as const,
                    faz: () => setJanela('outra'),
                  },
                ]),
            {
              rotulo: t('settings.apps.detail.disconnect'),
              icone: 'lixo',
              perigo: true,
              separa: true,
              faz: () => {
                setApagar(true)
                requestAnimationFrame(() =>
                  document.getElementById('remover-conexao')?.scrollIntoView({ block: 'center' }),
                )
              },
            },
          ]}
        />
      </header>
      {janela === 'reconectar' && <ConectarApp app={c.app} reconectar={c} fecha={() => setJanela(null)} />}
      {janela === 'outra' && <ConectarApp app={c.app} base={c} fecha={() => setJanela(null)} />}
      {c.erro && c.estado !== 'connected' && <p className="papel-texto-erro">{c.erro}</p>}
      <RotinaSugerida conexao={c} />
      {entrar && (
        <p>
          <a href={entrar} target="_blank" rel="noreferrer">
            {t('settings.apps.detail.openSignin')}
          </a>
        </p>
      )}
      {c.autenticacao === 'github-app' && (
        <p className="discreto pequeno">
          {t('settings.apps.detail.usesGithubApp')}{' '}
          <button type="button" className="link-botao" onClick={() => go(`/w/${ws}/ajustes/apps/github`)}>
            {t('settings.apps.detail.manageApp')}
          </button>
        </p>
      )}

      <section className="grupo-apps">
        <h3>{t('settings.apps.detail.whoUses')}</h3>
        <ul className="lista-acessos">
          {agentes.map((a) => (
            <li key={a.id}>
              <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={26} />
              <span className="item-textos">
                <span className="item-nome">{a.nome}</span>
                {a.funcao && <span className="item-sub">{a.funcao}</span>}
              </span>
              <Segmented<Access>
                rotulo={t('settings.apps.detail.accessOf', { agente: a.nome, app: c.nome })}
                valor={a.acessos[chaveDe(c)] ?? 'nenhum'}
                opcoes={OPCOES_ACESSO.map((o) => ({ valor: o.valor, texto: t(o.chave) }))}
                muda={(v) =>
                  void api
                    .mudaAgente(ws, a.id, { acessos: { ...a.acessos, [chaveDe(c)]: v } })
                    .catch((e) => noticesNotify((e as Error).message, { erro: true }))
                }
              />
            </li>
          ))}
        </ul>
      </section>

      <AtividadeDaConexao conexao={c} />

      <section className="grupo-apps">
        <h3>{plural('settings.apps.tools', c.ferramentas.length)}</h3>
        {c.ferramentas.length ? (
          <ListaFerramentas conexao={c} />
        ) : (
          <p className="discreto">{t('settings.apps.detail.testToSee')}</p>
        )}
      </section>

      <section className="grupo-apps" id="remover-conexao">
        <Button pequeno tipo={apagar ? 'perigo' : 'fantasma'} icone="lixo" onClick={remove}>
          {apagar
            ? t('settings.apps.detail.confirmRemove', { nome: c.nome })
            : t('settings.apps.detail.remove')}
        </Button>
      </section>
    </>
  )
}
