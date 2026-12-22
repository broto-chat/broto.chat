import { mascaraValores } from '@broto/tipos'
import { SQL } from 'bun'

export const MAX_LINHAS = 200
const MAX_CELULA = 300
const MAX_SAIDA = 20_000

const COMECOS = new Set(['select', 'with', 'table', 'values', 'explain', 'show'])
const FUNCOES_COM_EFEITO =
  /\b(pg_terminate_backend|pg_sleep\w*|\w*_to_xml\w*|xpath_table|pg_cancel_backend|pg_reload_conf|pg_rotate_logfile|pg_promote|pg_switch_wal|pg_read_file|pg_read_binary_file|pg_ls_\w+|pg_stat_file|lo_import|lo_export|lo_\w+|dblink\w*|set_config|pg_advisory\w*|pg_notify|pg_logical_emit_message|pg_create_\w+|pg_drop_\w+|pg_replication_\w+)\s*\(/i

export function soOCodigo(consulta: string, nomes = false) {
  let saida = ''
  let i = 0
  const n = consulta.length
  while (i < n) {
    const c = consulta[i] as string
    const d = consulta[i + 1]
    if (c === '-' && d === '-') {
      while (i < n && consulta[i] !== '\n') i++
      saida += ' '
    } else if (c === '/' && d === '*') {
      let nivel = 1
      i += 2
      while (i < n && nivel > 0) {
        if (consulta[i] === '/' && consulta[i + 1] === '*') {
          nivel++
          i += 2
        } else if (consulta[i] === '*' && consulta[i + 1] === '/') {
          nivel--
          i += 2
        } else i++
      }
      if (nivel > 0) throw new Error('unterminated comment')
      saida += ' '
    } else if (c === "'" || c === '"') {
      if (c === '"' && /u&$/i.test(consulta.slice(Math.max(0, i - 2), i)))
        throw new Error('name with unicode escape (U&"...") does not run here')
      i++
      let dentro = ''
      while (i < n) {
        if (consulta[i] === c && consulta[i + 1] === c) {
          dentro += c
          i += 2
        } else if (consulta[i] === c) break
        else dentro += consulta[i++]
      }
      if (i >= n) throw new Error('texto entre aspas sem fim')
      i++
      saida += c === "'" ? "''" : nomes ? dentro : '"x"'
    } else if (c === '$') {
      const m = consulta.slice(i).match(/^\$([A-Za-z_]\w*)?\$/)
      if (!m) {
        saida += c
        i++
        continue
      }
      const fim = consulta.indexOf(m[0], i + m[0].length)
      if (fim < 0) throw new Error('bloco $$ sem fim')
      i = fim + m[0].length
      saida += "''"
    } else {
      saida += c
      i++
    }
  }
  return saida
}

export function confereConsulta(
  consulta: string,
): { ok: true; sql: string; select: boolean } | { ok: false; motivo: string } {
  const bruta = consulta.trim().replace(/;\s*$/, '')
  if (!bruta) return { ok: false, motivo: 'the query is empty' }
  if (bruta.length > 20_000) return { ok: false, motivo: 'a consulta passa de 20 mil caracteres' }
  let codigo: string
  try {
    codigo = soOCodigo(bruta)
  } catch (erro) {
    return { ok: false, motivo: (erro as Error).message }
  }
  if (codigo.includes(';'))
    return { ok: false, motivo: 'send one statement at a time, with no semicolon in the middle' }
  const primeira =
    codigo
      .trim()
      .match(/^\(*\s*([A-Za-z]+)/)?.[1]
      ?.toLowerCase() ?? ''
  if (!COMECOS.has(primeira))
    return { ok: false, motivo: 'read-only queries only: SELECT, WITH, TABLE, VALUES, EXPLAIN or SHOW' }
  let comNomes: string
  try {
    comNomes = soOCodigo(bruta, true)
  } catch (erro) {
    return { ok: false, motivo: (erro as Error).message }
  }
  const proibida = (codigo.match(FUNCOES_COM_EFEITO) ?? comNomes.match(FUNCOES_COM_EFEITO))?.[1]
  if (proibida) return { ok: false, motivo: `the function ${proibida} does not run here` }
  if (/\binto\b/i.test(codigo) && primeira !== 'explain')
    return { ok: false, motivo: 'SELECT INTO creates a table; it does not run here' }
  return { ok: true, sql: bruta, select: ['select', 'with', 'table', 'values'].includes(primeira) }
}

export function enderecoDoBanco(valor: string) {
  let u: URL
  try {
    u = new URL(valor.trim())
  } catch {
    throw new Error('the vault value is not a database address (postgres://user:password@host:5432/database)')
  }
  if (u.protocol !== 'postgres:' && u.protocol !== 'postgresql:')
    throw new Error('Postgres databases only: the vault address must start with postgres://')
  if (!u.hostname && !u.searchParams.get('host')) throw new Error('the vault address has no host')
  return u
}

const celula = (v: unknown): string => {
  if (v === null || v === undefined) return 'NULL'
  if (v instanceof Date) return v.toISOString()
  if (v instanceof Uint8Array) return `<${v.length} bytes>`
  const t =
    typeof v === 'object' ? JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? String(x) : x)) : String(v)
  const limpo = t.replace(/[\t\r\n]+/g, ' ')
  return limpo.length > MAX_CELULA ? `${limpo.slice(0, MAX_CELULA)}…` : limpo
}

export function formataLinhas(linhas: Record<string, unknown>[], cortadas: boolean) {
  if (linhas.length === 0) return 'Nenhuma linha.'
  const colunas = Object.keys(linhas[0] as Record<string, unknown>)
  const partes = [colunas.join('\t')]
  let tamanho = partes[0]?.length ?? 0
  let mostradas = 0
  for (const l of linhas) {
    const linha = colunas.map((c) => celula(l[c])).join('\t')
    if (tamanho + linha.length > MAX_SAIDA) break
    partes.push(linha)
    tamanho += linha.length + 1
    mostradas++
  }
  const total = `${mostradas} ${mostradas === 1 ? 'row' : 'rows'}`
  const aviso =
    cortadas || mostradas < linhas.length
      ? ` (truncated: there is more; filter or aggregate in SQL to see the rest)`
      : ''
  return `${partes.join('\n')}\n\n${total}${aviso}.`
}

export interface OpcoesConsulta {
  segundos?: number
  sinal?: AbortSignal
}

export async function consultaSoLeitura(endereco: string, consulta: string, o: OpcoesConsulta = {}) {
  const c = confereConsulta(consulta)
  if (!c.ok) throw new Error(c.motivo)
  const u = enderecoDoBanco(endereco)
  const segundos = Math.min(Math.max(o.segundos ?? 15, 1), 60)
  const sql = new SQL(u.toString(), { max: 1, connectionTimeout: 10, idleTimeout: 5 })
  const fecha = () => void sql.close({ timeout: 0 }).catch(() => {})
  o.sinal?.addEventListener('abort', fecha, { once: true })
  try {
    const texto = c.select ? `SELECT * FROM (${c.sql}\n) AS consulta LIMIT ${MAX_LINHAS + 1}` : c.sql
    const linhas = (await sql.begin('read only', async (tx) => {
      await tx.unsafe(`SET LOCAL statement_timeout = ${segundos * 1000}`)
      await tx.unsafe(`SET LOCAL lock_timeout = ${Math.min(segundos, 5) * 1000}`)
      await tx.unsafe(`SET LOCAL idle_in_transaction_session_timeout = ${(segundos + 5) * 1000}`)
      return [...(await tx.unsafe(texto))] as Record<string, unknown>[]
    })) as Record<string, unknown>[]
    const cortadas = linhas.length > MAX_LINHAS
    return { linhas: linhas.slice(0, MAX_LINHAS), cortadas }
  } catch (erro) {
    const senha = decodeURIComponent(u.password)
    let msg = (erro as Error).message ?? String(erro)
    msg = msg.split(endereco).join('<vault address>')
    msg = mascaraValores([senha], 3)(msg)
    throw new Error(msg.slice(0, 600))
  } finally {
    o.sinal?.removeEventListener('abort', fecha)
    fecha()
  }
}
