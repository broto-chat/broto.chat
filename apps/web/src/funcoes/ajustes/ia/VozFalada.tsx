import { LOCAL_SPEECH_MODEL, SPEECH_VOICES, type VoiceSituation, voiceModelSize } from '@broto/types'
import { useCallback, useState } from 'react'
import { api } from '../../../cliente/api'
import { speech } from '../../../cliente/speech'
import { useEstado } from '../../../cliente/store'
import { currentLanguage, useT } from '../../../comum/i18n'
import { useCarrega } from '../../../ganchos/carga'
import { usePreferenciaDeFala, VELOCIDADES } from '../../../ganchos/preferenciaDeFala'
import { useIntervalo } from '../../../ganchos/tempo'
import { avisa } from '../../../primitivas/Avisos'
import { Botao, Etiqueta, Segmentado } from '../../../primitivas/base'
import { Escolha } from '../../../primitivas/Escolha'
import { Icone } from '../../../primitivas/Icone'

const megas = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`

export function VozFalada() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const pode = useEstado((e) => e.painel?.permissoes.includes('chaves.ia')) ?? false
  const [situacao, setSituacao] = useState<VoiceSituation | null>(null)
  const [tocando, setTocando] = useState(false)
  const pref = usePreferenciaDeFala()
  const carrega = useCallback(
    () =>
      api
        .voz(ws)
        .then(setSituacao)
        .catch(() => {}),
    [ws],
  )
  useCarrega(carrega, [carrega])
  const estado = situacao?.fala ?? { estado: 'ausente' as const }
  useIntervalo(carrega, estado.estado === 'baixando' ? 1000 : null)
  if (!situacao?.localDisponivel) return null

  const tenta = async (f: () => Promise<VoiceSituation>) => {
    try {
      setSituacao(await f())
    } catch (e) {
      avisa((e as Error).message, { erro: true })
    }
  }
  const ouve = async () => {
    setTocando(true)
    try {
      const audio = await speech.audio(ws, {
        texto: t('settings.ai.speech.sample'),
        voz: pref.voz,
        velocidade: Number(pref.velocidade),
        rapido: true,
      })
      const el = new Audio(URL.createObjectURL(audio))
      el.onended = () => setTocando(false)
      await el.play()
    } catch (e) {
      setTocando(false)
      avisa((e as Error).message, { erro: true })
    }
  }

  return (
    <section className="grupo-apps">
      <h3>{t('settings.ai.speech.title')}</h3>
      <p className="discreto pequeno">
        {t('settings.ai.speech.hint')} {LOCAL_SPEECH_MODEL.nome}, {megas(voiceModelSize(LOCAL_SPEECH_MODEL))}.
      </p>
      <div className="pilha">
        {estado.estado === 'pronto' ? (
          <p>
            <Etiqueta papel="pronto" icone="ok">
              {t('settings.ai.speech.ready')}
            </Etiqueta>
          </p>
        ) : estado.estado === 'baixando' ? (
          <p className="discreto pequeno" role="status">
            <span className="girando pequeno" aria-hidden="true" /> {t('settings.ai.speech.downloading')}{' '}
            {estado.total ? Math.floor((estado.feitos / estado.total) * 100) : 0}%
          </p>
        ) : (
          <>
            {estado.estado === 'erro' && <p className="erro-texto pequeno">{estado.motivo}</p>}
            {pode ? (
              <Botao tipo="principal" pequeno icone="download" onClick={() => tenta(() => speech.baixa(ws))}>
                {estado.estado === 'erro' ? t('settings.ai.speech.retry') : t('settings.ai.speech.download')}
              </Botao>
            ) : (
              <p className="discreto pequeno">{t('settings.ai.speech.askAdmin')}</p>
            )}
          </>
        )}
        {estado.estado === 'pronto' && (
          <>
            <Escolha
              rotulo={t('settings.ai.speech.voice')}
              valor={String(pref.voz)}
              opcoes={Array.from({ length: SPEECH_VOICES }, (_, i) => ({
                valor: String(i),
                rotulo: t('settings.ai.speech.voiceN', { n: i + 1 }),
              }))}
              muda={(v) => pref.setVoz(Number(v))}
            />
            <Segmentado
              rotulo={t('settings.ai.speech.speed')}
              valor={pref.velocidade}
              opcoes={VELOCIDADES.map((v) => ({
                valor: v,
                texto: `${Number(v).toLocaleString(currentLanguage())}×`,
              }))}
              muda={pref.setVelocidade}
            />
            <span className="linha">
              <Botao pequeno disabled={tocando} onClick={ouve}>
                <Icone nome="som" tamanho={14} />{' '}
                {tocando ? t('settings.ai.speech.speaking') : t('settings.ai.speech.listen')}
              </Botao>
              {pode && (
                <Botao pequeno tipo="fantasma" onClick={() => tenta(() => speech.apaga(ws))}>
                  {t('settings.ai.speech.delete')}
                </Botao>
              )}
            </span>
          </>
        )}
      </div>
    </section>
  )
}
