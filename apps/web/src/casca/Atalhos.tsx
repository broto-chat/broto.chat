import { type Chave, useT } from '../comum/i18n'
import { useEvento } from '../ganchos/evento'
import { BotaoIcone } from '../primitivas/base'

const LISTA: [string, Chave][] = [
  ['⌘ K', 'shell.shortcuts.search'],
  ['⌘ /', 'shell.shortcuts.show'],
  ['⇧ ⌘ A', 'shell.shortcuts.allAgents'],
  ['⇧ ⌘ N', 'shell.shortcuts.newAgent'],
  ['⌘ F', 'shell.shortcuts.findInChat'],
  ['⌘ B', 'shell.shortcuts.collapseList'],
  ['⌘ .', 'shell.shortcuts.agentPanel'],
  ['J K', 'shell.shortcuts.inbox'],
  ['E', 'shell.shortcuts.archive'],
  ['@', 'shell.shortcuts.mention'],
  ['/', 'shell.shortcuts.skill'],
  ['↵', 'shell.shortcuts.send'],
  ['⇧ ↵', 'shell.shortcuts.newLine'],
  ['esc', 'shell.shortcuts.close'],
]

export function Atalhos({ fecha }: { fecha: () => void }) {
  const { t } = useT()
  useEvento('janela', 'keydown', (e) => e.key === 'Escape' && fecha())
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking outside closes; the keyboard closes with Esc
    <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && fecha()}>
      <dialog open className="modal atalhos-janela" aria-label={t('shell.shortcuts.title')}>
        <header className="modal-topo">
          <div>
            <h2>{t('shell.shortcuts.title')}</h2>
          </div>
          <BotaoIcone icone="x" rotulo={t('shell.close')} onClick={fecha} />
        </header>
        <div className="atalhos">
          {[LISTA.slice(0, 7), LISTA.slice(7)].map((coluna) => (
            <dl key={coluna[0]?.[0]}>
              {coluna.map(([k, chave]) => (
                <div key={k}>
                  <dt>
                    {k.split(' ').map((x) => (
                      <kbd key={x}>{x}</kbd>
                    ))}
                  </dt>
                  <dd>{t(chave)}</dd>
                </div>
              ))}
            </dl>
          ))}
        </div>
        <p className="discreto pequeno atalhos-nota">{t('shell.shortcuts.note')}</p>
      </dialog>
    </div>
  )
}
