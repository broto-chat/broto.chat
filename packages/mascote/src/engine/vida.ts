/**
 * The life layer: breathing, blinking and wandering the gaze. All pure functions of
 * time, with no state.
 *
 * The schedules are drawn ONCE, with a fixed seed, and repeated in a cycle. Long cycles
 * (blinks every 60 s, saccades every 47 s, numbers coprime with
 * breathing) so that nobody notices the repetition.
 */
import { clamp, curves, frac, baseDraw, TAU } from './base'

/* ------------------------------------------------------------ respirar */

/** Breathing: the body grows vertically and thins a little horizontally. */
export function breathe(t: number, period = 3.4, amplitude = 0.013) {
  const s = Math.sin((t / period) * TAU)
  return { sx: 1 - amplitude * 0.55 * s, sy: 1 + amplitude * s, y: -amplitude * 0.4 * s }
}

/* ------------------------------------------------------------ piscar */

const BLINK_CYCLE = 60
/** blink durations, in seconds: close fast, hold, open slowly */
const CLOSE = 0.07
const HOLD = 0.035
const OPEN = 0.12
/** minimum opening: a closed eye is still a line */
export const CLOSED = 0.07

const BLINKS: number[] = (() => {
  const r = baseDraw(1907)
  const out: number[] = []
  // the first blink comes after the showcase poses (all before 1.5 s)
  let t = 1.6
  while (t < BLINK_CYCLE - 1) {
    out.push(t)
    // 18% of the time it blinks twice in a row
    if (r() < 0.18) out.push(t + 0.27)
    t += 1.9 + r() * 2.7
  }
  return out
})()

function blinkShape(dt: number): number {
  if (dt < 0) return 1
  if (dt < CLOSE) return 1 - (1 - CLOSED) * curves.entrada(dt / CLOSE)
  if (dt < CLOSE + HOLD) return CLOSED
  const a = dt - CLOSE - HOLD
  if (a < OPEN) return CLOSED + (1 - CLOSED) * curves.saida(a / OPEN)
  return 1
}

/** Eye opening from the automatic blink: 1 open, `FECHADO` closed. */
export function blink(t: number): number {
  const local = frac(t / BLINK_CYCLE) * BLINK_CYCLE
  let smaller = 1
  for (const p of BLINKS) {
    const dt = local - p
    if (dt < -0.01) break
    if (dt < CLOSE + HOLD + OPEN) smaller = Math.min(smaller, blinkShape(dt))
  }
  return smaller
}

/**
 * A blink made to order (little wink, state entry): closes at `inicio`
 * and reopens at its own pace.
 */
export const blinkIn = (t: number, start: number) => blinkShape(t - start)

/* ------------------------------------------------------------ sacadas */

/**
 * Idle gaze in saccades: the eye stops, holds, and JUMPS to the next point.
 *
 * The jump is ballistic, fast and without floating: an eye that slowly slides between two
 * points looks like it is drifting. So the transition lasts `SALTO` and uses a strong ease-out.
 * Between one point and another, a minimal tremor so the gaze is never dead.
 */
const GLANCE_CYCLE = 47
const JUMP = 0.085

interface Fixation {
  em: number
  guinada: number
  arfagem: number
}

const GLANCES: Fixation[] = (() => {
  const r = baseDraw(2311)
  const out: Fixation[] = [{ em: 0, guinada: 0, arfagem: 0 }]
  let t = 0.6 + r() * 0.8
  while (t < GLANCE_CYCLE - 1.2) {
    // a third of the time it goes back to the center: that is where a face looks most
    const center = r() < 0.34
    out.push({
      em: t,
      guinada: center ? 0 : (r() * 2 - 1) * 0.26,
      arfagem: center ? 0 : (r() * 2 - 1) * 0.14
    })
    t += 0.7 + r() * 1.9
  }
  out.push({ em: GLANCE_CYCLE - 0.4, guinada: 0, arfagem: 0 })
  return out
})()

/** Where the idle gaze points at instant `t`, in radians. */
export function glance(t: number): { guinada: number; arfagem: number } {
  const local = frac(t / GLANCE_CYCLE) * GLANCE_CYCLE
  let i = 0
  while (i + 1 < GLANCES.length && GLANCES[i + 1]!.em <= local) i++
  const current = GLANCES[i]!
  const previous = GLANCES[(i - 1 + GLANCES.length) % GLANCES.length]!
  const p = curves.saidaForte(clamp((local - current.em) / JUMP))
  const tremor = Math.sin(t * 7.3) * 0.004 + Math.sin(t * 11.9) * 0.003
  return {
    guinada: previous.guinada + (current.guinada - previous.guinada) * p + tremor,
    arfagem: previous.arfagem + (current.arfagem - previous.arfagem) * p + tremor * 0.6
  }
}

/* ------------------------------------------------------------ olhar seguindo */

/** Time constant of the gaze pursuit, in seconds (~63% of the way). */
export const CHASE = 0.11
/** Target jump, in radians, from which the eye jumps instead of following. */
export const HOP = 0.55

/**
 * One step of the smooth gaze pursuit, independent of the frame rate. A target
 * that moves slowly is followed; one that teleports (pointer coming back to the
 * window) is reached in a jump, as a real eye does.
 */
export function chase(
  current: { guinada: number; arfagem: number },
  target: { guinada: number; arfagem: number },
  dt: number,
  constant = CHASE
) {
  const leap = Math.hypot(target.guinada - current.guinada, target.arfagem - current.arfagem)
  const f = leap > HOP || constant <= 0 ? 1 : 1 - Math.exp(-Math.max(0, dt) / constant)
  return {
    guinada: current.guinada + (target.guinada - current.guinada) * f,
    arfagem: current.arfagem + (target.arfagem - current.arfagem) * f
  }
}
