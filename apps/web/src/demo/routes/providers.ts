import { register } from '../criadores'
import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import { eu } from '../state'

const secrets = new Set(['ANTHROPIC_API_KEY'])

export function providersRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3] = p.partes
  const m = p.metodo
  switch (r2) {
    case 'provedores':
      return [
        200,
        {
          segredos: ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OLLAMA_URL'].map((name) => ({
            nome: name,
            guardado: secrets.has(name),
            noAmbiente: false,
          })),
          ollama: {
            url: 'http://localhost:11434',
            ligado: true,
            modelos: ['qwen2.5:7b', 'llama3.2:3b', 'mistral:7b'],
          },
          claudeCode: { instalado: true },
        },
      ]

    case 'segredos': {
      const name = ensure(r3)
      if (m === 'DELETE') secrets.delete(name)
      else {
        secrets.add(name)
        register('segredo.salvo', `Salvou ${name}`, { tipo: 'person', id: eu.id })
      }
      return [200, { ok: true }]
    }
  }
  return undefined
}
