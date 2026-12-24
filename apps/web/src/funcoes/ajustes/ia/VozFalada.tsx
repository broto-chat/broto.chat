import { LOCAL_SPEECH_MODEL, SPEECH_VOICES, type VoiceSituation, voiceModelSize } from '@broto/types'
import { useCallback, useState } from 'react'
import { api } from '../../../cliente/api'
import { speech } from '../../../cliente/speech'
import { useEstado } from '../../../cliente/store'
import { currentLanguage, useT } from '../../../comum/i18n'
import { useLoad } from '../../../ganchos/load'
import { SPEEDS, useSpeechPreference } from '../../../ganchos/speechPreference'
import { useInterval } from '../../../ganchos/time'
import { Button, Label, Segmented } from '../../../primitivas/base'
import { Choice } from '../../../primitivas/Choice'
import { Icon } from '../../../primitivas/Icon'
import { noticesNotify } from '../../../primitivas/Notices'

const megas = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`

export function VozFalada() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const pode = useEstado((e) => e.painel?.permissoes.includes('chaves.ia')) ?? false
  const [situacao, setSituacao] = useState<VoiceSituation | null>(null)
  const [tocando, setTocando] = useState(false)
  const pref = useSpeechPreference()
  const carrega = useCallback(
    () =>
      api
        .voz(ws)
        .then(setSituacao)
        .catch(() => {}),
    [ws],
  )
  useLoad(carrega, [carrega])
  const estado = situacao?.fala ?? { estado: 'ausente' as const }
  useInterval(carrega, estado.estado === 'baixando' ? 1000 : null)
  if (!situacao?.localDisponivel) return null

  const tenta = async (f: () => Promise<VoiceSituation>) => {
    try {
      setSituacao(await f())
    } catch (e) {
      noticesNotify((e as Error).message, { erro: true })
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
      noticesNotify((e as Error).message, { erro: true })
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
            <Label papel="pronto" icone="ok">
              {t('settings.ai.speech.ready')}
            </Label>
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
              <Button tipo="principal" pequeno icone="download" onClick={() => tenta(() => speech.baixa(ws))}>
                {estado.estado === 'erro' ? t('settings.ai.speech.retry') : t('settings.ai.speech.download')}
              </Button>
            ) : (
              <p className="discreto pequeno">{t('settings.ai.speech.askAdmin')}</p>
            )}
          </>
        )}
        {estado.estado === 'pronto' && (
          <>
            <Choice
              rotulo={t('settings.ai.speech.voice')}
              valor={String(pref.voz)}
              opcoes={Array.from({ length: SPEECH_VOICES }, (_, i) => ({
                valor: String(i),
                rotulo: t('settings.ai.speech.voiceN', { n: i + 1 }),
              }))}
              muda={(v) => pref.setVoz(Number(v))}
            />
            <Segmented
              rotulo={t('settings.ai.speech.speed')}
              valor={pref.velocidade}
              opcoes={SPEEDS.map((v) => ({
                valor: v,
                texto: `${Number(v).toLocaleString(currentLanguage())}×`,
              }))}
              muda={pref.setVelocidade}
            />
            <span className="linha">
              <Button pequeno disabled={tocando} onClick={ouve}>
                <Icon nome="som" tamanho={14} />{' '}
                {tocando ? t('settings.ai.speech.speaking') : t('settings.ai.speech.listen')}
              </Button>
              {pode && (
                <Button pequeno tipo="fantasma" onClick={() => tenta(() => speech.apaga(ws))}>
                  {t('settings.ai.speech.delete')}
                </Button>
              )}
            </span>
          </>
        )}
      </div>
    </section>
  )
}
