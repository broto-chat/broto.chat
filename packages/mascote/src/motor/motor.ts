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
import { aplica, clamp, type Ponto, curvas, escala, gira, inversa, lerp, multiplica, R, translada, matrizSvg, type Matriz } from './base'
import { ACESSORIO_BY_ID, DEFAULT_ACESSORIO, medidasDe, type AcessorioId } from './acessorios'
import { ANGULOS_CHAPEU, ARFAGENS_CHAPEU } from './chapeus3d'
import { STATE_BY_ID, type PoseAcao, type StateId } from './acoes'
import { misturaExpressao, NEUTRA, type Expressao } from './expressoes'
import { caminhoDoCorpo, contorno, CORPO_REPOUSO, misturaCorpo, raioDaFlor, type PoseCorpo } from './forma'
import type { Marca } from './marcas'
import {
  ARFAGEM_MAX,
  caminhoDoOlho,
  GUINADA_MAX,
  matrizDoOlho,
  misturaOlho,
  misturaPar,
  type FormaOlho,
  type ParDeOlhos
} from './olhos'
import { pesoDaReacao, REACAO_BY_ID, type ReacaoDef } from './reacoes'
import { persegue, piscada, sacada, PERSEGUE } from './vida'

export interface Olhar {
  guinada: number
  arfagem: number
}

/** A frame ready to draw. Coordinates in the viewBox (±158). */
export interface Quadro {
  corpo: string
  alphaCorpo: number
  /** 3D turn of the body: x and y from -0.7 to 0.7, ox/oy the offset in units */
  giro: { x: number; y: number; ox: number; oy: number }
  olhos: { d: string; matriz: string; m: Matriz }[]
  /** center of the marks: the jumping body takes the marks along */
  ancora: { x: number; y: number }
  atras: Marca[]
  frente: Marca[]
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
    m: Matriz
    /** 3D hat pose, in degrees: head turn and pitch (negative looking up) */
    giro: number
    arfagem: number
    vistas: VistaChapeu[]
    fundo: number
    base: number[]
    /**
     * the head in the hat frame (y down): center and radii of the body's ellipse,
     * and its real silhouette (x and y in sequence)
     */
    cabeca: { x: number; y: number; rx: number; ry: number; silhueta: number[] }
  } | null
}

interface Resolvida {
  corpo: PoseCorpo
  olhar: Olhar
  olhos: ParDeOlhos
  abertura: [number, number]
  pisca: number
  vagueia: number
  segue: number
  atras: Marca[]
  frente: Marca[]
}

/**
 * A hat picture to show when it is not drawn live (guide, without
 * WebGL): `i` is the index in `ANGULOS_CHAPEU`, `a` the opacity. Between two angles,
 * the lower one stays whole and the upper one fades in gradually: nothing is transparent
 * in the middle of the swap.
 */
export interface VistaChapeu {
  i: number
  a: number
}

/** Fractional position of `v` in an increasing list: lower index and fraction up to the upper one. */
function entre(lista: number[], v: number): [number, number] {
  const passo = (lista[lista.length - 1]! - lista[0]!) / (lista.length - 1)
  const f = clamp((v - lista[0]!) / passo, 0, lista.length - 1)
  const i = Math.min(Math.floor(f), lista.length - 2)
  return [i, f - i]
}

/** Head turn in degrees, as the hat is photographed and drawn: 0.7 of turn is the last angle. */
const grausDoGiro = (g: number) => clamp(g / 0.7, -1, 1) * ANGULOS_CHAPEU[ANGULOS_CHAPEU.length - 1]!

/** The hat pictures for head turn `g` (-0.7 to 0.7, the same as the body). */
function vistasDoGiro(g: number): VistaChapeu[] {
  const [c, fc] = entre(ANGULOS_CHAPEU, grausDoGiro(g))
  if (fc > 0.98) return [{ i: c + 1, a: 1 }]
  return fc < 0.02 ? [{ i: c, a: 1 }] : [{ i: c, a: 1 }, { i: c + 1, a: fc }]
}

/**
 * The hat base column by x column (the `colunasBase` of the measures) for the current turn
 * and pitch, among the four neighboring pictures. Column with no hat: -999.
 */
function baseDaVista(med: { colunasBase: number[]; basePorVista: number[] }, g: number, arf: number): number[] {
  const n = ANGULOS_CHAPEU.length
  const k = med.colunasBase.length
  const [c, fc] = entre(ANGULOS_CHAPEU, grausDoGiro(g))
  const [l, fl] = entre(ARFAGENS_CHAPEU, arf)
  const foto = (li: number, ci: number, x: number) => med.basePorVista[(li * n + ci) * k + x]!
  // where one of the pictures has no hat, the other applies: the base never vanishes mid-swap
  const mistura = (a: number, b: number, f: number) => (a <= -999 ? b : b <= -999 ? a : lerp(a, b, f))
  return med.colunasBase.map((_, x) =>
    mistura(mistura(foto(l, c, x), foto(l, c + 1, x), fc), mistura(foto(l + 1, c, x), foto(l + 1, c + 1, x), fc), fl)
  )
}

/** The hat base at position `x` of its frame (-999 where there is no hat). */
export function baseEm(colunas: number[], base: number[], x: number): number {
  const passo = colunas[1]! - colunas[0]!
  const f = (x - colunas[0]!) / passo
  if (f < -0.5 || f > colunas.length - 0.5) return -999
  const i = clamp(Math.floor(f), 0, colunas.length - 2)
  const t = clamp(f - i, 0, 1)
  const a = base[i]!
  const b = base[i + 1]!
  // near the tip, the column that has a hat applies (the lower of the two, to be safe)
  if (a <= -999 || b <= -999) return Math.max(a, b)
  return lerp(a, b, t)
}

/** Head radius to hide the hat behind it: the mean radius of the flower (0.9 to 1.06). */
const RAIO_CABECA = 0.98

/** Minimum space between the hat base and the top of the eyes. */
const FOLGA_OLHOS = 0.04 * R

/** The corners of an eye's box in the body frame (the capsule, already projected). */
function cantosDoOlho(f: FormaOlho, lado: -1 | 1, guinada: number, arfagem: number, abertura: number): Ponto[] {
  const m = matrizDoOlho(f, lado, guinada, arfagem, abertura)
  const w = (f.w * R) / 2
  const h = (Math.max(f.h * (1 - 0.15 * f.sorriso), f.w) * R) / 2
  return [-w, w].flatMap((x) => [-h, h].map((y) => aplica(m, { x, y })))
}

/** Duration of the expression swap. */
const TROCA_EXPRESSAO = 0.35

export class Motor {
  private atual: StateId
  private desde = 0
  private anterior: { id: StateId; desde: number } | null = null
  private congelada: Resolvida | null = null

  private expr: Expressao
  private chapeu: AcessorioId = DEFAULT_ACESSORIO
  /** reaction in progress: starts at `desde` and ends by itself after its duration */
  private reacao: { def: ReacaoDef; desde: number } | null = null
  /**
   * Offset of the blink and saccade schedule, in seconds. The schedule has a fixed
   * seed (reproducible export); with different offsets, several Brotos on the
   * same screen do not blink or look the same way at the same time.
   */
  private defasagem = 0
  private exprAntes: Expressao | null = null
  private exprDesde = 0

  /** gaze aim that follows the pointer, and how much it weighs (0 to 1) */
  private miraAtual: Olhar = { guinada: 0, arfagem: 0 }
  private peso = 0
  private ultimaMira: number | null = null

  constructor(estado: StateId = 'idle', expressao: Expressao | null = null) {
    this.atual = estado
    this.expr = expressao ?? NEUTRA
  }

  /**
   * Gives this Broto its own blink and saccade schedule: the same `semente`
   * always gives the same schedule, different seeds give different schedules. 0 is the
   * default schedule.
   */
  setSemente(semente: number) {
    // irrational step: neighboring seeds land at well-separated points of the schedule
    this.defasagem = semente ? ((Math.abs(semente) * 97.31) % 600) + 13.7 : 0
  }

  /** Swaps the accessory. No transition: the hat appears or vanishes at once. */
  setAcessorio(id: string | null) {
    this.chapeu = ACESSORIO_BY_ID.has(id ?? '') ? (id as AcessorioId) : DEFAULT_ACESSORIO
  }

  get acessorio(): AcessorioId {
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
  setExpression(e: Expressao | null, t: number, imediato = false) {
    const nova = e ?? NEUTRA
    if (nova.id === this.expr.id) return
    this.exprAntes = imediato ? null : this.expressaoEm(t)
    this.expr = nova
    this.exprDesde = t
  }

  /**
   * Points the gaze at `alvo` (radians) or releases it (`null`). Called every frame
   * by the renderer while the gaze follows something; the chase is smooth and
   * independent of the frame rate.
   */
  mira(alvo: Olhar | null, t: number, constante = PERSEGUE) {
    const dt = this.ultimaMira === null ? 0 : t - this.ultimaMira
    this.ultimaMira = t
    const destino = alvo ?? { guinada: 0, arfagem: 0 }
    this.miraAtual = alvo || this.peso > 0 ? persegue(this.miraAtual, destino, dt, constante) : destino
    const k = constante <= 0 ? 1 : 1 - Math.exp(-Math.max(0, dt) / (constante * 2.5))
    this.peso = lerp(this.peso, alvo ? 1 : 0, k)
    if (!alvo && this.peso < 0.002) this.peso = 0
  }

  private expressaoEm(t: number): Expressao {
    if (!this.exprAntes) return this.expr
    const p = clamp((t - this.exprDesde) / TROCA_EXPRESSAO)
    if (p >= 1) return this.expr
    return misturaExpressao(this.exprAntes, this.expr, curvas.saida(p))
  }

  private resolveAcao(id: StateId, local: number, e: Expressao): Resolvida {
    const def = STATE_BY_ID.get(id)!
    const p: PoseAcao = def.pose(Math.max(0, local), e)
    return {
      corpo: { ...CORPO_REPOUSO, ...p.corpo },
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
  private resolve(t: number): Resolvida {
    const e = this.expressaoEm(t)
    const agora = this.resolveAcao(this.atual, t - this.desde, e)
    if (!this.anterior) return agora
    const def = STATE_BY_ID.get(this.atual)!
    const w = def.morph > 0 ? curvas.saida(clamp((t - this.desde) / def.morph)) : 1
    if (w >= 1) return agora
    const antes = this.congelada ?? this.resolveAcao(this.anterior.id, t - this.anterior.desde, e)
    const fade = (m: Marca[], a: number): Marca[] => m.map((x) => ({ ...x, a: x.a * a }))
    return {
      corpo: misturaCorpo(antes.corpo, agora.corpo, w),
      olhar: {
        guinada: lerp(antes.olhar.guinada, agora.olhar.guinada, w),
        arfagem: lerp(antes.olhar.arfagem, agora.olhar.arfagem, w)
      },
      olhos: misturaPar(antes.olhos, agora.olhos, w),
      abertura: [lerp(antes.abertura[0], agora.abertura[0], w), lerp(antes.abertura[1], agora.abertura[1], w)],
      pisca: lerp(antes.pisca, agora.pisca, w),
      vagueia: lerp(antes.vagueia, agora.vagueia, w),
      segue: lerp(antes.segue, agora.segue, w),
      atras: [...fade(antes.atras, 1 - w), ...fade(agora.atras, w)],
      frente: [...fade(antes.frente, 1 - w), ...fade(agora.frente, w)]
    }
  }

  /** The frame at instant `t`. */
  /**
   * Plays reaction `id` from `t`, on top of the current action; a new reaction
   * replaces the previous one. Returns `false` if the reaction does not exist.
   */
  reage(id: string, t: number): boolean {
    const def = REACAO_BY_ID.get(id)
    if (!def) return false
    this.reacao = { def, desde: t }
    return true
  }

  /** Interrupts the reaction in progress (no transition: use between still frames). */
  paraReacao() {
    this.reacao = null
  }

  /** The reaction playing at `t` and its weight now, or `null`. */
  reacaoEm(t: number): { id: string; peso: number; segue: boolean } | null {
    if (!this.reacao) return null
    const peso = pesoDaReacao(this.reacao.def, t - this.reacao.desde)
    return peso > 0 ? { id: this.reacao.def.id, peso, segue: !!this.reacao.def.segue } : null
  }

  /**
   * Blends the reaction in progress on top of the resolved pose. The reaction body is an
   * adjustment (adds or multiplies), the gaze and the opening are targets, the eyes are
   * shape adjustments; all weighted by the reaction envelope.
   */
  private comReacao(p: Resolvida, t: number): Resolvida {
    if (!this.reacao) return p
    const { def, desde } = this.reacao
    const u = t - desde
    const w = pesoDaReacao(def, u)
    if (w <= 0) return p
    const r = def.pose(u)
    const corpo = { ...p.corpo }
    for (const [k, v] of Object.entries(r.corpo ?? {}) as [keyof PoseCorpo, number][]) {
      if (k === 'sx' || k === 'sy' || k === 'petala') corpo[k] = p.corpo[k] * lerp(1, v, w)
      // turn by the shortest path: a 360° spin does not undo itself on leaving
      else if (k === 'rot') corpo.rot = p.corpo.rot + w * (((((v + 180) % 360) + 360) % 360) - 180)
      else corpo[k] = p.corpo[k] + w * v
    }
    const olhos = r.olhos
      ? ([0, 1] as const).map((i) => {
          const o = p.olhos[i]
          const alvo = { ...o }
          for (const [k, v] of Object.entries(r.olhos![i]) as [keyof typeof o, number][]) alvo[k] = v
          return misturaOlho(o, alvo, w)
        })
      : p.olhos
    const fade = (m: Marca[]) => m.map((x) => ({ ...x, a: x.a * w }))
    return {
      corpo,
      olhar: r.olhar
        ? { guinada: lerp(p.olhar.guinada, r.olhar.guinada, w), arfagem: lerp(p.olhar.arfagem, r.olhar.arfagem, w) }
        : p.olhar,
      olhos: olhos as Resolvida['olhos'],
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

  amostra(t: number): Quadro {
    const p = this.comReacao(this.resolve(t), t)
    const segue = this.peso * p.segue

    // gaze: the action's, plus the idle saccades, pulled toward the pointer aim
    const s = sacada(t + this.defasagem)
    const solto = 1 - segue
    let guinada = p.olhar.guinada + s.guinada * p.vagueia * solto
    let arfagem = p.olhar.arfagem + s.arfagem * p.vagueia * solto
    guinada = lerp(guinada, this.miraAtual.guinada, segue)
    arfagem = lerp(arfagem, this.miraAtual.arfagem, segue)
    guinada = clamp(guinada, -GUINADA_MAX, GUINADA_MAX)
    arfagem = clamp(arfagem, -ARFAGEM_MAX, ARFAGEM_MAX)

    // 3D turn of the body, taken from the already smoothed gaze: the body never jumps
    const gx = clamp(Math.sin(guinada) * 1.1, -0.7, 0.7)
    const gy = clamp(Math.sin(arfagem) * 1.1, -0.7, 0.7)
    const ox = gx * 0.1 * R
    const oy = gy * 0.06 * R
    const achata = Math.abs(gx) * 0.07

    const c = p.corpo
    const silhueta = contorno(c, achata, { x: ox, y: oy })
    const corpo = caminhoDoCorpo(silhueta)

    // the eyes stay attached to the body: same position, turn and deformation
    const base: Matriz = multiplica(
      multiplica(translada(c.x * R + ox, c.y * R + oy), gira(c.rot)),
      escala(c.sx * (1 - achata), c.sy)
    )
    const auto = lerp(1, piscada(t + this.defasagem), p.pisca)
    const olhos = ([0, 1] as const).map((i) => {
      const lado = i === 0 ? -1 : 1
      const f = p.olhos[i]!
      const m = multiplica(base, matrizDoOlho(f, lado, guinada, arfagem, Math.min(p.abertura[i]!, auto)))
      return { d: caminhoDoOlho(f, lado), matriz: matrizSvg(m), m }
    })

    // the eyes in the body frame, open as the action asks: the blink
    // stays out, otherwise the hat would rise and fall at every blink
    const cantos = ([0, 1] as const).flatMap((i) =>
      cantosDoOlho(p.olhos[i]!, i === 0 ? -1 : 1, guinada, arfagem, p.abertura[i]!)
    )

    return {
      acessorio: this.poeChapeu(base, c, gx, gy, arfagem, cantos, silhueta),
      corpo,
      alphaCorpo: c.alpha,
      giro: { x: gx, y: gy, ox, oy },
      olhos,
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
  private poeChapeu(
    base: Matriz,
    c: PoseCorpo,
    gx: number,
    gy: number,
    arfagem: number,
    olhos: Ponto[],
    silhueta: Ponto[]
  ): Quadro['acessorio'] {
    const def = ACESSORIO_BY_ID.get(this.chapeu)
    const med = medidasDe(this.chapeu)
    if (!def || !med || def.id === 'nenhum') return null
    const k = def.giro
    // the hat's own fit, plus the head turn: the pictures already show the
    // turned hat, so here only a slight tilt and a step to the side
    const inclina = def.inclinacao + gx * 4 * k
    const hx = def.dx + gx * 0.06 * R * k
    // looking up, the beanie lies back with the head, instead of rising: the
    // 3D drawing does the tilt, and the seat point turns around the center of the
    // head, which only brings it a little closer to the center
    const arf = clamp((arfagem * 180) / Math.PI, ARFAGENS_CHAPEU[0]!, ARFAGENS_CHAPEU[ARFAGENS_CHAPEU.length - 1]!) * k
    const assento = -raioDaFlor(-Math.PI / 2, c.petala, c.giroPetala) * R * def.assento
    let y = assento * Math.cos((arf * Math.PI) / 180) + gy * 0.06 * R
    const base_ = baseDaVista(med, gx * k, arf)
    // ...and never comes down over the eyes. In the hat frame (turned by `inclina`),
    // each eye corner must stay below the base in that column: this gives the
    // maximum height. Lying down, the front of the band rises and the hat hardly needs to rise.
    const rad = (inclina * Math.PI) / 180
    const cos = Math.cos(rad)
    const sen = Math.sin(rad)
    for (const o of olhos) {
      const fundo = baseEm(med.colunasBase, base_, (o.x - hx) * cos)
      if (fundo > -999) y = Math.min(y, o.y - (fundo + FOLGA_OLHOS + sen * (o.x - hx)) / cos)
    }
    const fundo = baseEm(med.colunasBase, base_, 0)
    const m = multiplica(base, multiplica(translada(hx, y), multiplica(gira(inclina), escala(def.escala))))
    // the head in the hat frame: whoever draws the 3D hat hides what is
    // behind it. It does not lie down with the hat: the Broto body is drawn from the front.
    // The silhouette is the real outline of the body (alternating points, x and y in sequence)
    const paraChapeu = inversa(m)
    const contornoNoChapeu = silhueta.filter((_, i) => i % 2 === 0).flatMap((q) => {
      const l = aplica(paraChapeu, q)
      return [Math.round(l.x * 10) / 10, Math.round(l.y * 10) / 10]
    })
    const volta = multiplica(paraChapeu, base)
    const centro = aplica(volta, { x: 0, y: 0 })
    const raio = (p: Ponto) => Math.hypot(p.x - centro.x, p.y - centro.y)
    const cabeca = {
      x: centro.x,
      y: centro.y,
      rx: raio(aplica(volta, { x: RAIO_CABECA * R, y: 0 })),
      ry: raio(aplica(volta, { x: 0, y: RAIO_CABECA * R })),
      silhueta: contornoNoChapeu
    }
    return { matriz: matrizSvg(m), m, giro: grausDoGiro(gx * k), arfagem: arf, vistas: vistasDoGiro(gx * k), fundo, base: base_, cabeca }
  }


}
