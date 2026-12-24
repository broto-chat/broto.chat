import {
  type ErroContaIa,
  type ItemCaixa,
  listaDeNomes,
  type OpcoesErroConta,
  type TextoErroConta,
  textoErroConta,
} from '@broto/tipos'
import { plural } from '../../comum/i18n'

export type ItemAgrupado = ItemCaixa & { chaves: string[]; vezes: number; conta: TextoErroConta | null }

export const ehSemConta = (i: Pick<ItemCaixa, 'tipo' | 'texto' | 'titulo'>) =>
  i.tipo === 'falha' && /falta a chave d[ao]\s+(anthropic|openai)/i.test(`${i.titulo} ${i.texto}`)

export const levaAContas = (i: ItemCaixa | ItemAgrupado) =>
  'conta' in i && Boolean(i.conta?.acao) && i.conta?.acao !== 'tentar_de_novo'

const erroDe = (i: ItemCaixa): ErroContaIa | null =>
  i.erroConta ?? (ehSemConta(i) ? { codigo: 'sem_conta', conta: '' } : null)

const grupoDe = (i: ItemCaixa, erro: ErroContaIa | null) => {
  if (!erro) return JSON.stringify([i.titulo, i.texto])
  return erro.codigo === 'sem_conta' ? 'sem_conta' : `${erro.codigo}\u0000${erro.conta}`
}

function comTextoDaConta(
  g: ItemAgrupado,
  erro: ErroContaIa,
  nomes: string[],
  o: OpcoesErroConta,
): ItemAgrupado {
  const conta = textoErroConta(erro, o)
  const parados = plural('inbox.stopped', new Set(nomes).size, { names: listaDeNomes(nomes) })
  const dizOQueFazer = erro.codigo === 'limite_esgotado' || conta.acao === null
  const texto =
    erro.codigo === 'sem_conta' ? conta.apoio : dizOQueFazer ? `${parados} ${conta.apoio}` : parados
  return { ...g, titulo: conta.titulo, texto, conta }
}

export function agrupaFalhas(itens: ItemCaixa[], o: OpcoesErroConta = {}): ItemAgrupado[] {
  const grupos: { g: ItemAgrupado; erro: ErroContaIa | null; nomes: string[] }[] = []
  const porChave = new Map<string, (typeof grupos)[number]>()
  for (const i of itens) {
    const falha = i.tipo === 'falha'
    const erro = falha ? erroDe(i) : null
    const chave = grupoDe(i, erro)
    const x = falha ? porChave.get(chave) : undefined
    if (!x) {
      const novo = {
        g: { ...i, chaves: [i.chave], vezes: 1, conta: null },
        erro,
        nomes: [i.autor],
      }
      if (falha) porChave.set(chave, novo)
      grupos.push(novo)
      continue
    }
    x.g.chaves.push(i.chave)
    x.g.vezes += 1
    x.nomes.push(i.autor)
    if (i.em <= x.g.em) continue
    const { em, alvo, agenteId, autor, detalhe } = i
    Object.assign(x.g, { em, alvo, agenteId, autor, detalhe })
    x.erro = erro
  }
  return grupos.map(({ g, erro, nomes }) => (erro ? comTextoDaConta(g, erro, nomes, o) : g))
}
