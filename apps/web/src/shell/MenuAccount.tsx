import { go } from '../client/route'
import { useAppState } from '../client/store'
import { exitFromAccount } from '../common/exit'
import { useT } from '../common/i18n'
import { useEvent } from '../hooks/event'
import { Icon } from '../primitives/Icon'

export function MenuAccount({
  onClose,
  onGo,
  onShortcuts,
}: {
  onClose: () => void
  onGo: (c: string) => void
  onShortcuts: () => void
}) {
  const { t } = useT()
  useEvent('documento', 'keydown', (e) => e.key === 'Escape' && onClose())
  const panel = useAppState((e) => e.painel)
  const account = useAppState((e) => e.conta)
  if (!panel || !account?.pessoa) return null
  const item = (icon: string, label: string, f: () => void, kind = '') => (
    <button
      type="button"
      className={kind}
      onClick={() => {
        onClose()
        f()
      }}
    >
      <Icon name={icon} size={15} /> {label}
    </button>
  )
  return (
    <>
      <button
        type="button"
        className="fundo-transparente"
        aria-label={t('shell.close')}
        tabIndex={-1}
        onClick={onClose}
      />
      <div className="menu menu-conta">
        <p className="menu-cabeca">
          <strong>{panel.workspace.nome}</strong>
          <span>
            {account.pessoa.nome} · {account.pessoa.email}
          </span>
        </p>
        <hr />
        {item('pessoas', t('shell.account.yours'), () => onGo('/settings/account'))}
        {item('ajuda', t('shell.account.help'), onShortcuts)}
        {item('sair', t('shell.account.signOut'), () => exitFromAccount(account.pessoa?.id), 'perigo')}
      </div>
    </>
  )
}
