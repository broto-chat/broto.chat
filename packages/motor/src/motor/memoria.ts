import { type Agente, descreveErro, type Id, type Memoria, mesmaLembranca } from '@broto/tipos'
import { tradutorNucleo } from '../catalogos/nucleo'
import { CURAR_A_CADA_MS, CURAR_A_PARTIR, leCuradoria, SISTEMA_CURADORIA } from '../curadoria'
import { type Contexto, pastaDoAgente } from '../ferramentas/comum'
import { EmbeddingsOllama, enderecoLocal, MemoriaVetorial, MODELO_EMBEDDING_PADRAO } from '../memoriaVetorial'
import { agora } from './comum'
import { MotorContexto } from './contexto'

export abstract class MotorMemoria extends MotorContexto {
  protected buscaSimilar(agente: Agente, wsId: Id): Contexto['buscaSimilar'] {
    const o = this.o.embeddings
    if (!o) return undefined
    const url = `${this.o.chave(wsId, 'OLLAMA_URL') ?? this.o.ollamaUrl}`
    if ((agente.provedor === 'ollama' || agente.somenteLocal) && !enderecoLocal(url)) return undefined
    const modelo = o.modelo ?? MODELO_EMBEDDING_PADRAO
    const chave = `${agente.id}|${url}|${modelo}`
    let v = this.vetoriais.get(chave)
    if (!v) {
      v = new MemoriaVetorial((o.fabrica ?? ((u, m) => new EmbeddingsOllama(u, m)))(url, modelo))
      this.vetoriais.set(chave, v)
    }
    const mv = v
    return (lembrancas, consulta) => mv.busca(lembrancas, consulta)
  }

  async curaMemoria(agenteId: Id, forcar = false) {
    const agente = this.db.agente(agenteId)
    if (!agente || (agente.acessos.memoria ?? 'nenhum') === 'nenhum') return null
    const todas = this.db.memorias(agente.id, 'active')
    const ultima = this.db.memoriaCuradaEm(agente.id)
    if (!forcar && (todas.length < CURAR_A_PARTIR || (ultima && agora() - ultima < CURAR_A_CADA_MS)))
      return null
    this.db.marcaMemoriaCurada(agente.id)
    let juntadas = 0
    let removidas = 0
    const vivas: Memoria[] = []
    for (const m of todas) {
      const igual = vivas.findIndex((v) => mesmaLembranca(v.texto, m.texto))
      const v = vivas[igual]
      if (!v) {
        vivas.push(m)
        continue
      }
      const trocar =
        (m.origem === 'pessoa' && v.origem !== 'pessoa') ||
        (m.origem === v.origem && m.texto.length > v.texto.length)
      const [fica, sai] = trocar ? [m, v] : [v, m]
      if (sai.origem === 'pessoa') {
        vivas.push(m)
        continue
      }
      this.db.apagaMemoria(sai.id)
      vivas[igual] = fica
      removidas++
    }
    const doAgente = vivas.filter((m) => m.origem === 'agente')
    if (agente.provedor !== 'demo' && doAgente.length >= 2) {
      try {
        const r = await this.provedor(agente).responde({
          sistema: SISTEMA_CURADORIA,
          leve: true,
          turnos: [{ papel: 'usuario', texto: doAgente.map((m, i) => `${i + 1}. ${m.texto}`).join('\n') }],
          ferramentas: [],
          modelo: agente.modelo,
          esforco: 'baixo',
          pasta: pastaDoAgente(this.o.dataDir, agente.id),
        })
        const c = leCuradoria(r.texto, doAgente.length)
        for (const j of c.juntar) {
          const [primeira, ...resto] = j.de
            .map((n) => doAgente[n - 1])
            .filter((m): m is Memoria => Boolean(m))
          if (!primeira) continue
          this.db.atualizaMemoria(primeira.id, { texto: j.texto })
          for (const m of resto) this.db.apagaMemoria(m.id)
          juntadas += resto.length + 1
        }
        for (const n of c.remover) {
          const m = doAgente[n - 1]
          if (m) {
            this.db.apagaMemoria(m.id)
            removidas++
          }
        }
      } catch (erro) {
        console.error('[motor] curadoria', descreveErro(erro))
      }
    }
    if (juntadas || removidas)
      this.db.registra({
        workspaceId: agente.workspaceId,
        tipo: 'memoria.organizada',
        atorTipo: 'agente',
        atorId: agente.id,
        resumo: tradutorNucleo(this.idiomaDe(agente)).t('memoria.organizou', {
          nome: agente.nome,
          juntadas,
          removidas,
        }),
        dados: { agenteId: agente.id, antes: todas.length },
      })
    this.avisa(agente.workspaceId, { tipo: 'agente', agente })
    return { antes: todas.length, depois: this.db.memorias(agente.id, 'active').length, juntadas, removidas }
  }

  protected async curaMemorias() {
    if (this.curando) return
    this.curando = true
    try {
      for (const id of this.db.agentesComMemoria(CURAR_A_PARTIR)) await this.curaMemoria(id)
    } finally {
      this.curando = false
    }
  }
}
