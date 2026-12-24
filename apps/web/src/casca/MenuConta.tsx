import { api } from '../cliente/api'
import { rascunhos } from '../cliente/rascunhoNoAparelho'
import { vai } from '../cliente/rota'
import { fechaWorkspace, muda, useEstado } from '../cliente/store'
import { useT } from '../comum/i18n'
import { useEvento } from '../ganchos/evento'
import { Icone } from '../primitivas/Icone'

export function MenuConta({
  fecha,
  ir,
  atalhos,
}: {
  fecha: () => void
  ir: (c: string) => void
  atalhos: () => void
}) {
  const { t } = useT()
  useEvento('documento', 'keydown', (e) => e.key === 'Escape' && fecha())
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  if (!painel || !conta?.pessoa) return null
  const item = (icone: string, rotulo: string, f: () => void, classe = '') => (
    <button
      type="button"
      className={classe}
      onClick={() => {
        fecha()
        f()
      }}
    >
      <Icone nome={icone} tamanho={15} /> {rotulo}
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
          <strong>{painel.workspace.nome}</strong>
          <span>
            {conta.pessoa.nome} · {conta.pessoa.email}
          </span>
        </p>
        <hr />
        {item('pessoas', t('shell.account.yours'), () => ir('/ajustes/conta'))}
        {item('ajuda', t('shell.account.help'), atalhos)}
        {item(
          'sair',
          t('shell.account.signOut'),
          async () => {
            await api.sair()
            rascunhos.apagaDaConta(conta.pessoa?.id ?? '')
            fechaWorkspace()
            muda(() => ({ conta: { pessoa: null } }))
            vai('/', true)
          },
          'perigo',
        )}
      </div>
    </>
  )
}
