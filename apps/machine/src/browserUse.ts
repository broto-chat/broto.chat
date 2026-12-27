export const BROWSER_IDLE_MS = 10 * 60_000

export class BrowserUse {
  private lastUse = new Map<string, number>()

  touch(agent: string, now = Date.now()) {
    this.lastUse.set(agent, now)
  }

  forget(agent: string) {
    this.lastUse.delete(agent)
  }

  idle(now = Date.now(), ms = BROWSER_IDLE_MS) {
    return [...this.lastUse].filter(([, at]) => now - at >= ms).map(([agent]) => agent)
  }
}
