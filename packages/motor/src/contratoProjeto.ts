import {
  ARQUIVO_CONTRATO,
  achadosDaSaida,
  aspas,
  CATRACA_PADRAO,
  type Catraca,
  type ContratoProjeto,
  comandoDaProva,
  comandoDaRegra,
  comPathDoAmbiente,
  comparaCatraca,
  contaAchados,
  falhasDaProva,
  type Mudanca,
  pathDoAmbiente,
  relatorioDasRegras,
  scriptDoAmbiente,
  validaContrato,
} from '@broto/tipos/contrato'
import { patchId } from './patchId'

export type Rodar = (
  comando: string,
  segundos?: number,
) => Promise<{ codigo: number; saida: string; estouro: 'tempo' | 'saida' | null }>

export interface PortaoRodado {
  nome: string
  ok: boolean
  saida: string
}

export interface Verificacao {
  raiz: string
  sha: string
  repositorio: string | null
  ramo: string
  contrato: ContratoProjeto | null
  errosDoContrato: string[]
  piorou: Mudanca[]
  melhorou: Mudanca[]
  relatorioRegras: string
  falhasDosExemplos: string[]
  semExemplos: string[]
  portoes: PortaoRodado[]
  ok: boolean
  patchId?: string | null
  ambiente?: string[]
}

export const MAX_TENTATIVAS_ANTES_DE_CHAMAR_A_PESSOA = 3
const VERIFICACAO_VALE_POR_MS = 6 * 3_600_000
const MARCA = '@@broto-regra '
const MARCA_DA_PROVA = '@@broto-prova '

function separaPorMarca(saida: string, marca: string): Map<string, string> {
  const partes = new Map<string, string[]>()
  let atual: string | null = null
  for (const linha of saida.split('\n')) {
    if (linha.startsWith(marca)) {
      atual = linha.slice(marca.length).trim()
      partes.set(atual, [])
    } else if (atual) partes.get(atual)?.push(linha)
  }
  return new Map([...partes].map(([id, linhas]) => [id, linhas.join('\n')]))
}

export function repositorioDoRemoto(url: string): string | null {
  const m = /github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url.trim())
  return m ? `${m[1]}/${m[2]}`.toLowerCase() : null
}

export function pastaDoComando(comando: string): string {
  const m = /^\s*cd\s+("[^"]+"|'[^']+'|[^\s&;|]+)\s*(?:&&|;)/.exec(comando)
  if (!m) return '.'
  return (m[1] as string).replace(/^["']|["']$/g, '')
}

export const juntaPeloGh = (comando: string) => /(^|[\s;&|(])gh\s+pr\s+merge\b/.test(comando)

export const juntaPeloApp = (nome: string) => /(^|__|_)merge_pull_request$/.test(nome)

export const abrePrPeloGh = (comando: string) => /(^|[\s;&|(])gh\s+pr\s+(create|ready|merge)\b/.test(comando)

export const abrePrPeloApp = (nome: string) => /(^|__|_)(create_pull_request|merge_pull_request)$/.test(nome)

export async function verificaProjeto(
  rodar: Rodar,
  pasta: string,
  comPortoes: boolean,
): Promise<Verificacao> {
  const cd = `cd ${aspas(pasta)} && `
  const git = await rodar(
    `${cd}git rev-parse --show-toplevel && git rev-parse HEAD && git rev-parse --abbrev-ref HEAD && (git remote get-url origin 2>/dev/null || echo)`,
  )
  if (git.codigo !== 0) throw new Error(`${pasta} não é um repositório git`)
  const [raiz = '', sha = '', ramo = '', remoto = ''] = git.saida.split('\n').map((l) => l.trim())
  const repositorio = repositorioDoRemoto(remoto)
  const diff = repositorio
    ? await rodar(
        `cd ${aspas(raiz)} && base="$(git merge-base HEAD "$(git symbolic-ref -q --short refs/remotes/origin/HEAD || echo origin/main)")" && git diff --no-color --no-ext-diff -M --src-prefix=a/ --dst-prefix=b/ "$base" HEAD`,
        60,
      )
    : null
  const base: Verificacao = {
    raiz,
    sha,
    ramo,
    repositorio,
    patchId: diff?.codigo === 0 && !diff.estouro ? patchId(diff.saida) : null,
    contrato: null,
    errosDoContrato: [],
    piorou: [],
    melhorou: [],
    relatorioRegras: '',
    falhasDosExemplos: [],
    semExemplos: [],
    portoes: [],
    ok: true,
  }
  const naRaiz = `cd ${aspas(raiz)} && `
  const lido = await rodar(`${naRaiz}cat ${ARQUIVO_CONTRATO} 2>/dev/null`)
  if (lido.codigo !== 0 || !lido.saida.trim()) return base
  let bruto: unknown
  try {
    bruto = JSON.parse(lido.saida)
  } catch {
    return { ...base, errosDoContrato: ['broto.json não é JSON válido'], ok: false }
  }
  const v = validaContrato(bruto)
  if (!v.ok) return { ...base, errosDoContrato: v.erros, ok: false }
  const contrato = v.contrato

  const regras = contrato.regras.length
    ? await rodar(
        `${naRaiz}${contrato.regras.map((r) => `echo ${aspas(MARCA + r.id)}; ${comandoDaRegra(r)} || true`).join('; ')}`,
        120,
      )
    : { codigo: 0, saida: '', estouro: null }
  const porRegra = separaPorMarca(regras.saida, MARCA)
  const achados = contrato.regras.flatMap((r) => achadosDaSaida(r, porRegra.get(r.id) ?? ''))
  const comExemplos = contrato.regras.filter((r) => r.exemplos)
  const provas = comExemplos.length
    ? await rodar(
        comExemplos.map((r) => `echo ${aspas(MARCA_DA_PROVA + r.id)}; ${comandoDaProva(r)}`).join('; '),
        120,
      )
    : { saida: '' }
  const porProva = separaPorMarca(provas.saida, MARCA_DA_PROVA)
  const falhasDosExemplos = comExemplos.flatMap((r) => falhasDaProva(r, porProva.get(r.id) ?? ''))
  const lidaCatraca = await rodar(`${naRaiz}cat ${aspas(contrato.catraca ?? CATRACA_PADRAO)} 2>/dev/null`)
  let guardada: Catraca = {}
  try {
    if (lidaCatraca.codigo === 0 && lidaCatraca.saida.trim())
      guardada = JSON.parse(lidaCatraca.saida) as Catraca
  } catch {
    guardada = {}
  }
  const comp = comparaCatraca(guardada, contaAchados(contrato.regras, achados))

  const portoes: PortaoRodado[] = []
  let path: string[] = []
  if (comPortoes && contrato.ambiente) {
    const r = await rodar(`cd ${aspas(raiz)} || exit 1\n${scriptDoAmbiente(contrato.ambiente)}`, 900)
    path = pathDoAmbiente(r.saida)
    if (r.codigo !== 0 || r.estouro)
      portoes.push({
        nome: 'ambiente',
        ok: false,
        saida: `${r.estouro === 'tempo' ? 'passou do limite de 900 s\n' : ''}${r.saida.slice(-3000)}`,
      })
  }
  if (comPortoes && !portoes.length)
    for (const p of contrato.portoes) {
      const r = await rodar(`${naRaiz}${comPathDoAmbiente(p.comando, path)}`, p.segundos ?? 600)
      portoes.push({
        nome: p.nome,
        ok: r.codigo === 0 && !r.estouro,
        saida:
          (r.estouro === 'tempo' ? `passou do limite de ${p.segundos ?? 600} s\n` : '') +
          r.saida.slice(-3000),
      })
    }
  return {
    ...base,
    contrato,
    piorou: comp.piorou,
    melhorou: comp.melhorou,
    relatorioRegras: relatorioDasRegras(contrato.regras, comp, achados),
    falhasDosExemplos,
    semExemplos: contrato.regras.filter((r) => !r.exemplos).map((r) => r.id),
    portoes,
    ok: !comp.piorou.length && !falhasDosExemplos.length && portoes.every((p) => p.ok),
    ...(path.length ? { ambiente: path } : {}),
  }
}

const textoDoAmbiente = (path: string[]) =>
  `Este projeto pede o ambiente do broto.json, que o broto preparou. Nos seus comandos aqui, comece por: ${comPathDoAmbiente('', path).replace(/ && $/, '')}`

const semExemplosTexto = (ids: string[]) =>
  `Regra(s) sem exemplos: ${ids.join(', ')}. Acrescente a cada uma "exemplos" com "casa" (o que ela pega) e "naoCasa" (o que ela deixa passar): é como a regra prova que funciona.`

export function textoDaVerificacao(v: Verificacao, tentativa: number): string {
  if (v.errosDoContrato.length)
    return `O broto.json de ${v.raiz} está inválido:\n${v.errosDoContrato.map((e) => `- ${e}`).join('\n')}\nCorrija o contrato antes de seguir.`
  if (!v.contrato)
    return `${v.raiz} não tem broto.json: não há portões para conferir. Rode os testes do projeto antes de abrir o PR.`
  const partes: string[] = []
  if (v.ok) {
    partes.push(
      `Contrato em dia em ${v.raiz} (${v.ramo}, ${v.sha.slice(0, 7)}): ${v.contrato.regras.length} regras` +
        (v.portoes.length
          ? ` e ${v.portoes.length} portões passaram.`
          : '. Os portões não rodaram desta vez.'),
    )
    if (v.semExemplos.length) partes.push(semExemplosTexto(v.semExemplos))
    if (v.ambiente?.length) partes.push(textoDoAmbiente(v.ambiente))
    if (v.melhorou.length)
      partes.push(
        `Você limpou casos antigos em ${v.melhorou.length} arquivo(s): desça a catraca no mesmo PR (bun run verificar --descer, ou atualize ${v.contrato.catraca ?? CATRACA_PADRAO}).`,
      )
    return partes.join('\n')
  }
  partes.push(
    `O contrato de ${v.raiz} não passou (tentativa ${tentativa} de ${MAX_TENTATIVAS_ANTES_DE_CHAMAR_A_PESSOA}).`,
  )
  if (v.relatorioRegras) partes.push(`\nRegras quebradas:\n${v.relatorioRegras}`)
  if (v.falhasDosExemplos.length)
    partes.push(
      `\nRegras que não provam o que dizem (acerte o padrão ou os exemplos no broto.json):\n${v.falhasDosExemplos.map((f) => `- ${f}`).join('\n')}`,
    )
  for (const p of v.portoes.filter((x) => !x.ok)) partes.push(`\nPortão ${p.nome} falhou:\n${p.saida}`)
  partes.push(
    tentativa >= MAX_TENTATIVAS_ANTES_DE_CHAMAR_A_PESSOA
      ? '\nJá foram as tentativas deste trabalho. Pare aqui: conte à pessoa o que falha, o que você tentou e pergunte como seguir. Não contorne a regra nem desligue o portão.'
      : '\nCorrija a causa (não desligue a checagem nem contorne a regra) e rode verificar_projeto de novo antes de abrir o PR.',
  )
  return partes.join('\n')
}

interface Registro {
  ok: boolean
  em: number
  execucaoId: string
  raiz: string
}

export interface Veredito {
  repositorio: string
  numero: number
  patchId: string
  sha: string
  verificadorId: string
  verificador: string
  aprovado: boolean
  motivo: string
  em: number
}

export type ConsultaVeredito =
  | { ok: true; veredito: Veredito }
  | { ok: false; falta: 'nenhum' | 'autor' | 'reprovado'; veredito?: Veredito }

export class RegistroVerificacoes {
  private readonly porCommit = new Map<string, Registro>()
  private readonly porRamo = new Map<string, Registro>()
  private readonly porPatch = new Map<string, Registro>()
  private readonly falhas = new Map<string, number>()
  private readonly comContrato = new Set<string>()
  private readonly autores = new Map<string, Set<string>>()
  private readonly vereditos = new Map<string, Veredito[]>()

  constructor(private readonly agora: () => number = Date.now) {}

  anota(agenteId: string, execucaoId: string, v: Verificacao) {
    const r: Registro = { ok: v.ok, em: this.agora(), execucaoId, raiz: v.raiz }
    this.porCommit.set(`${agenteId}|${v.raiz}|${v.sha}`, r)
    if (v.repositorio) {
      this.porRamo.set(`${agenteId}|${v.repositorio}|${v.ramo}`, r)
      if (v.contrato) this.comContrato.add(v.repositorio)
      this.marcaAutor(v.repositorio, `ramo:${v.ramo}`, agenteId)
      if (v.patchId) {
        this.porPatch.set(`${agenteId}|${v.repositorio}|${v.patchId}`, r)
        this.marcaAutor(v.repositorio, `patch:${v.patchId}`, agenteId)
      }
    }
    const chave = `${execucaoId}|${v.raiz}`
    if (v.ok) this.falhas.delete(chave)
    else this.falhas.set(chave, (this.falhas.get(chave) ?? 0) + 1)
    return this.falhas.get(chave) ?? 0
  }

  tentativas(execucaoId: string, raiz: string) {
    return this.falhas.get(`${execucaoId}|${raiz}`) ?? 0
  }

  passouNoCommit(agenteId: string, raiz: string, sha: string) {
    const r = this.porCommit.get(`${agenteId}|${raiz}|${sha}`)
    return !!r && r.ok && this.agora() - r.em < VERIFICACAO_VALE_POR_MS
  }

  passouNoPatch(agenteId: string, repositorio: string, patchId: string) {
    const r = this.porPatch.get(`${agenteId}|${repositorio.toLowerCase()}|${patchId}`)
    return !!r && r.ok && this.agora() - r.em < VERIFICACAO_VALE_POR_MS
  }

  passouNoRamo(agenteId: string, repositorio: string, ramo: string) {
    const r = this.porRamo.get(`${agenteId}|${repositorio.toLowerCase()}|${ramo}`)
    return !!r && r.ok && this.agora() - r.em < VERIFICACAO_VALE_POR_MS
  }

  raizDoRamo(agenteId: string, repositorio: string, ramo: string) {
    return this.porRamo.get(`${agenteId}|${repositorio.toLowerCase()}|${ramo}`)?.raiz ?? null
  }

  temContrato(repositorio: string) {
    return this.comContrato.has(repositorio.toLowerCase())
  }

  anotaAutor(repositorio: string, ramo: string, agenteId: string) {
    this.marcaAutor(repositorio, `ramo:${ramo}`, agenteId)
  }

  private marcaAutor(repositorio: string, onde: string, agenteId: string) {
    const chave = `${repositorio.toLowerCase()}|${onde}`
    const quem = this.autores.get(chave) ?? new Set<string>()
    quem.add(agenteId)
    this.autores.set(chave, quem)
  }

  autoresDe(repositorio: string, ramos: string[], patchId: string | null) {
    const repo = repositorio.toLowerCase()
    return new Set([
      ...ramos.filter(Boolean).flatMap((r) => [...(this.autores.get(`${repo}|ramo:${r}`) ?? [])]),
      ...(patchId ? (this.autores.get(`${repo}|patch:${patchId}`) ?? []) : []),
    ])
  }

  anotaVeredito(v: Omit<Veredito, 'em'>) {
    const chave = `${v.repositorio.toLowerCase()}|${v.patchId}`
    const lista = (this.vereditos.get(chave) ?? []).filter((x) => x.verificadorId !== v.verificadorId)
    lista.push({ ...v, repositorio: v.repositorio.toLowerCase(), em: this.agora() })
    this.vereditos.set(chave, lista)
  }

  veredito(repositorio: string, patchId: string, autores: Set<string>): ConsultaVeredito {
    const validos = (this.vereditos.get(`${repositorio.toLowerCase()}|${patchId}`) ?? [])
      .filter((v) => this.agora() - v.em < VERIFICACAO_VALE_POR_MS)
      .sort((a, b) => a.em - b.em)
    const independentes = validos.filter((v) => !autores.has(v.verificadorId))
    const ultimo = independentes.at(-1)
    if (ultimo?.aprovado) return { ok: true, veredito: ultimo }
    if (ultimo) return { ok: false, falta: 'reprovado', veredito: ultimo }
    const doAutor = validos.at(-1)
    return doAutor ? { ok: false, falta: 'autor', veredito: doAutor } : { ok: false, falta: 'nenhum' }
  }
}

export const verificacoes = new RegistroVerificacoes()
