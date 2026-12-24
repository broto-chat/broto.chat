import { type Key, useT } from '../comum/i18n'
import { useEvent } from '../ganchos/event'
import { IconButton } from '../primitivas/base'

const LIST: [string, Key][] = [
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

export function Shortcuts({ fecha }: { fecha: () => void }) {
  const { t } = useT()
  useEvent('janela', 'keydown', (e) => e.key === 'Escape' && fecha())
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking outside closes; the keyboard closes with Esc
    <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && fecha()}>
      <dialog open className="modal atalhos-janela" aria-label={t('shell.shortcuts.title')}>
        <header className="modal-topo">
          <div>
            <h2>{t('shell.shortcuts.title')}</h2>
          </div>
          <IconButton icone="x" rotulo={t('shell.close')} onClick={fecha} />
        </header>
        <div className="atalhos">
          {[LIST.slice(0, 7), LIST.slice(7)].map((column) => (
            <dl key={column[0]?.[0]}>
              {column.map(([k, key]) => (
                <div key={k}>
                  <dt>
                    {k.split(' ').map((x) => (
                      <kbd key={x}>{x}</kbd>
                    ))}
                  </dt>
                  <dd>{t(key)}</dd>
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
