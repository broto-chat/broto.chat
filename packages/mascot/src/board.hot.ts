import { STATE_BY_ID } from './engine/actions'
import type { Board, Engine, Look } from './engine/engine'

export function engineSample(engine: Engine, look: Look | null, t: number): Board {
  const follow = STATE_BY_ID.get(engine.state)?.baseFace || engine.reactionIn(t)?.segue
  engine.aim(follow ? look : null, t)
  return engine.sample(t)
}
