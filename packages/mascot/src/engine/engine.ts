/**
 * The Broto engine.
 *
 * `amostra(t)` says how the Broto is at instant `t`. It reads only what was
 * agreed beforehand (current and previous action, expression, gaze aim) and the clock
 * it receives: it stores nothing, it does not read `Date.now()`. That is why the same call
 * always returns the same frame, and the page can freeze, rewind and export.
 *
 * The only state that evolves on its own is the gaze aim that follows the
 * pointer: it chases the target, and a chase depends on the previous frame.
 * It stays isolated in `mira()`, called by the renderer before sampling.
 */
import { apply, clamp, type Point, curves, scale, rotate, inverse, lerp, multiply, R, translate, svgMatrix, type Matrix } from './base'
import { BY_ACCESSORY_ID, DEFAULT_ACCESSORY, measuresOf, type AccessoryId } from './accessories'
import { HAT_ANGLES, HAT_PITCHES } from './dHats3'
import { STATE_BY_ID, type PoseAction, type StateId } from './actions'
import { mixExpression, NEUTRAL, type Expression } from './expressions'
import { bodyPath, outline, REST_BODY, mixBody, flowerRadius, type PoseBody } from './shape'
import type { Mark } from './marks'
import {
  MAX_PITCH,
  eyePath,
  MAX_YAW,
  eyeMatrix,
  mixEye,
  mixPair,
  type EyeShape,
  type EyePair
} from './eyes'
import { reactionWeight, BY_REACTION_ID, type DefReaction } from './reactions'
import { chase, blink, glance, CHASE } from './life'

export interface Look {
  guinada: number
  arfagem: number
}

/** A frame ready to draw. Coordinates in the viewBox (±158). */
export interface Board {
  corpo: string
  alphaCorpo: number
  /** 3D turn of the body: x and y from -0.7 to 0.7, ox/oy the offset in units */
  giro: { x: number; y: number; ox: number; oy: number }
  olhos: { d: string; matriz: string; m: Matrix }[]
  /** center of the marks: the jumping body takes the marks along */
  ancora: { x: number; y: number }
  atras: Mark[]
  frente: Mark[]
  /** shadow on the ground: center x and scale (shrinks when the body rises) */
  sombra: { x: number; s: number }
  /**
   * hat on top of the flower, already in place; `null` with no accessory. The matrix puts
   * the hat drawing (its box in `CAIXA_CHAPEU`) on the body; the turn and the pitch say
   * in what pose to draw the 3D hat, and `vistas`, which pictures to use without 3D. `base` is the
   * base of the hat in its frame, column by column (`colunasBase` of the measures),
   * for the current turn and pitch; `fundo`, the base in the middle (lying down, the front rises).
   */
  acessorio: {
    matriz: string
    m: Matrix
    /** 3D hat pose, in degrees: head turn and pitch (negative looking up) */
    giro: number
    arfagem: number
    vistas: SeenHat[]
    fundo: number
    base: number[]
    /**
     * the head in the hat frame (y down): center and radii of the body's ellipse,
     * and its real silhouette (x and y in sequence)
     */
    cabeca: { x: number; y: number; rx: number; ry: number; silhueta: number[] }
  } | null
}

interface Resolved {
  corpo: PoseBody
  olhar: Look
  olhos: EyePair
  abertura: [number, number]
  pisca: number
  vagueia: number
  segue: number
  atras: Mark[]
  frente: Mark[]
}

/**
 * A hat picture to show when it is not drawn live (guide, without
 * WebGL): `i` is the index in `HAT_ANGLES`, `a` the opacity. Between two angles,
 * the lower one stays whole and the upper one fades in gradually: nothing is transparent
 * in the middle of the swap.
 */
export interface SeenHat {
  i: number
  a: number
}

/** Fractional position of `v` in an increasing list: lower index and fraction up to the upper one. */
function between(list: number[], v: number): [number, number] {
  const step = (list[list.length - 1]! - list[0]!) / (list.length - 1)
  const f = clamp((v - list[0]!) / step, 0, list.length - 1)
  const i = Math.min(Math.floor(f), list.length - 2)
  return [i, f - i]
}

/** Head turn in degrees, as the hat is photographed and drawn: 0.7 of turn is the last angle. */
const spinDegrees = (g: number) => clamp(g / 0.7, -1, 1) * HAT_ANGLES[HAT_ANGLES.length - 1]!

/** The hat pictures for head turn `g` (-0.7 to 0.7, the same as the body). */
function spinSeen(g: number): SeenHat[] {
  const [c, fc] = between(HAT_ANGLES, spinDegrees(g))
  if (fc > 0.98) return [{ i: c + 1, a: 1 }]
  return fc < 0.02 ? [{ i: c, a: 1 }] : [{ i: c, a: 1 }, { i: c + 1, a: fc }]
}

/**
 * The hat base column by x column (the `colunasBase` of the measures) for the current turn
 * and pitch, among the four neighboring pictures. Column with no hat: -999.
 */
function seenBase(med: { colunasBase: number[]; basePorVista: number[] }, g: number, arf: number): number[] {
  const n = HAT_ANGLES.length
  const k = med.colunasBase.length
  const [c, fc] = between(HAT_ANGLES, spinDegrees(g))
  const [l, fl] = between(HAT_PITCHES, arf)
  const photo = (li: number, ci: number, x: number) => med.basePorVista[(li * n + ci) * k + x]!
  // where one of the pictures has no hat, the other applies: the base never vanishes mid-swap
  const mix = (a: number, b: number, f: number) => (a <= -999 ? b : b <= -999 ? a : lerp(a, b, f))
  return med.colunasBase.map((_, x) =>
    mix(mix(photo(l, c, x), photo(l, c + 1, x), fc), mix(photo(l + 1, c, x), photo(l + 1, c + 1, x), fc), fl)
  )
}

/** The hat base at position `x` of its frame (-999 where there is no hat). */
export function baseIn(columns: number[], base: number[], x: number): number {
  const step = columns[1]! - columns[0]!
  const f = (x - columns[0]!) / step
  if (f < -0.5 || f > columns.length - 0.5) return -999
  const i = clamp(Math.floor(f), 0, columns.length - 2)
  const t = clamp(f - i, 0, 1)
  const a = base[i]!
  const b = base[i + 1]!
  // near the tip, the column that has a hat applies (the lower of the two, to be safe)
  if (a <= -999 || b <= -999) return Math.max(a, b)
  return lerp(a, b, t)
}

/** Head radius to hide the hat behind it: the mean radius of the flower (0.9 to 1.06). */
const HEAD_RADIUS = 0.98

/** Minimum space between the hat base and the top of the eyes. */
const EYE_SLACK = 0.04 * R

/** The corners of an eye's box in the body frame (the capsule, already projected). */
function eyeCorners(f: EyeShape, side: -1 | 1, yaw: number, pitch: number, opening: number): Point[] {
  const m = eyeMatrix(f, side, yaw, pitch, opening)
  const w = (f.w * R) / 2
  const h = (Math.max(f.h * (1 - 0.15 * f.sorriso), f.w) * R) / 2
  return [-w, w].flatMap((x) => [-h, h].map((y) => apply(m, { x, y })))
}

/** Duration of the expression swap. */
const SWAP_EXPRESSION = 0.35

export class Engine {
  private atual: StateId
  private desde = 0
  private anterior: { id: StateId; desde: number } | null = null
  private congelada: Resolved | null = null

  private expr: Expression
  private chapeu: AccessoryId = DEFAULT_ACCESSORY
  /** reaction in progress: starts at `desde` and ends by itself after its duration */
  private reacao: { def: DefReaction; desde: number } | null = null
  /**
   * Offset of the blink and saccade schedule, in seconds. The schedule has a fixed
   * seed (reproducible export); with different offsets, several Brotos on the
   * same screen do not blink or look the same way at the same time.
   */
  private defasagem = 0
  private exprAntes: Expression | null = null
  private exprDesde = 0

  /** gaze aim that follows the pointer, and how much it weighs (0 to 1) */
  private miraAtual: Look = { guinada: 0, arfagem: 0 }
  private peso = 0
  private ultimaMira: number | null = null

  constructor(state: StateId = 'idle', expression: Expression | null = null) {
    this.atual = state
    this.expr = expression ?? NEUTRAL
  }

  /**
   * Gives this Broto its own blink and saccade schedule: the same `semente`
   * always gives the same schedule, different seeds give different schedules. 0 is the
   * default schedule.
   */
  setSeed(seed: number) {
    // irrational step: neighboring seeds land at well-separated points of the schedule
    this.defasagem = seed ? ((Math.abs(seed) * 97.31) % 600) + 13.7 : 0
  }

  /** Swaps the accessory. No transition: the hat appears or vanishes at once. */
  setAccessory(id: string | null) {
    this.chapeu = BY_ACCESSORY_ID.has(id ?? '') ? (id as AccessoryId) : DEFAULT_ACCESSORY
  }

  get acessorio(): AccessoryId {
    return this.chapeu
  }

  get state(): StateId {
    return this.atual
  }

  /** Action swap at instant `t`, with transition. */
  setState(id: StateId, t: number) {
    if (id === this.atual) return
    const def = STATE_BY_ID.get(this.atual)!
    // swapping in the middle of a transition: starts from what was on screen, frozen
    this.congelada = this.anterior && t - this.desde < def.morph ? this.resolve(t) : null
    this.anterior = { id: this.atual, desde: this.desde }
    this.atual = id
    this.desde = t
  }

  /** Swap with no transition or history (rewinding the tape, for example). */
  reset(id: StateId, t: number) {
    this.atual = id
    this.desde = t
    this.anterior = null
    this.congelada = null
  }

  /** Expression swap; `imediato` skips the transition (frozen drawing). */
  setExpression(e: Expression | null, t: number, immediate = false) {
    const fresh = e ?? NEUTRAL
    if (fresh.id === this.expr.id) return
    this.exprAntes = immediate ? null : this.expressionIn(t)
    this.expr = fresh
    this.exprDesde = t
  }

  /**
   * Points the gaze at `alvo` (radians) or releases it (`null`). Called every frame
   * by the renderer while the gaze follows something; the chase is smooth and
   * independent of the frame rate.
   */
  aim(target: Look | null, t: number, constant = CHASE) {
    const dt = this.ultimaMira === null ? 0 : t - this.ultimaMira
    this.ultimaMira = t
    const destination = target ?? { guinada: 0, arfagem: 0 }
    this.miraAtual = target || this.peso > 0 ? chase(this.miraAtual, destination, dt, constant) : destination
    const k = constant <= 0 ? 1 : 1 - Math.exp(-Math.max(0, dt) / (constant * 2.5))
    this.peso = lerp(this.peso, target ? 1 : 0, k)
    if (!target && this.peso < 0.002) this.peso = 0
  }

  private expressionIn(t: number): Expression {
    if (!this.exprAntes) return this.expr
    const p = clamp((t - this.exprDesde) / SWAP_EXPRESSION)
    if (p >= 1) return this.expr
    return mixExpression(this.exprAntes, this.expr, curves.saida(p))
  }

  private resolveAction(id: StateId, local: number, e: Expression): Resolved {
    const def = STATE_BY_ID.get(id)!
    const p: PoseAction = def.pose(Math.max(0, local), e, this.chapeu !== 'nenhum')
    return {
      corpo: { ...REST_BODY, ...p.corpo },
      olhar: p.olhar ?? e.olhar,
      olhos: p.olhos ?? e.olhos,
      abertura: p.abertura ?? [1, 1],
      pisca: (p.pisca ?? true) ? 1 : 0,
      vagueia: p.vagueia ?? 0,
      segue: def.baseFace ? 1 : 0,
      atras: p.atras ?? [],
      frente: p.frente ?? []
    }
  }

  /** The composed pose at instant `t`: current action blended with the previous one. */
  private resolve(t: number): Resolved {
    const e = this.expressionIn(t)
    const now = this.resolveAction(this.atual, t - this.desde, e)
    if (!this.anterior) return now
    const def = STATE_BY_ID.get(this.atual)!
    const w = def.morph > 0 ? curves.saida(clamp((t - this.desde) / def.morph)) : 1
    if (w >= 1) return now
    const before = this.congelada ?? this.resolveAction(this.anterior.id, t - this.anterior.desde, e)
    const fade = (m: Mark[], a: number): Mark[] => m.map((x) => ({ ...x, a: x.a * a }))
    return {
      corpo: mixBody(before.corpo, now.corpo, w),
      olhar: {
        guinada: lerp(before.olhar.guinada, now.olhar.guinada, w),
        arfagem: lerp(before.olhar.arfagem, now.olhar.arfagem, w)
      },
      olhos: mixPair(before.olhos, now.olhos, w),
      abertura: [lerp(before.abertura[0], now.abertura[0], w), lerp(before.abertura[1], now.abertura[1], w)],
      pisca: lerp(before.pisca, now.pisca, w),
      vagueia: lerp(before.vagueia, now.vagueia, w),
      segue: lerp(before.segue, now.segue, w),
      atras: [...fade(before.atras, 1 - w), ...fade(now.atras, w)],
      frente: [...fade(before.frente, 1 - w), ...fade(now.frente, w)]
    }
  }

  /** The frame at instant `t`. */
  /**
   * Plays reaction `id` from `t`, on top of the current action; a new reaction
   * replaces the previous one. Returns `false` if the reaction does not exist.
   */
  react(id: string, t: number): boolean {
    const def = BY_REACTION_ID.get(id)
    if (!def) return false
    this.reacao = { def, desde: t }
    return true
  }

  /** Interrupts the reaction in progress (no transition: use between still frames). */
  toReaction() {
    this.reacao = null
  }

  /** The reaction playing at `t` and its weight now, or `null`. */
  reactionIn(t: number): { id: string; peso: number; segue: boolean } | null {
    if (!this.reacao) return null
    const weight = reactionWeight(this.reacao.def, t - this.reacao.desde)
    return weight > 0 ? { id: this.reacao.def.id, peso: weight, segue: !!this.reacao.def.segue } : null
  }

  /**
   * Blends the reaction in progress on top of the resolved pose. The reaction body is an
   * adjustment (adds or multiplies), the gaze and the opening are targets, the eyes are
   * shape adjustments; all weighted by the reaction envelope.
   */
  private withReaction(p: Resolved, t: number): Resolved {
    if (!this.reacao) return p
    const { def, desde } = this.reacao
    const u = t - desde
    const w = reactionWeight(def, u)
    if (w <= 0) return p
    const r = def.pose(u, this.chapeu !== 'nenhum')
    const body = { ...p.corpo }
    for (const [k, v] of Object.entries(r.corpo ?? {}) as [keyof PoseBody, number][]) {
      if (k === 'sx' || k === 'sy' || k === 'petala') body[k] = p.corpo[k] * lerp(1, v, w)
      // turn by the shortest path: a 360° spin does not undo itself on leaving
      else if (k === 'rot') body.rot = p.corpo.rot + w * (((((v + 180) % 360) + 360) % 360) - 180)
      else body[k] = p.corpo[k] + w * v
    }
    const eyes = r.olhos
      ? ([0, 1] as const).map((i) => {
          const o = p.olhos[i]
          const target = { ...o }
          for (const [k, v] of Object.entries(r.olhos![i]) as [keyof typeof o, number][]) target[k] = v
          return mixEye(o, target, w)
        })
      : p.olhos
    const fade = (m: Mark[]) => m.map((x) => ({ ...x, a: x.a * w }))
    return {
      corpo: body,
      olhar: r.olhar
        ? { guinada: lerp(p.olhar.guinada, r.olhar.guinada, w), arfagem: lerp(p.olhar.arfagem, r.olhar.arfagem, w) }
        : p.olhar,
      olhos: eyes as Resolved['olhos'],
      abertura: r.abertura
        ? [lerp(p.abertura[0], r.abertura[0], w), lerp(p.abertura[1], r.abertura[1], w)]
        : p.abertura,
      pisca: r.pisca === false ? p.pisca * (1 - w) : p.pisca,
      // a scripted reaction does not wander; the one that follows the pointer starts following
      vagueia: p.vagueia * (1 - w),
      segue: def.segue ? lerp(p.segue, 1, w) : p.segue * (1 - w),
      atras: [...p.atras, ...fade(r.atras ?? [])],
      frente: [...p.frente, ...fade(r.frente ?? [])]
    }
  }

  sample(t: number): Board {
    const p = this.withReaction(this.resolve(t), t)
    const follow = this.peso * p.segue

    // gaze: the action's, plus the idle saccades, pulled toward the pointer aim
    const s = glance(t + this.defasagem)
    const loose = 1 - follow
    let yaw = p.olhar.guinada + s.guinada * p.vagueia * loose
    let pitch = p.olhar.arfagem + s.arfagem * p.vagueia * loose
    yaw = lerp(yaw, this.miraAtual.guinada, follow)
    pitch = lerp(pitch, this.miraAtual.arfagem, follow)
    yaw = clamp(yaw, -MAX_YAW, MAX_YAW)
    pitch = clamp(pitch, -MAX_PITCH, MAX_PITCH)

    // 3D turn of the body, taken from the already smoothed gaze: the body never jumps
    const gx = clamp(Math.sin(yaw) * 1.1, -0.7, 0.7)
    const gy = clamp(Math.sin(pitch) * 1.1, -0.7, 0.7)
    const ox = gx * 0.1 * R
    const oy = gy * 0.06 * R
    const flatten = Math.abs(gx) * 0.07

    const c = p.corpo
    const silhouette = outline(c, flatten, { x: ox, y: oy })
    const body = bodyPath(silhouette)

    // the eyes stay attached to the body: same position, turn and deformation
    const base: Matrix = multiply(
      multiply(translate(c.x * R + ox, c.y * R + oy), rotate(c.rot)),
      scale(c.sx * (1 - flatten), c.sy)
    )
    const auto = lerp(1, blink(t + this.defasagem), p.pisca)
    const eyes = ([0, 1] as const).map((i) => {
      const side = i === 0 ? -1 : 1
      const f = p.olhos[i]!
      const m = multiply(base, eyeMatrix(f, side, yaw, pitch, Math.min(p.abertura[i]!, auto)))
      return { d: eyePath(f, side), matriz: svgMatrix(m), m }
    })

    // the eyes in the body frame, open as the action asks: the blink
    // stays out, otherwise the hat would rise and fall at every blink
    const corners = ([0, 1] as const).flatMap((i) =>
      eyeCorners(p.olhos[i]!, i === 0 ? -1 : 1, yaw, pitch, p.abertura[i]!)
    )

    return {
      acessorio: this.putHat(base, c, gx, gy, pitch, corners, silhouette),
      corpo: body,
      alphaCorpo: c.alpha,
      giro: { x: gx, y: gy, ox, oy },
      olhos: eyes,
      ancora: { x: c.x * R, y: c.y * R },
      atras: p.atras,
      frente: p.frente,
      sombra: { x: c.x * R + ox * 0.8, s: clamp(1 + c.y * 2.2, 0.55, 1.05) * (1 - Math.abs(gx) * 0.08) }
    }
  }

  /**
   * Takes the hat to the top of the flower. It inherits the body matrix (jump, turn,
   * stretch and squash) and sits on the real radius of the top, which changes when the
   * petals turn or become a disc. The 3D turn tilts it and pushes it a little to
   * the side of the gaze, and only narrows: like the eyes, it never grows when turning.
   */
  private putHat(
    base: Matrix,
    c: PoseBody,
    gx: number,
    gy: number,
    pitch: number,
    eyes: Point[],
    silhouette: Point[]
  ): Board['acessorio'] {
    const def = BY_ACCESSORY_ID.get(this.chapeu)
    const med = measuresOf(this.chapeu)
    if (!def || !med || def.id === 'nenhum') return null
    const k = def.giro
    // the hat's own fit, plus the head turn: the pictures already show the
    // turned hat, so here only a slight tilt and a step to the side
    const tilt = def.inclinacao + gx * 4 * k
    const hx = def.dx + gx * 0.06 * R * k
    // looking up, the beanie lies back with the head, instead of rising: the
    // 3D drawing does the tilt, and the seat point turns around the center of the
    // head, which only brings it a little closer to the center
    const arf = clamp((pitch * 180) / Math.PI, HAT_PITCHES[0]!, HAT_PITCHES[HAT_PITCHES.length - 1]!) * k
    const seat = -flowerRadius(-Math.PI / 2, c.petala, c.giroPetala) * R * def.assento
    let y = seat * Math.cos((arf * Math.PI) / 180) + gy * 0.06 * R
    const base_ = seenBase(med, gx * k, arf)
    // ...and never comes down over the eyes. In the hat frame (turned by `inclina`),
    // each eye corner must stay below the base in that column: this gives the
    // maximum height. Lying down, the front of the band rises and the hat hardly needs to rise.
    const rad = (tilt * Math.PI) / 180
    const cos = Math.cos(rad)
    const sen = Math.sin(rad)
    for (const o of eyes) {
      const background = baseIn(med.colunasBase, base_, (o.x - hx) * cos)
      if (background > -999) y = Math.min(y, o.y - (background + EYE_SLACK + sen * (o.x - hx)) / cos)
    }
    const background = baseIn(med.colunasBase, base_, 0)
    const m = multiply(base, multiply(translate(hx, y), multiply(rotate(tilt), scale(def.escala))))
    // the head in the hat frame: whoever draws the 3D hat hides what is
    // behind it. It does not lie down with the hat: the Broto body is drawn from the front.
    // The silhouette is the real outline of the body (alternating points, x and y in sequence)
    const toHat = inverse(m)
    const hatOutline = silhouette.filter((_, i) => i % 2 === 0).flatMap((q) => {
      const l = apply(toHat, q)
      return [Math.round(l.x * 10) / 10, Math.round(l.y * 10) / 10]
    })
    const rollback = multiply(toHat, base)
    const center = apply(rollback, { x: 0, y: 0 })
    const radius = (p: Point) => Math.hypot(p.x - center.x, p.y - center.y)
    const head = {
      x: center.x,
      y: center.y,
      rx: radius(apply(rollback, { x: HEAD_RADIUS * R, y: 0 })),
      ry: radius(apply(rollback, { x: 0, y: HEAD_RADIUS * R })),
      silhueta: hatOutline
    }
    return { matriz: svgMatrix(m), m, giro: spinDegrees(gx * k), arfagem: arf, vistas: spinSeen(gx * k), fundo: background, base: base_, cabeca: head }
  }


}
