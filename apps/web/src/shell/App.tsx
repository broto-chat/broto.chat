import { useState } from 'react'
import { api } from '../client/api'
import { go, matches, usePath } from '../client/route'
import { change, useAppState } from '../client/store'
import { exitFromAccount } from '../common/exit'
import { useT } from '../common/i18n'
import { renewNotices } from '../common/noticeSession'
import { useLoad } from '../hooks/load'
import { useRouteWorkspace } from '../hooks/workspace'
import { AgentHat } from '../primitives/Broto'
import { Button } from '../primitives/base'
import { Hints } from '../primitives/Hints'
import { Notices } from '../primitives/Notices'
import { ConnectionError } from './ConnectionError'
import { PairPhone } from './PairPhone'
import { ResetPassword } from './ResetPassword'
import { inviteSearch, openInvite, type RouteInvite } from './routeInvite'
import { Shell } from './Shell'
import { SignIn } from './SignIn'

const useStoreHat = (agentId: string | undefined) =>
  useAppState((e) => (agentId ? e.painel?.agentes.find((a) => a.id === agentId)?.chapeu : undefined))

export function App() {
  return (
    <AgentHat.Provider value={useStoreHat}>
      <Hints />
      <Content />
      <Notices />
    </AgentHat.Provider>
  )
}

function Content() {
  const { t } = useT()
  const path = usePath()
  const account = useAppState((e) => e.conta)
  const panel = useAppState((e) => e.painel)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [tentando, setTentando] = useState(false)
  const token = matches('/convite/:token', path)?.token ?? null
  const [invite, setInvite] = useState<RouteInvite>(null)
  const [inviteAttempt, setInviteAttempt] = useState(0)
  const inviteWithoutConnection = token !== null && invite === 'semConexao'
  useLoad(
    async (alive) => {
      if (!token) return
      const c = await inviteSearch(token)
      if (alive()) setInvite(c)
    },
    [token, inviteAttempt],
  )

  useLoad(
    () =>
      api
        .conta()
        .then((c) => {
          setError(false)
          change(() => ({ conta: c }))
        })
        .catch(() => setError(true))
        .finally(() => setTentando(false)),
    [attempt],
  )

  const ws = matches('/w/:ws', path.split('/').slice(0, 3).join('/'))?.ws ?? null

  useRouteWorkspace(account, ws, token, openInvite(invite))

  const personId = account?.pessoa?.id
  useLoad(() => {
    if (personId) renewNotices()
  }, [personId])

  if (path === '/redefinir-senha') return <ResetPassword />
  if (path === '/parear') return <PairPhone />
  const tryFromNew = () => {
    if (error) {
      setTentando(true)
      setAttempt((n) => n + 1)
    }
    if (inviteWithoutConnection) {
      setInvite(null)
      setInviteAttempt((n) => n + 1)
    }
  }
  if (error || inviteWithoutConnection) return <ConnectionError aoTentar={tryFromNew} tentando={tentando} />
  if (!account)
    return (
      <main className="tela-cheia" aria-busy="true">
        <broto-pet state="conectando" size={96} />
      </main>
    )
  if (token && invite === 'invalido')
    return (
      <main className="tela-cheia">
        <p>{t('shell.app.inviteUsed')}</p>
        <button type="button" className="link-botao" onClick={() => go('/', true)}>
          {t('shell.app.goHome')}
        </button>
      </main>
    )
  if (!account.pessoa)
    return token && !invite ? (
      <main className="tela-cheia" aria-busy="true">
        <broto-pet state="conectando" size={96} />
      </main>
    ) : (
      <SignIn primeiroAcesso={Boolean(account.primeiroAcesso)} convite={openInvite(invite)} />
    )
  const invited = token ? openInvite(invite) : undefined
  if (invited && invited.email !== account.pessoa.email)
    return (
      <main className="tela-cheia">
        <div className="tela-cheia-aviso">
          <p>{t('shell.app.inviteOtherEmail', { email: invited.email })}</p>
          <Button tipo="principal" onClick={() => exitFromAccount(personId, `/convite/${token}`)}>
            {t('shell.app.signOut')}
          </Button>
          <button type="button" className="link-botao" onClick={() => go('/', true)}>
            {t('shell.app.goHome')}
          </button>
        </div>
      </main>
    )
  if (!panel)
    return (
      <main className="tela-cheia" aria-busy="true">
        <broto-pet state="conectando" size={96} />
      </main>
    )
  return <Shell caminho={path} />
}
