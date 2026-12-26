import { useState } from 'react'
import { api } from '../client/api'
import { go } from '../client/route'
import { change, useAppState } from '../client/store'
import { useT } from '../common/i18n'
import { Button, Field } from '../primitives/base'
import { Icon } from '../primitives/Icon'
import { Modal } from '../primitives/Modal'
import { WorkspaceMark } from '../primitives/WorkspaceMark'

export function WorkspaceSelector({ compacto = false }: { compacto?: boolean }) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const account = useAppState((e) => e.conta)
  const [open, setOpen] = useState(false)
  const [fresh, setNew] = useState(false)
  if (!panel || !account?.pessoa) return null
  const current = panel.workspace
  const all = account.workspaces ?? []
  const requestLogo = !current.ajustes.logo && panel.permissoes.includes('workspace.ajustes')
  const role = (c: string) =>
    c === 'owner'
      ? t('shell.workspaces.owner')
      : c === 'admin'
        ? t('shell.workspaces.admin')
        : t('shell.workspaces.member')
  return (
    <div className={`seletor-workspace ${compacto ? 'compacto' : ''}`}>
      <button
        type="button"
        className="seletor-workspace-botao"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('shell.workspaces.switchLabel', { name: current.nome })}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="marca-com-pedido">
          <WorkspaceMark
            id={current.id}
            simbolo={current.ajustes.simbolo}
            logo={current.ajustes.logo}
            tamanho={compacto ? 30 : 24}
          />
          {requestLogo && (
            <span className="marca-pede-logo">
              <Icon nome="mais" tamanho={10} />
            </span>
          )}
        </span>
        {!compacto && (
          <>
            <span className="seletor-workspace-nome">{current.nome}</span>
            <Icon nome="baixo" tamanho={14} />
          </>
        )}
      </button>
      {open && (
        <>
          {/* biome-ignore lint/a11y/noStaticElementInteractions: clicking outside closes; Esc too */}
          <div
            className="fundo-transparente"
            onClick={() => setOpen(false)}
            onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
          />
          <div className="menu menu-workspaces" role="menu">
            <p className="menu-titulo">{t('shell.workspaces.yours')}</p>
            {all.map((w) => (
              <button
                key={w.id}
                type="button"
                role="menuitemradio"
                aria-checked={w.id === current.id}
                className={w.id === current.id ? 'atual' : ''}
                onClick={() => {
                  setOpen(false)
                  if (w.id !== current.id) go(`/w/${w.id}`)
                }}
              >
                <WorkspaceMark
                  id={w.id}
                  simbolo={(w.id === current.id ? current : w).ajustes?.simbolo}
                  logo={(w.id === current.id ? current : w).ajustes?.logo}
                  tamanho={24}
                />
                <span className="menu-workspace-textos">
                  <span className="menu-workspace-nome">{w.nome}</span>
                  <span className="menu-workspace-cargo">{role(w.cargo)}</span>
                </span>
                {w.id === current.id && <Icon nome="ok" tamanho={15} />}
              </button>
            ))}
            <hr />
            {requestLogo && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false)
                  go(`/w/${current.id}/settings/workspace`)
                }}
              >
                <Icon nome="mais" tamanho={15} /> {t('shell.workspaces.addLogo')}
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                setNew(true)
              }}
            >
              <Icon nome="mais" tamanho={15} /> {t('shell.workspaces.new')}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                go(`/w/${current.id}/settings/workspace`)
              }}
            >
              <Icon nome="ajustes" tamanho={15} /> {t('shell.workspaces.settings')}
            </button>
          </div>
        </>
      )}
      {fresh && <NewWorkspace fecha={() => setNew(false)} />}
    </div>
  )
}

export function NewWorkspace({ fecha }: { fecha: () => void }) {
  const { t } = useT()
  const [nome, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const create = async () => {
    if (!nome.trim()) return
    setBusy(true)
    setError('')
    try {
      const w = await api.criaWorkspace(nome.trim())
      const c = await api.conta()
      change(() => ({ conta: c }))
      fecha()
      go(`/w/${w.id}`)
    } catch (x) {
      setError((x as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal
      titulo={t('shell.workspaces.new')}
      texto={t('shell.workspaces.newText')}
      fecha={fecha}
      rodape={
        <>
          <Button tipo="fantasma" onClick={fecha}>
            {t('shell.pair.cancel')}
          </Button>
          <Button tipo="principal" disabled={!nome.trim() || busy} onClick={create}>
            {busy ? t('shell.workspaces.creating') : t('shell.signIn.createAndEnter')}
          </Button>
        </>
      }
    >
      <form
        className="novo-workspace"
        onSubmit={(e) => {
          e.preventDefault()
          void create()
        }}
      >
        <Field rotulo={t('shell.signIn.teamName')} dica={t('shell.workspaces.nameHint')}>
          <input
            value={nome}
            maxLength={80}
            placeholder={t('shell.signIn.teamPlaceholder')}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        {error && <p className="erro-texto">{error}</p>}
      </form>
    </Modal>
  )
}
