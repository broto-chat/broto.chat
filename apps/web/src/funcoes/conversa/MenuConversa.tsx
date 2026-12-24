import type { Agent } from '@broto/types'
import { useState } from 'react'
import { alternaConversa, useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useEvento } from '../../ganchos/evento'
import { Icone } from '../../primitivas/Icone'
import { rotuloAtalho } from '../../primitivas/Menu'
import { BaixarConversa } from './BaixarConversa'
import { SeletorFundo } from './SeletorFundo'
import { VozNaConversa } from './voz/VozNaConversa'

export function MenuConversa({
  ws,
  conversaId,
  chave,
  agente,
  vazia,
  busca,
}: {
  ws: string
  conversaId: string
  chave: string
  agente: Agent | undefined
  vazia: boolean
  busca: () => void
}) {
  const { t } = useT()
  const prefs = useEstado((e) => e.prefs)
  const [aberto, setAberto] = useState(false)
  const mudo = prefs?.conversas.silenciadas.includes(chave)
  const arquivada = prefs?.conversas.arquivadas.includes(chave)
  useEvento('documento', 'keydown', (e) => e.key === 'Escape' && setAberto(false), { ligado: aberto })
  const faz = (f: () => void) => () => {
    f()
    setAberto(false)
  }
  return (
    <div className="conversa-topo-mais">
      <button
        type="button"
        className="conversa-topo-botao"
        aria-label={t('chat.header.more')}
        title={t('chat.header.more')}
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
      >
        <Icone nome="pontos" tamanho={17} />
      </button>
      {aberto && (
        <button
          type="button"
          className="fundo-transparente"
          aria-label={t('chat.header.closeMenu')}
          tabIndex={-1}
          onClick={() => setAberto(false)}
        />
      )}
      <div className={`conversa-menu ${aberto ? 'menu' : 'fechado'}`}>
        <button type="button" className="conversa-menu-linha" onClick={faz(busca)}>
          <span>{t('chat.search.label')}</span>
          <kbd>{rotuloAtalho('⌘F')}</kbd>
        </button>
        <BaixarConversa
          ws={ws}
          conversaId={conversaId}
          threadId={null}
          vazia={vazia}
          className="conversa-menu-linha"
          rotulo={t('chat.download.markdown')}
          comTexto
        />
        <SeletorFundo ws={ws} conversaId={conversaId} />
        {agente && <VozNaConversa ws={ws} conversaId={conversaId} agente={agente} />}
        <hr />
        <button
          type="button"
          className="conversa-menu-linha"
          onClick={faz(() => alternaConversa('silenciadas', chave))}
        >
          <span>{mudo ? t('shell.list.unmute') : t('shell.list.mute')}</span>
        </button>
        <button
          type="button"
          className="conversa-menu-linha"
          onClick={faz(() => alternaConversa('arquivadas', chave))}
        >
          <span>{arquivada ? t('shell.list.unarchive') : t('shell.list.archive')}</span>
        </button>
      </div>
    </div>
  )
}
