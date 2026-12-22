/**
 * The life layer: breathing, blinking and wandering the gaze. All pure functions of
 * time, with no state.
 *
 * The schedules are drawn ONCE, with a fixed seed, and repeated in a cycle. Long cycles
 * (blinks every 60 s, saccades every 47 s, numbers coprime with
 * breathing) so that nobody notices the repetition.
 */
import { clamp, curvas, frac, sorteio, TAU } from './base'

/* ------------------------------------------------------------ respirar */

/** Breathing: the body grows vertically and thins a little horizontally. */
export function respira(t: number, periodo = 3.4, amplitude = 0.013) {
  const s = Math.sin((t / periodo) * TAU)
  return { sx: 1 - amplitude * 0.55 * s, sy: 1 + amplitude * s, y: -amplitude * 0.4 * s }
}

/* ------------------------------------------------------------ piscar */

const CICLO_PISCADA = 60
/** blink durations, in seconds: close fast, hold, open slowly */
const FECHA = 0.07
const SEGURA = 0.035
const ABRE = 0.12
/** minimum opening: a closed eye is still a line */
export const FECHADO = 0.07

const PISCADAS: number[] = (() => {
  const r = sorteio(1907)
  const out: number[] = []
  // the first blink comes after the showcase poses (all before 1.5 s)
  let t = 1.6
  while (t < CICLO_PISCADA - 1) {
    out.push(t)
    // 18% of the time it blinks twice in a row
    if (r() < 0.18) out.push(t + 0.27)
    t += 1.9 + r() * 2.7
  }
  return out
})()

function formaDaPiscada(dt: number): number {
  if (dt < 0) return 1
  if (dt < FECHA) return 1 - (1 - FECHADO) * curvas.entrada(dt / FECHA)
  if (dt < FECHA + SEGURA) return FECHADO
  const a = dt - FECHA - SEGURA
  if (a < ABRE) return FECHADO + (1 - FECHADO) * curvas.saida(a / ABRE)
  return 1
}

/** Eye opening from the automatic blink: 1 open, `FECHADO` closed. */
export function piscada(t: number): number {
  const local = frac(t / CICLO_PISCADA) * CICLO_PISCADA
  let menor = 1
  for (const p of PISCADAS) {
    const dt = local - p
    if (dt < -0.01) break
    if (dt < FECHA + SEGURA + ABRE) menor = Math.min(menor, formaDaPiscada(dt))
  }
  return menor
}

/**
 * A blink made to order (little wink, state entry): closes at `inicio`
 * and reopens at its own pace.
 */
export const piscadaEm = (t: number, inicio: number) => formaDaPiscada(t - inicio)

/* ------------------------------------------------------------ sacadas */

/**
 * Idle gaze in saccades: the eye stops, holds, and JUMPS to the next point.
 *
 * The jump is ballistic, fast and without floating: an eye that slowly slides between two
 * points looks like it is drifting. So the transition lasts `SALTO` and uses a strong ease-out.
 * Between one point and another, a minimal tremor so the gaze is never dead.
 */
const CICLO_SACADA = 47
const SALTO = 0.085

interface Fixacao {
  em: number
  guinada: number
  arfagem: number
}

const SACADAS: Fixacao[] = (() => {
  const r = sorteio(2311)
  const out: Fixacao[] = [{ em: 0, guinada: 0, arfagem: 0 }]
  let t = 0.6 + r() * 0.8
  while (t < CICLO_SACADA - 1.2) {
    // a third of the time it goes back to the center: that is where a face looks most
    const centro = r() < 0.34
    out.push({
      em: t,
      guinada: centro ? 0 : (r() * 2 - 1) * 0.26,
      arfagem: centro ? 0 : (r() * 2 - 1) * 0.14
    })
    t += 0.7 + r() * 1.9
  }
  out.push({ em: CICLO_SACADA - 0.4, guinada: 0, arfagem: 0 })
  return out
})()

/** Where the idle gaze points at instant `t`, in radians. */
export function sacada(t: number): { guinada: number; arfagem: number } {
  const local = frac(t / CICLO_SACADA) * CICLO_SACADA
  let i = 0
  while (i + 1 < SACADAS.length && SACADAS[i + 1]!.em <= local) i++
  const atual = SACADAS[i]!
  const anterior = SACADAS[(i - 1 + SACADAS.length) % SACADAS.length]!
  const p = curvas.saidaForte(clamp((local - atual.em) / SALTO))
  const tremor = Math.sin(t * 7.3) * 0.004 + Math.sin(t * 11.9) * 0.003
  return {
    guinada: anterior.guinada + (atual.guinada - anterior.guinada) * p + tremor,
    arfagem: anterior.arfagem + (atual.arfagem - anterior.arfagem) * p + tremor * 0.6
  }
}

/* ------------------------------------------------------------ olhar seguindo */

/** Time constant of the gaze pursuit, in seconds (~63% of the way). */
export const PERSEGUE = 0.11
/** Target jump, in radians, from which the eye jumps instead of following. */
export const PULO = 0.55

/**
 * One step of the smooth gaze pursuit, independent of the frame rate. A target
 * that moves slowly is followed; one that teleports (pointer coming back to the
 * window) is reached in a jump, as a real eye does.
 */
export function persegue(
  atual: { guinada: number; arfagem: number },
  alvo: { guinada: number; arfagem: number },
  dt: number,
  constante = PERSEGUE
) {
  const salto = Math.hypot(alvo.guinada - atual.guinada, alvo.arfagem - atual.arfagem)
  const f = salto > PULO || constante <= 0 ? 1 : 1 - Math.exp(-Math.max(0, dt) / constante)
  return {
    guinada: atual.guinada + (alvo.guinada - atual.guinada) * f,
    arfagem: atual.arfagem + (alvo.arfagem - atual.arfagem) * f
  }
}
