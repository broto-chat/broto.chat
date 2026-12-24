import { QueueEngine } from './engine/queue'

export class Engine extends QueueEngine {
  encerra() {
    this.encerrado = true
    for (const t of this.timers) clearTimeout(t)
    this.timers.clear()
    if (this.relogio) clearInterval(this.relogio)
    if (this.batimento) clearInterval(this.batimento)
    for (const c of this.emCurso.values()) c.abort()
    this.processos.end()
  }
}
