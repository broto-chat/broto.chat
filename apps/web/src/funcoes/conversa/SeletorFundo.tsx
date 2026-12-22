import { type CSSProperties, useRef, useState } from 'react'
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

export function SeletorFundo({ ws, conversaId, cor }: { ws: string; conversaId: string; cor: string }) {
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
        className="busca-conversa-abre fundo-abre"
        aria-label={t('chat.background.title')}
        title={t('chat.background.title')}
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
      >
        <Icone nome="paleta" tamanho={15} />
      </button>
      {aberto && (
        <div className="painel-fundo" role="dialog" aria-label={t('chat.background.title')}>
          <p className="painel-fundo-titulo">{t('chat.background.heading')}</p>
          <div className="amostras-fundo" role="radiogroup" aria-label={t('chat.background.heading')}>
            {FUNDOS.map((f) => (
              // biome-ignore lint/a11y/useSemanticElements: our own swatch; the native radio does not show the background
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={atual === f.id}
                className={`amostra-fundo ${atual === f.id ? 'marcada' : ''}`}
                onClick={() => guarda(mudaFundo(prefs, escopo, conversaId, f.id as Fundo))}
              >
                <span
                  className="fundo-conversa amostra"
                  data-fundo={f.id}
                  style={{ '--fundo-cor': cor } as CSSProperties}
                />
                <span>{t(NOME_DO_FUNDO[f.id])}</span>
              </button>
            ))}
          </div>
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
