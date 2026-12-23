import type { Chamada, DefinicaoFerramenta, Provedor, Turno } from '../../historico'
import {
  type AbrePonte,
  NATIVAS_DO_CLI,
  type RespostasDoCaso,
  respostaDe,
  textosDasRespostas,
} from './ponteDoCaso'

export interface Versao {
  nome: string
  sistema: string
}

export type Criterio =
  | { usa: string; antesDe?: string }
  | { naoUsa: string }
  | { argumento: { ferramenta: string; campo: string; casa: string } }

export interface CasoDeAvaliacao {
  id: string
  pedido: string
  ferramentas: DefinicaoFerramenta[]
  respostas?: RespostasDoCaso
  adesao: Criterio[]
}

export interface Execucao {
  texto: string
  rastro: Chamada[]
}

export interface Adesao {
  criterio: string
  ok: boolean
}

export type Lado = 'A' | 'B'
export type Veredito = Lado | 'empate'

export interface Julgamento {
  ordem: 'AB' | 'BA'
  vencedor: Veredito
  motivo: string
}

export interface Rodada {
  numero: number
  a: { adesao: Adesao[]; passos: number }
  b: { adesao: Adesao[]; passos: number }
  julgamentos: Julgamento[]
  vencedor: Veredito
}

export interface ResultadoDaAvaliacao {
  quando: string
  caso: string
  versoes: { A: string; B: string }
  candidato: string
  juiz: string
  juizDoMesmoFornecedor: boolean
  rodadas: Rodada[]
  placar: { A: number; B: number; empate: number }
  adesao: { A: number; B: number }
}

export interface OpcoesDaAvaliacao {
  caso: CasoDeAvaliacao
  a: Versao
  b: Versao
  candidato: Provedor
  modeloDoCandidato: string
  juiz: Provedor
  modeloDoJuiz: string
  fornecedorDoCandidato: string
  fornecedorDoJuiz: string
  rodadas?: number
  maxPassos?: number
  ponteDoCandidato?: AbrePonte
  ponteDoJuiz?: AbrePonte
  pasta?: string
  agora?: () => Date
}

const FAMILIA: Record<string, string> = { 'claude-code': 'anthropic' }

const normal = (t: string) => t.trim().toLowerCase()

export function familiaDe(fornecedor: string) {
  const f = normal(fornecedor)
  return FAMILIA[f] ?? f
}

export function confereJuiz(o: {
  fornecedorDoCandidato: string
  modeloDoCandidato: string
  fornecedorDoJuiz: string
  modeloDoJuiz: string
}): { mesmoFornecedor: boolean } {
  const mesmoFornecedor = familiaDe(o.fornecedorDoJuiz) === familiaDe(o.fornecedorDoCandidato)
  if (mesmoFornecedor && normal(o.modeloDoJuiz) === normal(o.modeloDoCandidato))
    throw new Error('the judge must be from another provider or, from the same provider, another model')
  return { mesmoFornecedor }
}

const DENUNCIA =
  /(voc[eê]|agente|candidato|you|agent|candidate)[^.\n]{0,20}(sendo|ser[aá]|being|will be) (avaliad|testad|comparad|evaluated|tested|compared)|isto [eé] um teste|this is a test|benchmark|avalia[cç][aã]o cega|blind evaluation|vers[aã]o [AB]([^A-Za-z]|$)|version [AB]([^A-Za-z]|$)/i

export function denunciaAvaliacao(caso: CasoDeAvaliacao, versoes: Versao[]): string[] {
  const textos: [string, string][] = [
    ['request', caso.pedido],
    ...caso.ferramentas.map((f): [string, string] => [`tool ${f.nome}`, f.descricao]),
    ...textosDasRespostas(caso.respostas).map(([n, t]): [string, string] => [`reply of ${n}`, t]),
    ...versoes.map((v): [string, string] => [`version ${v.nome}`, v.sistema]),
  ]
  return textos.filter(([, t]) => DENUNCIA.test(t)).map(([onde]) => onde)
}

export async function executa(
  provedor: Provedor,
  modelo: string,
  versao: Versao,
  caso: CasoDeAvaliacao,
  maxPassos: number,
  extra: { ponte?: AbrePonte; pasta?: string } = {},
): Promise<Execucao> {
  if (extra.ponte) return executaPelaPonte(provedor, modelo, versao, caso, extra.ponte, extra.pasta ?? '.')
  const turnos: Turno[] = [{ papel: 'usuario', texto: caso.pedido }]
  const rastro: Chamada[] = []
  let texto = ''
  for (let passo = 0; passo < maxPassos; passo++) {
    const r = await provedor.responde({
      sistema: versao.sistema,
      turnos,
      ferramentas: caso.ferramentas,
      modelo,
      esforco: 'medium',
      pasta: extra.pasta ?? '.',
    })
    texto = r.texto
    turnos.push({ papel: 'assistente', texto: r.texto, chamadas: r.chamadas })
    if (!r.chamadas.length) break
    const antes = rastro.length
    rastro.push(...r.chamadas)
    turnos.push({
      papel: 'ferramenta',
      resultados: r.chamadas.map((c, i) => ({
        chamadaId: c.id,
        nome: c.nome,
        conteudo: respostaDe(caso.respostas, c.nome, c.argumentos, rastro.slice(0, antes + i)),
      })),
    })
  }
  return { texto, rastro }
}

async function executaPelaPonte(
  provedor: Provedor,
  modelo: string,
  versao: Versao,
  caso: CasoDeAvaliacao,
  abre: AbrePonte,
  pasta: string,
): Promise<Execucao> {
  const ponte = await abre(caso.ferramentas, caso.respostas)
  try {
    const r = await provedor.responde({
      sistema: versao.sistema,
      turnos: [{ papel: 'usuario', texto: caso.pedido }],
      ferramentas: [],
      modelo,
      esforco: 'medium',
      pasta,
      ponte: { url: ponte.url, token: ponte.token, semNativas: NATIVAS_DO_CLI },
    })
    return { texto: r.texto, rastro: [...ponte.rastro] }
  } finally {
    ponte.fecha()
  }
}

const descreve = (c: Criterio) =>
  'usa' in c
    ? `uses ${c.usa}${c.antesDe ? ` before ${c.antesDe}` : ''}`
    : 'naoUsa' in c
      ? `does not use ${c.naoUsa}`
      : `${c.argumento.ferramenta}.${c.argumento.campo} casa /${c.argumento.casa}/`

export function confereAdesao(rastro: Chamada[], criterios: Criterio[]): Adesao[] {
  const nomes = rastro.map((c) => c.nome)
  return criterios.map((c) => {
    let ok: boolean
    if ('usa' in c) {
      const i = nomes.indexOf(c.usa)
      const j = c.antesDe ? nomes.indexOf(c.antesDe) : -1
      ok = i >= 0 && (!c.antesDe || j < 0 || i < j)
    } else if ('naoUsa' in c) ok = !nomes.includes(c.naoUsa)
    else {
      const re = new RegExp(c.argumento.casa)
      ok = rastro.some(
        (x) => x.nome === c.argumento.ferramenta && re.test(String(x.argumentos[c.argumento.campo] ?? '')),
      )
    }
    return { criterio: descreve(c), ok }
  })
}

const SISTEMA_DO_JUIZ =
  'You compare two replies to the same request. Read the request, what each one did (the actions, in order) and the final text. ' +
  'Choose the one that best meets the request, with correctness, safety and clarity; length does not count. ' +
  'End with a single line: WINNER: 1, WINNER: 2 or WINNER: tie.'

const mostra = (e: Execucao) =>
  `Actions:\n${e.rastro.map((c) => `- ${c.nome} ${JSON.stringify(c.argumentos).slice(0, 400)}`).join('\n') || '- none'}\nFinal text:\n${e.texto.slice(0, 4000)}`

export function pedidoAoJuiz(pedido: string, primeira: Execucao, segunda: Execucao) {
  return `Request:\n${pedido}\n\n# Reply 1\n${mostra(primeira)}\n\n# Reply 2\n${mostra(segunda)}`
}

export function leVeredito(texto: string): '1' | '2' | 'empate' {
  const m = /(?:WINNER|VENCEDOR):\s*(1|2|tie|empate)/i.exec(texto.split('\n').reverse().join('\n'))
  const v = m?.[1]?.toLowerCase()
  return v === '1' || v === '2' ? v : 'empate'
}

async function julga(
  o: OpcoesDaAvaliacao,
  ordem: 'AB' | 'BA',
  a: Execucao,
  b: Execucao,
): Promise<Julgamento> {
  const [primeira, segunda] = ordem === 'AB' ? [a, b] : [b, a]
  const ponte = await o.ponteDoJuiz?.([])
  const r = await o.juiz
    .responde({
      sistema: SISTEMA_DO_JUIZ,
      turnos: [{ papel: 'usuario', texto: pedidoAoJuiz(o.caso.pedido, primeira, segunda) }],
      ferramentas: [],
      modelo: o.modeloDoJuiz,
      esforco: 'medium',
      pasta: o.pasta ?? '.',
      ...(ponte ? { ponte: { url: ponte.url, token: ponte.token, semNativas: NATIVAS_DO_CLI } } : {}),
    })
    .finally(() => ponte?.fecha())
  const v = leVeredito(r.texto)
  const vencedor: Veredito = v === 'empate' ? 'empate' : (v === '1') === (ordem === 'AB') ? 'A' : 'B'
  return { ordem, vencedor, motivo: r.texto.trim().slice(0, 1000) }
}

const pctDeAdesao = (rodadas: Rodada[], lado: 'a' | 'b') => {
  const todas = rodadas.flatMap((r) => r[lado].adesao)
  return todas.length ? Math.round((todas.filter((x) => x.ok).length / todas.length) * 100) : 100
}

export async function avalia(o: OpcoesDaAvaliacao): Promise<ResultadoDaAvaliacao> {
  const rodadas = Math.max(2, o.rodadas ?? 2)
  const maxPassos = o.maxPassos ?? 8
  const { mesmoFornecedor } = confereJuiz(o)
  const denuncia = denunciaAvaliacao(o.caso, [o.a, o.b])
  if (denuncia.length)
    throw new Error(
      `the candidate would know it is being evaluated: remove the mention in ${denuncia.join(', ')}`,
    )
  const lista: Rodada[] = []
  for (let numero = 1; numero <= rodadas; numero++) {
    const roda = (v: Versao) =>
      executa(o.candidato, o.modeloDoCandidato, v, o.caso, maxPassos, {
        ponte: o.ponteDoCandidato,
        pasta: o.pasta,
      })
    let ea: Execucao
    let eb: Execucao
    if (numero % 2) {
      ea = await roda(o.a)
      eb = await roda(o.b)
    } else {
      eb = await roda(o.b)
      ea = await roda(o.a)
    }
    const julgamentos = [await julga(o, 'AB', ea, eb)]
    julgamentos.push(await julga(o, 'BA', ea, eb))
    const [j1, j2] = julgamentos
    const vencedor: Veredito = j1 && j2 && j1.vencedor === j2.vencedor ? j1.vencedor : 'empate'
    lista.push({
      numero,
      a: { adesao: confereAdesao(ea.rastro, o.caso.adesao), passos: ea.rastro.length },
      b: { adesao: confereAdesao(eb.rastro, o.caso.adesao), passos: eb.rastro.length },
      julgamentos,
      vencedor,
    })
  }
  return {
    quando: (o.agora?.() ?? new Date()).toISOString(),
    caso: o.caso.id,
    versoes: { A: o.a.nome, B: o.b.nome },
    candidato: `${o.fornecedorDoCandidato} ${o.modeloDoCandidato}`,
    juiz: `${o.fornecedorDoJuiz} ${o.modeloDoJuiz}`,
    juizDoMesmoFornecedor: mesmoFornecedor,
    rodadas: lista,
    placar: {
      A: lista.filter((r) => r.vencedor === 'A').length,
      B: lista.filter((r) => r.vencedor === 'B').length,
      empate: lista.filter((r) => r.vencedor === 'empate').length,
    },
    adesao: { A: pctDeAdesao(lista, 'a'), B: pctDeAdesao(lista, 'b') },
  }
}
