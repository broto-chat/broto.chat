import { useState } from 'react'
import { api } from '../cliente/api'
import { go } from '../cliente/route'
import { change, useEstado } from '../cliente/store'
import { useT } from '../comum/i18n'
import { Botao, Campo } from '../primitivas/base'
import { Icone } from '../primitivas/Icone'
import { MarcaWorkspace } from '../primitivas/MarcaWorkspace'
import { Modal } from '../primitivas/Modal'

export function SeletorWorkspace({ compacto = false }: { compacto?: boolean }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  const [aberto, setAberto] = useState(false)
  const [novo, setNovo] = useState(false)
  if (!painel || !conta?.pessoa) return null
  const atual = painel.workspace
  const todos = conta.workspaces ?? []
  const pedeLogo = !atual.ajustes.logo && painel.permissoes.includes('workspace.ajustes')
  const cargo = (c: string) =>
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
        aria-expanded={aberto}
        aria-label={t('shell.workspaces.switchLabel', { name: atual.nome })}
        onClick={() => setAberto((v) => !v)}
      >
        <span className="marca-com-pedido">
          <MarcaWorkspace
            id={atual.id}
            simbolo={atual.ajustes.simbolo}
            logo={atual.ajustes.logo}
            tamanho={compacto ? 30 : 26}
          />
          {pedeLogo && (
            <span className="marca-pede-logo">
              <Icone nome="mais" tamanho={10} />
            </span>
          )}
        </span>
        {!compacto && (
          <>
            <span className="seletor-workspace-nome">{atual.nome}</span>
            <Icone nome="baixo" tamanho={14} />
          </>
        )}
      </button>
      {aberto && (
        <>
          {/* biome-ignore lint/a11y/noStaticElementInteractions: clicking outside closes; Esc too */}
          <div
            className="fundo-transparente"
            onClick={() => setAberto(false)}
            onKeyDown={(e) => e.key === 'Escape' && setAberto(false)}
          />
          <div className="menu menu-workspaces" role="menu">
            <p className="menu-titulo">{t('shell.workspaces.yours')}</p>
            {todos.map((w) => (
              <button
                key={w.id}
                type="button"
                role="menuitemradio"
                aria-checked={w.id === atual.id}
                className={w.id === atual.id ? 'atual' : ''}
                onClick={() => {
                  setAberto(false)
                  if (w.id !== atual.id) go(`/w/${w.id}`)
                }}
              >
                <MarcaWorkspace
                  id={w.id}
                  simbolo={(w.id === atual.id ? atual : w).ajustes?.simbolo}
                  logo={(w.id === atual.id ? atual : w).ajustes?.logo}
                  tamanho={24}
                />
                <span className="menu-workspace-textos">
                  <span className="menu-workspace-nome">{w.nome}</span>
                  <span className="menu-workspace-cargo">{cargo(w.cargo)}</span>
                </span>
                {w.id === atual.id && <Icone nome="ok" tamanho={15} />}
              </button>
            ))}
            <hr />
            {pedeLogo && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setAberto(false)
                  go(`/w/${atual.id}/ajustes/workspace`)
                }}
              >
                <Icone nome="mais" tamanho={15} /> {t('shell.workspaces.addLogo')}
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setAberto(false)
                setNovo(true)
              }}
            >
              <Icone nome="mais" tamanho={15} /> {t('shell.workspaces.new')}
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setAberto(false)
                go(`/w/${atual.id}/ajustes/workspace`)
              }}
            >
              <Icone nome="ajustes" tamanho={15} /> {t('shell.workspaces.settings')}
            </button>
          </div>
        </>
      )}
      {novo && <NovoWorkspace fecha={() => setNovo(false)} />}
    </div>
  )
}

export function NovoWorkspace({ fecha }: { fecha: () => void }) {
  const { t } = useT()
  const [nome, setNome] = useState('')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const cria = async () => {
    if (!nome.trim()) return
    setOcupado(true)
    setErro('')
    try {
      const w = await api.criaWorkspace(nome.trim())
      const c = await api.conta()
      change(() => ({ conta: c }))
      fecha()
      go(`/w/${w.id}`)
    } catch (x) {
      setErro((x as Error).message)
      setOcupado(false)
    }
  }
  return (
    <Modal
      titulo={t('shell.workspaces.new')}
      texto={t('shell.workspaces.newText')}
      fecha={fecha}
      rodape={
        <>
          <Botao tipo="fantasma" onClick={fecha}>
            {t('shell.pair.cancel')}
          </Botao>
          <Botao tipo="principal" disabled={!nome.trim() || ocupado} onClick={cria}>
            {ocupado ? t('shell.workspaces.creating') : t('shell.signIn.createAndEnter')}
          </Botao>
        </>
      }
    >
      <form
        className="novo-workspace"
        onSubmit={(e) => {
          e.preventDefault()
          void cria()
        }}
      >
        <Campo rotulo={t('shell.signIn.teamName')} dica={t('shell.workspaces.nameHint')}>
          <input
            value={nome}
            maxLength={80}
            placeholder={t('shell.signIn.teamPlaceholder')}
            onChange={(e) => setNome(e.target.value)}
          />
        </Campo>
        {erro && <p className="erro-texto">{erro}</p>}
      </form>
    </Modal>
  )
}
