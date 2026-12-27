import { LOCAL_SPEECH_MODEL, SPEECH_VOICES, type VoiceSituation, voiceModelSize } from '@broto/types'
import { useCallback, useState } from 'react'
import { api } from '../../../client/api'
import { speech } from '../../../client/speech'
import { useAppState } from '../../../client/store'
import { currentLanguage, useT } from '../../../common/i18n'
import { useLoad } from '../../../hooks/load'
import { SPEEDS, useSpeechPreference } from '../../../hooks/speechPreference'
import { useInterval } from '../../../hooks/teamPackage'
import { Button, Label, Segmented } from '../../../primitives/base'
import { Choice } from '../../../primitives/Choice'
import { Icon } from '../../../primitives/Icon'
import { noticesNotify } from '../../../primitives/Notices'

const megabytes = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`

export function SpokenVoice() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const can = useAppState((e) => e.painel?.permissoes.includes('chaves.ia')) ?? false
  const [situation, setSituation] = useState<VoiceSituation | null>(null)
  const [playing, setPlaying] = useState(false)
  const pref = useSpeechPreference()
  const load = useCallback(
    () =>
      api
        .voz(ws)
        .then(setSituation)
        .catch(() => {}),
    [ws],
  )
  useLoad(load, [load])
  const state = situation?.fala ?? { estado: 'ausente' as const }
  useInterval(load, state.estado === 'baixando' ? 1000 : null)
  if (!situation?.localDisponivel) return null

  const attempt = async (f: () => Promise<VoiceSituation>) => {
    try {
      setSituation(await f())
    } catch (e) {
      noticesNotify((e as Error).message, { erro: true })
    }
  }
  const listen = async () => {
    setPlaying(true)
    try {
      const audio = await speech.audio(ws, {
        texto: t('settings.ai.speech.sample'),
        voz: pref.voz,
        velocidade: Number(pref.velocidade),
        rapido: true,
      })
      const el = new Audio(URL.createObjectURL(audio))
      el.onended = () => setPlaying(false)
      await el.play()
    } catch (e) {
      setPlaying(false)
      noticesNotify((e as Error).message, { erro: true })
    }
  }

  return (
    <section className="grupo-apps">
      <h3>{t('settings.ai.speech.title')}</h3>
      <p className="discreto pequeno">
        {t('settings.ai.speech.hint')} {LOCAL_SPEECH_MODEL.nome},{' '}
        {megabytes(voiceModelSize(LOCAL_SPEECH_MODEL))}.
      </p>
      <div className="pilha">
        {state.estado === 'pronto' ? (
          <p>
            <Label kind="pronto" icon="ok">
              {t('settings.ai.speech.ready')}
            </Label>
          </p>
        ) : state.estado === 'baixando' ? (
          <p className="discreto pequeno" role="status">
            <span className="girando pequeno" aria-hidden="true" /> {t('settings.ai.speech.downloading')}{' '}
            {state.total ? Math.floor((state.feitos / state.total) * 100) : 0}%
          </p>
        ) : (
          <>
            {state.estado === 'erro' && <p className="erro-texto pequeno">{state.motivo}</p>}
            {can ? (
              <Button
                tipo="principal"
                pequeno
                icone="download"
                onClick={() => attempt(() => speech.baixa(ws))}
              >
                {state.estado === 'erro' ? t('settings.ai.speech.retry') : t('settings.ai.speech.download')}
              </Button>
            ) : (
              <p className="discreto pequeno">{t('settings.ai.speech.askAdmin')}</p>
            )}
          </>
        )}
        {state.estado === 'pronto' && (
          <>
            <Choice
              label={t('settings.ai.speech.voice')}
              value={String(pref.voz)}
              options={Array.from({ length: SPEECH_VOICES }, (_, i) => ({
                valor: String(i),
                rotulo: t('settings.ai.speech.voiceN', { n: i + 1 }),
              }))}
              onChange={(v) => pref.setVoz(Number(v))}
            />
            <Segmented
              label={t('settings.ai.speech.speed')}
              value={pref.velocidade}
              options={SPEEDS.map((v) => ({
                valor: v,
                texto: `${Number(v).toLocaleString(currentLanguage())}×`,
              }))}
              onChange={pref.setVelocidade}
            />
            <span className="linha">
              <Button pequeno disabled={playing} onClick={listen}>
                <Icon name="som" size={14} />{' '}
                {playing ? t('settings.ai.speech.speaking') : t('settings.ai.speech.listen')}
              </Button>
              {can && (
                <Button pequeno tipo="fantasma" onClick={() => attempt(() => speech.apaga(ws))}>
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
