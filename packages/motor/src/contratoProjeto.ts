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
  exemplosObrigatorios,
  falhasDaProva,
  type Mudanca,
  PRAZO_DOS_EXEMPLOS,
  pathDoAmbiente,
  type RegraContrato,
  relatorioDasRegras,
  scriptDoAmbiente,
  validaContrato,
} from '@broto/tipos/contrato'
import { COMANDO_DAS_EXTENSOES, linguagensDoProjeto } from '@broto/tipos/contratoInicial'
import { leArquivoInteiro } from './leArquivoInteiro'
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

export function separaPorMarca(saida: string, marca: string): Map<string, string> {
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

export async function linguagensDaRaiz(rodar: Rodar, raiz: string) {
  const ext = await rodar(`cd ${aspas(raiz)} && ${COMANDO_DAS_EXTENSOES}`, 60)
  return linguagensDoProjeto(ext.saida)
}

export async function regrasProvadas(
  rodar: Rodar,
  candidatas: RegraContrato[],
): Promise<{ regras: RegraContrato[]; semProva: string[] }> {
  if (!candidatas.length) return { regras: [], semProva: [] }
  const provas = await rodar(
    candidatas.map((r) => `echo ${aspas(MARCA_DA_PROVA + r.id)}; ${comandoDaProva(r)}`).join('; '),
    120,
  )
  const porProva = separaPorMarca(provas.saida, MARCA_DA_PROVA)
  const provada = (r: RegraContrato) => !falhasDaProva(r, porProva.get(r.id) ?? '').length
  return {
    regras: candidatas.filter(provada),
    semProva: candidatas.filter((r) => !provada(r)).map((r) => r.id),
  }
}

export async function achadosDasRegras(rodar: Rodar, raiz: string, regras: RegraContrato[]) {
  if (!regras.length) return []
  const r = await rodar(
    `cd ${aspas(raiz)} && ${regras.map((x) => `echo ${aspas(MARCA + x.id)}; ${comandoDaRegra(x)} || true`).join('; ')}`,
    120,
  )
  const porRegra = separaPorMarca(r.saida, MARCA)
  return regras.flatMap((x) => achadosDaSaida(x, porRegra.get(x.id) ?? ''))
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
  agora = Date.now(),
): Promise<Verificacao> {
  const cd = `cd ${aspas(pasta)} && `
  const git = await rodar(
    `${cd}git rev-parse --show-toplevel && git rev-parse HEAD && git rev-parse --abbrev-ref HEAD && (git remote get-url origin 2>/dev/null || echo)`,
  )
  if (git.codigo !== 0) throw new Error(`${pasta} is not a git repository`)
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
  const lido = await leArquivoInteiro(rodar, naRaiz, ARQUIVO_CONTRATO)
  if (lido.codigo !== 0 || !lido.saida.trim()) return base
  let bruto: unknown
  try {
    bruto = JSON.parse(lido.saida)
  } catch {
    return { ...base, errosDoContrato: ['broto.json is not valid JSON'], ok: false }
  }
  const v = validaContrato(bruto, { exigeExemplos: exemplosObrigatorios(agora) })
  if (!v.ok) return { ...base, errosDoContrato: v.erros, ok: false }
  const contrato = v.contrato

  const achados = await achadosDasRegras(rodar, raiz, contrato.regras)
  const comExemplos = contrato.regras.filter((r) => r.exemplos)
  const provas = comExemplos.length
    ? await rodar(
        comExemplos.map((r) => `echo ${aspas(MARCA_DA_PROVA + r.id)}; ${comandoDaProva(r)}`).join('; '),
        120,
      )
    : { saida: '' }
  const porProva = separaPorMarca(provas.saida, MARCA_DA_PROVA)
  const falhasDosExemplos = comExemplos.flatMap((r) => falhasDaProva(r, porProva.get(r.id) ?? ''))
  const lidaCatraca = await leArquivoInteiro(rodar, naRaiz, aspas(contrato.catraca ?? CATRACA_PADRAO))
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
  `This project asks for the broto.json environment, which broto prepared. In your commands here, start with: ${comPathDoAmbiente('', path).replace(/ && $/, '')}`

const semExemplosTexto = (ids: string[]) =>
  `Rule(s) without examples: ${ids.join(', ')}. Add to each one "exemplos" with "casa" (what it catches) and "naoCasa" (what it lets through): that is how the rule proves it works. Until ${PRAZO_DOS_EXEMPLOS.split('-').reverse().join('/')} it is a warning; after that, a rule without examples makes the contract fail.`

export function textoDaVerificacao(v: Verificacao, tentativa: number): string {
  if (v.errosDoContrato.length)
    return `The broto.json of ${v.raiz} is invalid:\n${v.errosDoContrato.map((e) => `- ${e}`).join('\n')}\nFix the contract before going on.`
  if (!v.contrato)
    return `${v.raiz} has no broto.json: there are no gates to check. Run the project tests before opening the PR.`
  const partes: string[] = []
  if (v.ok) {
    partes.push(
      `Contract up to date in ${v.raiz} (${v.ramo}, ${v.sha.slice(0, 7)}): ${v.contrato.regras.length} rules` +
        (v.portoes.length ? ` and ${v.portoes.length} gates passed.` : '. The gates did not run this time.'),
    )
    if (v.semExemplos.length) partes.push(semExemplosTexto(v.semExemplos))
    if (v.ambiente?.length) partes.push(textoDoAmbiente(v.ambiente))
    if (v.melhorou.length)
      partes.push(
        `You cleaned old cases in ${v.melhorou.length} file(s): lower the ratchet in the same PR (bun run verificar --descer, or update ${v.contrato.catraca ?? CATRACA_PADRAO}).`,
      )
    return partes.join('\n')
  }
  partes.push(
    `The contract of ${v.raiz} did not pass (attempt ${tentativa} of ${MAX_TENTATIVAS_ANTES_DE_CHAMAR_A_PESSOA}).`,
  )
  if (v.relatorioRegras) partes.push(`\nBroken rules:\n${v.relatorioRegras}`)
  if (v.falhasDosExemplos.length)
    partes.push(
      `\nRules that do not prove what they say (fix the pattern or the examples in broto.json):\n${v.falhasDosExemplos.map((f) => `- ${f}`).join('\n')}`,
    )
  for (const p of v.portoes.filter((x) => !x.ok)) partes.push(`\nGate ${p.nome} failed:\n${p.saida}`)
  partes.push(
    tentativa >= MAX_TENTATIVAS_ANTES_DE_CHAMAR_A_PESSOA
      ? '\nThe attempts for this job are used up. Stop here: tell the person what fails, what you tried and ask how to proceed. Do not work around the rule or turn off the gate.'
      : '\nFix the cause (do not turn off the check or work around the rule) and run verificar_projeto again before opening the PR.',
  )
  return partes.join('\n')
}

interface Registro {
  ok: boolean
  em: number
  execucaoId: string
  raiz: string
}

export class RegistroVerificacoes {
  private readonly porCommit = new Map<string, Registro>()
  private readonly porRamo = new Map<string, Registro>()
  private readonly porPatch = new Map<string, Registro>()
  private readonly falhas = new Map<string, number>()
  private readonly comContrato = new Set<string>()

  constructor(private readonly agora: () => number = Date.now) {}

  anota(agenteId: string, execucaoId: string, v: Verificacao) {
    const r: Registro = { ok: v.ok, em: this.agora(), execucaoId, raiz: v.raiz }
    this.porCommit.set(`${agenteId}|${v.raiz}|${v.sha}`, r)
    if (v.repositorio) {
      this.porRamo.set(`${agenteId}|${v.repositorio}|${v.ramo}`, r)
      if (v.contrato) this.comContrato.add(v.repositorio)
      if (v.patchId) this.porPatch.set(`${agenteId}|${v.repositorio}|${v.patchId}`, r)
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
}

export const verificacoes = new RegistroVerificacoes()
