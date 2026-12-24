import { usePreference } from './preference'

export const SPEEDS = ['0.75', '1', '1.25', '1.5', '2'] as const
export type Speed = (typeof SPEEDS)[number]

export function useSpeechPreference() {
  const [voice, setVoice] = usePreference('fala-voz', 0)
  const [speed, setSpeed] = usePreference<Speed>('fala-velocidade', '1')
  return { voz: voice, setVoz: setVoice, velocidade: speed, setVelocidade: setSpeed }
}
