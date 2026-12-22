import type { Agente } from '@broto/tipos'
import { useRef, useState } from 'react'
import { api } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { EstadoMaquina, maquinaDoAgente } from '../../comum/maquinas'
import { TelaAoVivo } from '../../comum/TelaAoVivo'
import { aprovo } from '../../comum/time'
import { useVisivel } from '../../ganchos/dom'
import { useMiniaturaDaTela } from '../../ganchos/telaRemota'
import { Broto } from '../../primitivas/Broto'
import { Botao } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { UsoDaTela } from './UsoDaTela'

export function ComputadorDoAgente({ agente }: { agente: Agente }) {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  const maquinaId = useEstado((e) => maquinaDoAgente(agente, e.painel?.workspace))
  const tela = useEstado((e) => (maquinaId ? e.telas[`${maquinaId}:${agente.id}`] : undefined))
  const [modo, setModo] = useState<'nada' | 'assistir' | 'assumir'>('assistir')
  const [aviso, setAviso] = useState('')
  const [grande, setGrande] = useState(false)
  if (!painel) return null
  const ws = painel.workspace.id
  const m = painel.maquinas.find((x) => x.id === maquinaId)
  const outraPessoa = tela?.assumidaPor && tela.assumidaPor !== conta?.pessoa?.id
  const eu = conta?.pessoa?.id ?? ''
  const possoAssumir = painel.permissoes.includes('maquinas.gerenciar') || aprovo(painel, eu, agente)
  const padrao = painel.maquinas.find((x) => x.id === painel.workspace.ajustes.maquinaPadraoId)
  const nomeDe = (id: string) => painel.membros.find((p) => p.id === id)?.nome ?? t('chat.computer.someone')

  return (
    <div className="computador-agente">
      <label className="campo-painel">
        <span>{t('chat.computer.machine')}</span>
        <Escolha
          rotulo={t('chat.computer.machine')}
          cheia
          desativado={painel.cargo === 'membro'}
          valor={agente.maquinaId ?? ''}
          opcoes={[
            {
              valor: '',
              rotulo: padrao
                ? t('chat.computer.teamDefaultNamed', { nome: padrao.nome })
                : t('chat.computer.teamDefault'),
              sub: padrao ? t('chat.computer.changeIn') : t('chat.computer.noneYet'),
            },
            ...painel.maquinas.map((x) => ({
              valor: x.id,
              rotulo: x.nome,
              sub: x.estado === 'connected' ? t('chat.computer.on') : t('chat.computer.off'),
              marca: <span className={`ponto-estado ${x.estado === 'connected' ? 'ligado' : ''}`} />,
            })),
          ]}
          muda={(v) => api.mudaAgente(ws, agente.id, { maquinaId: v || null })}
        />
      </label>
      {painel.maquinas.length === 0 && <p className="discreto pequeno">{t('chat.computer.noMachines')}</p>}

      {m && (
        <>
          <div className="linha computador-topo">
            <EstadoMaquina m={m} />
            <span className="espaco" />
            {tela && tela.assistindo > 0 && (
              <span className="discreto pequeno">{t('chat.computer.watching', { n: tela.assistindo })}</span>
            )}
          </div>
          {m.estado === 'connected' && m.sistema?.tela ? (
            <>
              <UsoDaTela maquinaId={m.id} agenteId={agente.id} />
              {modo !== 'nada' && !(outraPessoa && modo === 'assumir') ? (
                <TelaAoVivo
                  key={modo}
                  maquinaId={m.id}
                  agenteId={agente.id}
                  assumir={modo === 'assumir'}
                  aoCair={(t) => setAviso(t)}
                />
              ) : (
                <button type="button" className="tela-parada" onClick={() => setModo('assistir')}>
                  <Icone nome="play" tamanho={18} /> {t('chat.computer.watchScreen', { nome: agente.nome })}
                </button>
              )}
              {outraPessoa && tela?.assumidaPor && (
                <p className="papel-texto-atencao pequeno">
                  {t('chat.computer.someoneUsing', { nome: nomeDe(tela.assumidaPor) })}
                </p>
              )}
              <div className="linha computador-acoes">
                {modo === 'assumir' ? (
                  <Botao pequeno tipo="principal" icone="desfazer" onClick={() => setModo('assistir')}>
                    {t('chat.computer.handBackTo', { nome: agente.nome })}
                  </Botao>
                ) : (
                  <Botao
                    pequeno
                    tipo="secundario"
                    icone="lapis"
                    disabled={Boolean(outraPessoa) || !possoAssumir}
                    title={
                      possoAssumir ? undefined : t('chat.computer.onlyCaretakers', { nome: agente.nome })
                    }
                    onClick={() => {
                      setAviso('')
                      setModo('assumir')
                    }}
                  >
                    {t('chat.computer.takeOver')}
                  </Botao>
                )}
                {modo !== 'nada' && (
                  <>
                    <Botao pequeno tipo="fantasma" icone="externo" onClick={() => setGrande(true)}>
                      {t('chat.computer.enlarge')}
                    </Botao>
                    <Botao pequeno tipo="fantasma" onClick={() => setModo('nada')}>
                      {t('chat.computer.close')}
                    </Botao>
                  </>
                )}
              </div>
              {grande && modo !== 'nada' && (
                // biome-ignore lint/a11y/noStaticElementInteractions: clicking outside closes; Esc too
                <div
                  className="fundo-modal"
                  onMouseDown={(e) => e.target === e.currentTarget && setGrande(false)}
                >
                  <div className="tela-grande">
                    <div className="linha tela-grande-topo">
                      <Broto
                        cor={agente.cor}
                        agenteId={agente.id}
                        estado={agente.estado}
                        expressao={agente.expressao}
                        tamanho={24}
                      />
                      <strong>{t('chat.computer.screenOf', { nome: agente.nome })}</strong>
                      <span className="discreto pequeno">
                        {modo === 'assumir'
                          ? t('chat.computer.youControl')
                          : t('chat.computer.watchingShort')}
                      </span>
                      <span className="espaco" />
                      {modo === 'assumir' ? (
                        <Botao pequeno tipo="principal" icone="desfazer" onClick={() => setModo('assistir')}>
                          {t('chat.computer.handBack')}
                        </Botao>
                      ) : (
                        <Botao
                          pequeno
                          icone="lapis"
                          disabled={Boolean(outraPessoa) || !possoAssumir}
                          onClick={() => setModo('assumir')}
                        >
                          {t('chat.computer.takeOver')}
                        </Botao>
                      )}
                      <button
                        type="button"
                        className="topo-botao"
                        aria-label={t('chat.computer.close')}
                        onClick={() => setGrande(false)}
                      >
                        <Icone nome="x" tamanho={16} />
                      </button>
                    </div>
                    <TelaAoVivo
                      key={`g${modo}`}
                      maquinaId={m.id}
                      agenteId={agente.id}
                      assumir={modo === 'assumir'}
                    />
                  </div>
                </div>
              )}
              <p className="discreto pequeno">
                {modo === 'assumir'
                  ? t('chat.computer.controlNote', { nome: agente.nome })
                  : t('chat.computer.watchNote')}
              </p>
              {aviso && <p className="erro-texto pequeno">{aviso}</p>}
            </>
          ) : m.estado === 'connected' ? (
            <p className="discreto pequeno">{t('chat.computer.noScreen')}</p>
          ) : (
            <p className="discreto pequeno">{t('chat.computer.machineOff')}</p>
          )}
        </>
      )}
    </div>
  )
}

async function temConteudo(img: HTMLImageElement) {
  const c = document.createElement('canvas')
  c.width = 16
  c.height = 10
  const g = c.getContext('2d')
  if (!g) return true
  g.drawImage(img, 0, 0, 16, 10)
  const px = g.getImageData(0, 0, 16, 10).data
  let min = 255
  let max = 0
  for (let i = 0; i < px.length; i += 4) {
    const l = ((px[i] ?? 0) + (px[i + 1] ?? 0) + (px[i + 2] ?? 0)) / 3
    if (l < min) min = l
    if (l > max) max = l
  }
  return max - min > 6
}

export function MiniaturaTela({ agente, abre }: { agente: Agente; abre: () => void }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const m = useEstado((e) =>
    e.painel?.maquinas.find((x) => x.id === maquinaDoAgente(agente, e.painel?.workspace)),
  )
  const caixa = useRef<HTMLButtonElement>(null)
  const visivel = useVisivel(caixa)
  const trabalhando =
    agente.estado === 'trabalhando' || agente.estado === 'pensando' || agente.estado === 'esperando'
  const ligada = Boolean(m && m.estado === 'connected' && m.sistema?.tela)
  const maquinaId = m?.id

  const foto = useMiniaturaDaTela({
    url: ligada && maquinaId && visivel ? api.urlMiniaturaTela(ws, maquinaId, agente.id) : null,
    aCada: trabalhando ? 2500 : 15_000,
    temConteudo,
  })

  if (!ligada) return null
  return (
    <button
      ref={caixa}
      type="button"
      className="miniatura-tela"
      onClick={abre}
      aria-label={t('chat.computer.openScreen', { nome: agente.nome })}
    >
      <span className="miniatura-repouso" aria-hidden="true">
        <span className="repouso-barra" />
        <span className="repouso-doca">
          <span />
          <span />
          <span />
        </span>
      </span>
      {foto && <img src={foto} alt="" className="miniatura-foto" />}
      <span className="miniatura-rotulo">
        {trabalhando && <span className="ponto-vivo" />} {t('chat.computer.screenOf', { nome: agente.nome })}
      </span>
    </button>
  )
}
