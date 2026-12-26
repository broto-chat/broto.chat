import type { DemoPending, LeaveDemoResult, MovedAgent } from '@broto/types'
import { useCallback, useState } from 'react'
import { api } from '../../../client/api'
import { go } from '../../../client/route'
import { demoMissingText } from '../../../common/demoMissing'
import { useT } from '../../../common/i18n'
import { useLoad } from '../../../hooks/load'
import { Choice } from '../../../primitives/Choice'
import { Icon } from '../../../primitives/Icon'

const SHOWN = 3

export function DemoMoved({ ws, moved, account }: { ws: string; moved: MovedAgent[]; account: string }) {
  const { t } = useT()
  const names = moved.map((a) => a.nome)
  const more = names.length - SHOWN
  const list =
    more > 0
      ? names.slice(0, SHOWN).join(', ')
      : new Intl.ListFormat(t('settings.ai.demo.locale'), { type: 'conjunction' }).format(names)
  return (
    <output className="aviso-limite">
      <Icon nome="ok" tamanho={16} />
      <span>
        {more > 0
          ? t('settings.ai.demo.movedMore', { names: list, n: more, account })
          : t(names.length > 1 ? 'settings.ai.demo.movedMany' : 'settings.ai.demo.movedOne', {
              names: list,
              account,
            })}
      </span>
      <button type="button" className="link-botao" onClick={() => go(`/w/${ws}/ajustes/ia/agentes`)}>
        {t('settings.ai.demo.viewAgents')}
      </button>
    </output>
  )
}

export function DemoMissingBanner({
  pending,
  busy,
  failed,
  use,
  showAccount,
  signIn,
}: {
  pending: DemoPending
  busy: boolean
  failed: boolean
  use: (model?: string) => void
  showAccount: (id: string) => void
  signIn: (id: string) => void
}) {
  const { t } = useT()
  const [picked, setPicked] = useState('')
  const { missing, models, accountId } = pending
  const model = models.length ? (models.includes(picked) ? picked : (models[0] as string)) : picked.trim()
  return (
    <div className="aviso-limite perto" role="status">
      <Icon nome="aviso" tamanho={16} />
      <span>
        {demoMissingText(t, pending)}
        {failed && missing === 'model' && (
          <span className="papel-texto-erro" role="alert">
            {' '}
            {t('settings.ai.demo.useFailed')}
          </span>
        )}
      </span>
      {missing === 'model' && (
        <form
          className="linha"
          onSubmit={(e) => {
            e.preventDefault()
            if (model && !busy) use(model)
          }}
        >
          {models.length ? (
            <Choice
              tamanho="p"
              rotulo={t('settings.ai.demo.model')}
              valor={model}
              opcoes={models.map((m) => ({ valor: m, rotulo: m }))}
              muda={setPicked}
            />
          ) : (
            <input
              aria-label={t('settings.ai.demo.modelName')}
              placeholder={t('settings.ai.demo.modelName')}
              value={picked}
              maxLength={120}
              onChange={(e) => setPicked(e.target.value)}
            />
          )}
          <button type="submit" className="link-botao" disabled={busy || !model}>
            {busy ? t('settings.ai.demo.saving') : t('settings.ai.demo.useModel')}
          </button>
        </form>
      )}
      {missing === 'noModels' && (
        <button type="button" className="link-botao" disabled={busy} onClick={() => use()}>
          {busy ? t('settings.ai.demo.looking') : t('settings.ai.demo.lookAgain')}
        </button>
      )}
      {missing === 'refused' && (
        <button type="button" className="link-botao" onClick={() => showAccount(accountId)}>
          {t('settings.ai.demo.viewAccount')}
        </button>
      )}
      {missing === 'signedOut' && (
        <button type="button" className="link-botao" onClick={() => signIn(accountId)}>
          {t('settings.ai.accounts.signinAgain')}
        </button>
      )}
    </div>
  )
}

export function DemoBanner({
  ws,
  added,
  accounts,
  showAccount,
  signIn,
}: {
  ws: string
  added: { moved: MovedAgent[]; account: string } | null
  accounts: unknown
  showAccount: (id: string) => void
  signIn: (id: string) => void
}) {
  const [pending, setPending] = useState<DemoPending | null>(null)
  const [used, setUsed] = useState<{ moved: MovedAgent[]; account: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const load = useCallback(
    (alive: () => boolean) => {
      if (!accounts) return
      return api
        .demoStatus(ws)
        .then((r) => alive() && setPending(r.pending))
        .catch(() => {})
    },
    [ws, accounts],
  )
  useLoad(load, [load])

  const use = async (from: DemoPending, model?: string) => {
    setBusy(true)
    setFailed(false)
    try {
      const result: LeaveDemoResult = await api.demoModel(ws, from.accountId, model)
      if (result.moved.length) setUsed({ moved: result.moved, account: from.apelido })
      setPending(result.pending)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  if (pending)
    return (
      <DemoMissingBanner
        pending={pending}
        key={pending.accountId}
        busy={busy}
        failed={failed}
        use={(model) => void use(pending, model)}
        showAccount={showAccount}
        signIn={signIn}
      />
    )
  const moved = used ?? added
  return moved?.moved.length ? <DemoMoved ws={ws} moved={moved.moved} account={moved.account} /> : null
}
