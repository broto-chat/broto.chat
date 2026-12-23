import { registra } from '../criadores'
import { eu } from '../estado'
import { exige, type Pedido, type Resposta } from '../servidor'

const segredos = new Set(['ANTHROPIC_API_KEY'])

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3] = p.partes
  const m = p.metodo
  switch (r2) {
    case 'provedores':
      return [
        200,
        {
          segredos: ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OLLAMA_URL'].map((nome) => ({
            nome,
            guardado: segredos.has(nome),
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
      const nome = exige(r3)
      if (m === 'DELETE') segredos.delete(nome)
      else {
        segredos.add(nome)
        registra('segredo.salvo', `Salvou ${nome}`, { tipo: 'person', id: eu.id })
      }
      return [200, { ok: true }]
    }
  }
  return undefined
}
