import { go } from '../cliente/route'
import { useEstado } from '../cliente/store'
import { exitFromAccount } from '../comum/exit'
import { useT } from '../comum/i18n'
import { useEvent } from '../ganchos/event'
import { Icon, type IconName } from '../primitivas/Icon'

export function MenuAccount({
  fecha,
  ir,
  atalhos,
}: {
  fecha: () => void
  ir: (c: string) => void
  atalhos: () => void
}) {
  const { t } = useT()
  useEvent('documento', 'keydown', (e) => e.key === 'Escape' && fecha())
  const panel = useEstado((e) => e.painel)
  const account = useEstado((e) => e.conta)
  if (!panel || !account?.pessoa) return null
  const item = (icon: IconName, label: string, f: () => void, kind = '') => (
    <button
      type="button"
      className={kind}
      onClick={() => {
        fecha()
        f()
      }}
    >
      <Icon nome={icon} tamanho={15} /> {label}
    </button>
  )
  return (
    <>
      <button
        type="button"
        className="fundo-transparente"
        aria-label={t('shell.close')}
        tabIndex={-1}
        onClick={fecha}
      />
      <div className="menu menu-conta">
        <p className="menu-cabeca">
          <strong>{panel.workspace.nome}</strong>
          <span>
            {account.pessoa.nome} · {account.pessoa.email}
          </span>
        </p>
        <hr />
        {item('pessoas', t('shell.account.yours'), () => ir('/ajustes/conta'))}
        {item('ajuda', t('shell.account.help'), atalhos)}
        {item('sair', t('shell.account.signOut'), () => exitFromAccount(account.pessoa?.id), 'perigo')}
      </div>
    </>
  )
}
