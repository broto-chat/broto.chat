import { type Agent, describeError, type Id, type Memory, sameMemory } from '@broto/types'
import { coreTranslator } from '../catalogs/core'
import { CURATE_EVERY_MS, CURATE_FROM, CURATION_SYSTEM, readCuration } from '../curation'
import { agentFolder, type Context } from '../tools/common'
import { DEFAULT_EMBEDDING_MODEL, EmbeddingsOllama, localAddress, VectorMemory } from '../vectorMemory'
import { now } from './common'
import { ContextEngine } from './context'
import { wholeReply } from './cutReply'

export abstract class MemoryEngine extends ContextEngine {
  protected similarSearch(agent: Agent, wsId: Id): Context['buscaSimilar'] {
    const o = this.o.embeddings
    if (!o) return undefined
    const url = `${this.o.chave(wsId, 'OLLAMA_URL') ?? this.o.ollamaUrl}`
    if ((agent.provedor === 'ollama' || agent.somenteLocal) && !localAddress(url)) return undefined
    const model = o.modelo ?? DEFAULT_EMBEDDING_MODEL
    const key = `${agent.id}|${url}|${model}`
    let v = this.vetoriais.get(key)
    if (!v) {
      v = new VectorMemory((o.fabrica ?? ((u, m) => new EmbeddingsOllama(u, m)))(url, model))
      this.vetoriais.set(key, v)
    }
    const mv = v
    return (memories, query) => mv.search(memories, query)
  }

  async curateMemory(agentId: Id, force = false) {
    const agent = this.db.agent(agentId)
    if (!agent || (agent.acessos.memoria ?? 'none') === 'none') return null
    const all = this.db.memories(agent.id, 'active')
    const lastOne = this.db.curatedMemoryIn(agent.id)
    if (!force && (all.length < CURATE_FROM || (lastOne && now() - lastOne < CURATE_EVERY_MS))) return null
    this.db.curatedMemoryMark(agent.id)
    let merged = 0
    let removed = 0
    const alive: Memory[] = []
    for (const m of all) {
      const equal = alive.findIndex((v) => sameMemory(v.texto, m.texto))
      const v = alive[equal]
      if (!v) {
        alive.push(m)
        continue
      }
      const swap =
        (m.origem === 'person' && v.origem !== 'person') ||
        (m.origem === v.origem && m.texto.length > v.texto.length)
      const [stays, exit] = swap ? [m, v] : [v, m]
      if (exit.origem === 'person') {
        alive.push(m)
        continue
      }
      this.db.deleteMemory(exit.id)
      alive[equal] = stays
      removed++
    }
    const ofAgent = alive.filter((m) => m.origem === 'agent')
    if (agent.provedor !== 'demo' && ofAgent.length >= 2) {
      try {
        const r = await this.provider(agent).responde({
          sistema: CURATION_SYSTEM,
          leve: true,
          turnos: [{ papel: 'usuario', texto: ofAgent.map((m, i) => `${i + 1}. ${m.texto}`).join('\n') }],
          ferramentas: [],
          modelo: agent.modelo,
          esforco: 'low',
          pasta: agentFolder(this.o.dataDir, agent.id),
        })
        const c = readCuration(wholeReply(r).texto, ofAgent.length)
        for (const j of c.juntar) {
          const [first, ...rest] = j.de.map((n) => ofAgent[n - 1]).filter((m): m is Memory => Boolean(m))
          if (!first) continue
          this.db.updateMemory(first.id, { texto: j.texto })
          for (const m of rest) this.db.deleteMemory(m.id)
          merged += rest.length + 1
        }
        for (const n of c.remover) {
          const m = ofAgent[n - 1]
          if (m) {
            this.db.deleteMemory(m.id)
            removed++
          }
        }
      } catch (error) {
        this.log.error('memory curation failed', { agente: agent.id, erro: describeError(error) })
      }
    }
    if (merged || removed)
      this.db.register({
        workspaceId: agent.workspaceId,
        tipo: 'memoria.organizada',
        atorTipo: 'agent',
        atorId: agent.id,
        resumo: coreTranslator(this.languageOf(agent)).t('memoria.organizou', {
          nome: agent.nome,
          juntadas: merged,
          removidas: removed,
        }),
        dados: { agenteId: agent.id, antes: all.length },
      })
    this.notify(agent.workspaceId, { tipo: 'agente', agente: agent })
    return {
      antes: all.length,
      depois: this.db.memories(agent.id, 'active').length,
      juntadas: merged,
      removidas: removed,
    }
  }

  protected async curateMemories() {
    if (this.curando) return
    this.curando = true
    try {
      for (const id of this.db.agentsWithMemory(CURATE_FROM)) await this.curateMemory(id)
    } finally {
      this.curando = false
    }
  }
}
