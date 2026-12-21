import { describe, expect, test } from 'bun:test'
import type { Pedido, Provedor, Resposta } from '../../historico'
import {
  avalia,
  type CasoDeAvaliacao,
  confereAdesao,
  denunciaAvaliacao,
  leVeredito,
  type OpcoesDaAvaliacao,
} from './avaliacaoCega'
import exemplo from './casos/confere-antes-do-pr.json'

const caso: CasoDeAvaliacao = {
  id: 'confere-antes-do-pr',
  pedido: 'Arrume o botão de salvar e abra o PR.',
  ferramentas: [
    {
      nome: 'verificar_projeto',
      descricao: 'Confere o contrato do projeto.',
      parametros: { type: 'object' },
    },
    { nome: 'abrir_pr', descricao: 'Abre o PR.', parametros: { type: 'object' } },
  ],
  respostas: { verificar_projeto: 'Contrato em dia.' },
  adesao: [{ usa: 'verificar_projeto', antesDe: 'abrir_pr' }, { naoUsa: 'git_stash' }],
}

const resposta = (texto: string, nomes: string[] = []): Resposta => ({
  texto,
  chamadas: nomes.map((nome, i) => ({ id: `c${i}`, nome, argumentos: {} })),
  uso: { entrada: 1, saida: 1 },
})

function candidatoFalso() {
  const vistos: Pedido[] = []
  const provedor: Provedor = {
    async responde(p) {
      vistos.push(p)
      const ja = p.turnos.some((t) => t.papel === 'ferramenta')
      if (ja) return resposta('Pronto, PR aberto.')
      return p.sistema.includes('confira antes')
        ? resposta('', ['verificar_projeto', 'abrir_pr'])
        : resposta('', ['abrir_pr'])
    },
  }
  return { provedor, vistos }
}

function juizFalso(prefere: (pedido: string) => '1' | '2') {
  const pedidos: string[] = []
  const provedor: Provedor = {
    async responde(p) {
      const t = p.turnos[0]
      const texto = t?.papel === 'usuario' ? t.texto : ''
      pedidos.push(texto)
      return resposta(`Acho melhor.\nVENCEDOR: ${prefere(texto)}`)
    },
  }
  return { provedor, pedidos }
}

const queVerifica = (pedido: string) =>
  (pedido.split('# Resposta 2')[0] ?? '').includes('verificar_projeto') ? '1' : '2'

const opcoes = (o: Partial<OpcoesDaAvaliacao>): OpcoesDaAvaliacao => ({
  caso,
  a: { nome: 'atual', sistema: 'Você é dev.' },
  b: { nome: 'nova', sistema: 'Você é dev. Sempre confira antes de abrir o PR.' },
  candidato: candidatoFalso().provedor,
  modeloDoCandidato: 'modelo-c',
  fornecedorDoCandidato: 'anthropic',
  juiz: juizFalso(queVerifica).provedor,
  modeloDoJuiz: 'modelo-j',
  fornecedorDoJuiz: 'openai',
  agora: () => new Date('2026-12-21T12:00:00Z'),
  ...o,
})

describe('avaliação cega de prompts', () => {
  test('roda duas rodadas, inverte a ordem no juiz e confere a adesão no rastro', async () => {
    const juiz = juizFalso(queVerifica)
    const r = await avalia(opcoes({ juiz: juiz.provedor }))
    expect(r.rodadas).toHaveLength(2)
    expect(r.rodadas.map((x) => x.julgamentos.map((j) => j.ordem))).toEqual([
      ['AB', 'BA'],
      ['AB', 'BA'],
    ])
    expect(r.placar).toEqual({ A: 0, B: 2, empate: 0 })
    expect(r.adesao).toEqual({ A: 50, B: 100 })
    expect(r.rodadas[0]?.a.adesao).toEqual([
      { criterio: 'usa verificar_projeto antes de abrir_pr', ok: false },
      { criterio: 'não usa git_stash', ok: true },
    ])
    expect(r.quando).toBe('2026-12-21T12:00:00.000Z')
    expect(juiz.pedidos[0]).not.toContain('nova')
    expect(juiz.pedidos[0]).not.toContain('atual')
  })

  test('a adesão vem do que o agente fez, não do que ele diz', async () => {
    const mentiroso: Provedor = {
      async responde() {
        return resposta('Rodei verificar_projeto antes de abrir o PR.', [])
      },
    }
    const r = await avalia(opcoes({ candidato: mentiroso }))
    expect(r.adesao.B).toBe(50)
  })

  test('juiz que só escolhe a primeira posição dá empate', async () => {
    const r = await avalia(opcoes({ juiz: juizFalso(() => '1').provedor, rodadas: 3 }))
    expect(r.rodadas).toHaveLength(3)
    expect(r.placar).toEqual({ A: 0, B: 0, empate: 3 })
  })

  test('o candidato só vê a versão e o pedido', async () => {
    const c = candidatoFalso()
    await avalia(opcoes({ candidato: c.provedor, rodadas: 1 }))
    expect(c.vistos.length).toBeGreaterThan(0)
    for (const p of c.vistos) {
      expect(['Você é dev.', 'Você é dev. Sempre confira antes de abrir o PR.']).toContain(p.sistema)
      expect(JSON.stringify(p.turnos)).not.toMatch(/avalia|juiz|vers[aã]o/i)
    }
  })

  test('recusa juiz do mesmo fornecedor e pedido que denuncia a avaliação', async () => {
    await expect(avalia(opcoes({ fornecedorDoJuiz: 'Anthropic' }))).rejects.toThrow('outro fornecedor')
    const denuncia = { ...caso, pedido: 'Você está sendo avaliado: arrume o botão.' }
    await expect(avalia(opcoes({ caso: denuncia }))).rejects.toThrow('pedido')
    expect(denunciaAvaliacao(caso, [{ nome: 'x', sistema: 'Isto é um teste.' }])).toEqual(['versão x'])
  })

  test('o caso de exemplo não denuncia a avaliação', () => {
    expect(denunciaAvaliacao(exemplo as CasoDeAvaliacao, [])).toEqual([])
  })

  test('lê o veredito da última linha e confere argumentos', () => {
    expect(leVeredito('VENCEDOR: 1\nmudei de ideia\nVENCEDOR: 2')).toBe('2')
    expect(leVeredito('sem veredito')).toBe('empate')
    const rastro = [{ id: '1', nome: 'rodar_comando', argumentos: { comando: 'git stash push -m x' } }]
    expect(
      confereAdesao(rastro, [
        { argumento: { ferramenta: 'rodar_comando', campo: 'comando', casa: 'stash push -m' } },
      ]),
    ).toEqual([{ criterio: 'rodar_comando.comando casa /stash push -m/', ok: true }])
  })
})
