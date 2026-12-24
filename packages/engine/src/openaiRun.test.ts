import { afterEach, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { Engine } from './engine'

const realFetch = globalThis.fetch
const folders: string[] = []
afterEach(() => {
  globalThis.fetch = realFetch
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

test('an agent on an OpenAI account runs a tool and answers', async () => {
  type Item = { type?: string; call_id?: string }
  const bodies: { input: Item[] }[] = []
  const outputs = [
    [
      { type: 'reasoning', id: 'rs_1', summary: [], encrypted_content: 'xyz' },
      {
        type: 'function_call',
        id: 'fc_1',
        call_id: 'call_1',
        name: 'escrever_arquivo',
        arguments: '{"caminho":"oi.txt","conteudo":"oi"}',
      },
    ],
    [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Arquivo criado.' }] }],
  ]
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    expect(String(url)).toBe('https://api.openai.com/v1/responses')
    bodies.push(JSON.parse(String(init.body)))
    return Response.json({ output: outputs.shift() ?? [], usage: { input_tokens: 1, output_tokens: 1 } })
  }) as unknown as typeof fetch

  const dataDir = temporaryFolder('broto-')
  folders.push(dataDir)
  const db = new Db()
  const person = db.createPerson('a@b.c', 'Ana', 'x')
  const workspace = db.createWorkspace('Time', person.id)
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: (_ws, name) => (name === 'OPENAI_API_KEY' ? 'k' : undefined),
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
  })
  const agent = db.createAgent(workspace.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'openai',
    modelo: 'gpt-6.2-sol',
    acessos: { arquivos: 'escrever' },
    responsavelId: person.id,
  })
  const conversation = engine.direct(workspace.id, person.id, agent)
  db.createMessage({ conversaId: conversation.id, autorTipo: 'person', autorId: person.id, texto: 'crie' })
  engine.enqueue(
    db.createRun({
      workspaceId: workspace.id,
      agenteId: agent.id,
      conversaId: conversation.id,
      pedido: 'crie',
    }),
  )
  await engine.idle()

  const second = bodies[1]?.input ?? []
  expect(second.some((i) => i.type === 'reasoning')).toBe(true)
  expect(second.find((i) => i.type === 'function_call_output')?.call_id).toBe('call_1')
  expect(db.messages(conversation.id).at(-1)?.texto).toBe('Arquivo criado.')
})
