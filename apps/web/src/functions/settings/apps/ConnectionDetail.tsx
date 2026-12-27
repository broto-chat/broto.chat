import type { Access } from '@broto/types'
import { type FormEvent, useState } from 'react'
import { api } from '../../../client/api'
import { go } from '../../../client/route'
import { useAppState } from '../../../client/store'
import { useT } from '../../../common/i18n'
import { AppIcon } from '../../../primitives/AppIcon'
import { Broto } from '../../../primitives/Broto'
import { Button, Interruptor, Label, Segmented, when } from '../../../primitives/base'
import { Menu } from '../../../primitives/Menu'
import { noticesNotify } from '../../../primitives/Notices'
import { ConnectApp, STATE, ToolList } from '../Apps'
import { ConnectionActivity } from './Activity'
import { ACCESS_OPTIONS, hubKeyOf, Return, whereRun } from './Hub'
import { SuggestedRoutine } from './SuggestedRoutine'
import { useCanConnect } from './useCanConnect'

export function ConnectionDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const can = useCanConnect()
  const c = useAppState((e) => e.painel?.conexoes.find((x) => x.id === id))
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const [signIn, setSignIn] = useState('')
  const [apagar, setDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [janela, setWindow] = useState<'reconectar' | 'outra' | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [nameError, setNameError] = useState('')
  if (!c)
    return (
      <>
        <Return onBack={onBack} />
        <p className="discreto">{t('settings.apps.detail.gone')}</p>
      </>
    )
  const info = STATE[c.estado]
  const test = async () => {
    setBusy(true)
    try {
      const r = await api.testaConexao(ws, c.id)
      if (r.entrar) {
        setSignIn(r.entrar)
        try {
          window.open(r.entrar, '_blank', 'noopener')
        } catch {}
      }
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    if (!apagar) return setDelete(true)
    try {
      await api.apagaConexao(ws, c.id)
      onBack()
    } catch (e) {
      setDelete(false)
      noticesNotify((e as Error).message, { erro: true })
    }
  }
  const rename = async (e: FormEvent) => {
    e.preventDefault()
    const fresh = (renaming ?? '').trim()
    if (!fresh || fresh === c.nome) return setRenaming(null)
    try {
      await api.mudaConexao(ws, c.id, { nome: fresh })
      setRenaming(null)
      setNameError('')
    } catch (x) {
      setNameError((x as Error).message)
    }
  }
  return (
    <>
      <Return onBack={onBack} />
      <header className="detalhe-app-topo">
        <AppIcon app={c.app} name={c.nome} size={56} />
        <div className="item-textos">
          {renaming === null ? (
            <h2>{c.nome}</h2>
          ) : (
            <form className="renomear-conexao" onSubmit={rename}>
              <input
                aria-label={t('settings.apps.detail.nameLabel')}
                value={renaming}
                maxLength={60}
                onChange={(e) => setRenaming(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setRenaming(null)}
              />
              <Button pequeno tipo="principal" type="submit">
                {t('settings.apps.detail.save')}
              </Button>
              <Button pequeno tipo="fantasma" onClick={() => setRenaming(null)}>
                {t('settings.apps.detail.cancel')}
              </Button>
            </form>
          )}
          {nameError && <span className="erro-texto">{nameError}</span>}
          <span className="item-sub">
            <Label kind={info.papel}>{info.texto}</Label> {whereRun(c)} ·{' '}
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
        {can && (
          <>
            <Button pequeno icone={c.estado === 'needs-login' ? 'link' : 'ok'} onClick={test} disabled={busy}>
              {c.estado === 'needs-login'
                ? t('settings.apps.detail.signin')
                : busy
                  ? t('settings.apps.detail.testing')
                  : t('settings.apps.detail.test')}
            </Button>
            <Interruptor
              label={t('settings.apps.detail.on', { nome: c.nome })}
              enabled={c.estado !== 'disconnected'}
              onChange={(v) => api.mudaConexao(ws, c.id, { ligada: v })}
            />
            <Menu
              label={t('settings.apps.detail.moreActions', { nome: c.nome })}
              items={[
                ...(c.autenticacao === 'github-app'
                  ? []
                  : [
                      {
                        rotulo: t('settings.apps.detail.reconnect'),
                        icone: 'reiniciar',
                        faz: () => setWindow('reconectar'),
                      },
                    ]),
                { rotulo: t('settings.apps.detail.rename'), icone: 'lapis', faz: () => setRenaming(c.nome) },
                ...(c.autenticacao === 'github-app'
                  ? []
                  : [
                      {
                        rotulo: t('settings.apps.detail.addAccount', { nome: c.nome }),
                        icone: 'mais',
                        faz: () => setWindow('outra'),
                      },
                    ]),
                {
                  rotulo: t('settings.apps.detail.disconnect'),
                  icone: 'lixo',
                  perigo: true,
                  separa: true,
                  faz: () => {
                    setDelete(true)
                    requestAnimationFrame(() =>
                      document.getElementById('remover-conexao')?.scrollIntoView({ block: 'center' }),
                    )
                  },
                },
              ]}
            />
          </>
        )}
      </header>
      {janela === 'reconectar' && <ConnectApp app={c.app} reconnect={c} onClose={() => setWindow(null)} />}
      {janela === 'outra' && <ConnectApp app={c.app} base={c} onClose={() => setWindow(null)} />}
      {c.erro && c.estado !== 'connected' && <p className="papel-texto-erro">{c.erro}</p>}
      <SuggestedRoutine connection={c} />
      {signIn && (
        <p>
          <a href={signIn} target="_blank" rel="noreferrer">
            {t('settings.apps.detail.openSignin')}
          </a>
        </p>
      )}
      {c.autenticacao === 'github-app' && (
        <p className="discreto pequeno">
          {t('settings.apps.detail.usesGithubApp')}{' '}
          <button type="button" className="link-botao" onClick={() => go(`/w/${ws}/settings/apps/github`)}>
            {t('settings.apps.detail.manageApp')}
          </button>
        </p>
      )}

      <section className="grupo-apps">
        <h3>{t('settings.apps.detail.whoUses')}</h3>
        <ul className="lista-acessos">
          {agents.map((a) => (
            <li key={a.id}>
              <Broto color={a.cor} agentId={a.id} expression={a.expressao} size={26} />
              <span className="item-textos">
                <span className="item-nome">{a.nome}</span>
                {a.funcao && <span className="item-sub">{a.funcao}</span>}
              </span>
              <Segmented<Access>
                label={t('settings.apps.detail.accessOf', { agente: a.nome, app: c.nome })}
                value={a.acessos[hubKeyOf(c)] ?? 'none'}
                options={ACCESS_OPTIONS.map((o) => ({ valor: o.valor, texto: t(o.chave) }))}
                onChange={(v) =>
                  void api
                    .mudaAgente(ws, a.id, { acessos: { ...a.acessos, [hubKeyOf(c)]: v } })
                    .catch((e) => noticesNotify((e as Error).message, { erro: true }))
                }
              />
            </li>
          ))}
        </ul>
      </section>

      <ConnectionActivity connection={c} />

      <section className="grupo-apps">
        <h3>{plural('settings.apps.tools', c.ferramentas.length)}</h3>
        {c.ferramentas.length ? (
          <ToolList connection={c} />
        ) : (
          <p className="discreto">{t('settings.apps.detail.testToSee')}</p>
        )}
      </section>

      {can && (
        <section className="grupo-apps" id="remover-conexao">
          <Button pequeno tipo={apagar ? 'perigo' : 'fantasma'} icone="lixo" onClick={remove}>
            {apagar
              ? t('settings.apps.detail.confirmRemove', { nome: c.nome })
              : t('settings.apps.detail.remove')}
          </Button>
        </section>
      )}
    </>
  )
}
