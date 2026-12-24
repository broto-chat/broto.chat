import { MotorFila } from './motor/fila'

export class Motor extends MotorFila {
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
