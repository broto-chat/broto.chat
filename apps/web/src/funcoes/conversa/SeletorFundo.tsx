import { useRef, useState } from 'react'
import { type Chave, useT } from '../../comum/i18n'
import { useEvento } from '../../ganchos/evento'
import { useQuandoMuda } from '../../ganchos/quandoMuda'
import { Segmentado } from '../../primitivas/base'
import { Icone } from '../../primitivas/Icone'
import { FUNDOS, type Fundo, fundoDe, lePrefs, mudaFundo, type PrefsFundo, temProprio } from './fundoConversa'

const chave = (ws: string) => `broto:fundo:${ws}`
const EVENTO = 'broto-fundo'

const NOME_DO_FUNDO: Record<Fundo, Chave> = {
  nenhum: 'chat.background.none',
  pontos: 'chat.background.dots',
  brotos: 'chat.background.sprouts',
  ceu: 'chat.background.sky',
  cor: 'chat.background.color',
}

function le(ws: string): PrefsFundo {
  try {
    return lePrefs(localStorage.getItem(chave(ws)))
  } catch {
    return lePrefs(null)
  }
}

export function useFundos(ws: string): [PrefsFundo, (p: PrefsFundo) => void] {
  const [p, setP] = useState(() => le(ws))
  useQuandoMuda([ws], () => setP(le(ws)))
  useEvento('janela', 'storage', () => setP(le(ws)))
  useEvento('janela', EVENTO, () => setP(le(ws)))
  const guarda = (novo: PrefsFundo) => {
    setP(novo)
    try {
      localStorage.setItem(chave(ws), JSON.stringify(novo))
    } catch {}
    window.dispatchEvent(new Event(EVENTO))
  }
  return [p, guarda]
}

export function SeletorFundo({ ws, conversaId }: { ws: string; conversaId: string }) {
  const { t } = useT()
  const [prefs, guarda] = useFundos(ws)
  const [aberto, setAberto] = useState(false)
  const [escopo, setEscopo] = useState<'todas' | 'esta'>(() =>
    temProprio(prefs, conversaId) ? 'esta' : 'todas',
  )
  const caixa = useRef<HTMLDivElement>(null)
  const atual = fundoDe(prefs, conversaId)
  useEvento(
    'documento',
    'mousedown',
    (e) => {
      if (!caixa.current?.contains(e.target as Node)) setAberto(false)
    },
    { ligado: aberto },
  )
  useEvento('documento', 'keydown', (e) => e.key === 'Escape' && setAberto(false), { ligado: aberto })
  return (
    <div className="seletor-fundo" ref={caixa}>
      <button
        type="button"
        className="conversa-menu-linha"
        aria-label={t('chat.background.title')}
        title={t('chat.background.title')}
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
      >
        <span>{t('chat.background.heading')}</span>
        <small>{t(NOME_DO_FUNDO[atual])}</small>
        <Icone nome="direita" tamanho={13} />
      </button>
      {aberto && (
        <div className="painel-fundo" role="dialog" aria-label={t('chat.background.title')}>
          <div role="radiogroup" aria-label={t('chat.background.heading')}>
            {FUNDOS.map((f) => (
              // biome-ignore lint/a11y/useSemanticElements: our own menu row with a check
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={atual === f.id}
                className="conversa-menu-linha"
                onClick={() => guarda(mudaFundo(prefs, escopo, conversaId, f.id as Fundo))}
              >
                <span>{t(NOME_DO_FUNDO[f.id])}</span>
                {atual === f.id && <Icone nome="ok" tamanho={14} />}
              </button>
            ))}
          </div>
          <hr />
          <Segmentado<'todas' | 'esta'>
            rotulo={t('chat.background.appliesTo')}
            valor={escopo}
            opcoes={[
              { valor: 'todas', texto: t('chat.background.all') },
              { valor: 'esta', texto: t('chat.background.thisOne') },
            ]}
            muda={(e) => {
              setEscopo(e)
              if (e === 'todas' && temProprio(prefs, conversaId))
                guarda(mudaFundo(prefs, 'todas', conversaId, prefs.todas))
            }}
          />
          <p className="discreto pequeno">{t('chat.background.privacy')}</p>
        </div>
      )}
    </div>
  )
}
