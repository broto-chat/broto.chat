import type { Agent, AiAccount } from '@broto/types'
import type { ReactNode } from 'react'
import { useT } from '../../../comum/i18n'
import { Label } from '../../../primitivas/base'
import { Icon } from '../../../primitivas/Icon'
import { type ProvedorDaLista, resumoDosProvedores } from './contagemDosProvedores'

export function ResumoDosProvedores({
  contas,
  agentes,
  claudeDetectado,
  chaves,
  filtro,
  muda,
  logo,
}: {
  contas: AiAccount[]
  agentes: Agent[]
  claudeDetectado: boolean
  chaves: ProvedorDaLista[]
  filtro: ProvedorDaLista | null
  muda: (p: ProvedorDaLista | null) => void
  logo: (p: ProvedorDaLista) => ReactNode
}) {
  const { t } = useT()
  const lista = resumoDosProvedores(contas, agentes, { claudeDetectado, chaves })
  const conectados = lista.filter((p) => p.conectado || p.contas > 0)
  const outros = lista.filter((p) => !p.conectado && p.contas === 0)
  const linha = (p: (typeof lista)[number]) => (
    <li key={p.id}>
      <button
        type="button"
        className={`linha-app linha-provedor${filtro === p.id ? ' escolhida' : ''}`}
        aria-pressed={filtro === p.id}
        onClick={() => muda(filtro === p.id ? null : p.id)}
      >
        {logo(p.id)}
        <span className="item-textos">
          <span className="item-nome">
            {p.nome}{' '}
            {p.atencao === 'invalida' && (
              <Label papel="erro" icone="aviso">
                {t('settings.ai.summary.signinAgain')}
              </Label>
            )}
            {p.atencao === 'limite' && (
              <Label papel="atencao" icone="aviso">
                {t('settings.ai.summary.atLimit')}
              </Label>
            )}
          </span>
          <span className="item-sub">{p.texto}</span>
        </span>
        <Icon nome={filtro === p.id ? 'x' : 'direita'} tamanho={16} />
      </button>
    </li>
  )
  return (
    <section className="grupo-apps">
      <h3>{t('settings.ai.summary.title')}</h3>
      <p className="discreto pequeno">{t('settings.ai.summary.hint')}</p>
      {conectados.length > 0 && (
        <>
          <p className="campo-rotulo">{t('settings.ai.summary.connected')}</p>
          <ul className="lista-apps">{conectados.map(linha)}</ul>
        </>
      )}
      {outros.length > 0 && (
        <>
          <p className="campo-rotulo">{t('settings.ai.summary.others')}</p>
          <ul className="lista-apps">{outros.map(linha)}</ul>
        </>
      )}
    </section>
  )
}
