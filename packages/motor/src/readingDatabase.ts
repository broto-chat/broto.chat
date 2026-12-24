import { valueMask } from '@broto/tipos'
import { SQL } from 'bun'

export const MAX_LINES = 200
const MAX_CELL = 300
const MAX_OUTPUT = 20_000

const STARTS = new Set(['select', 'with', 'table', 'values', 'explain', 'show'])
const FUNCTIONS_WITH_EFFECT =
  /\b(pg_terminate_backend|pg_sleep\w*|\w*_to_xml\w*|xpath_table|pg_cancel_backend|pg_reload_conf|pg_rotate_logfile|pg_promote|pg_switch_wal|pg_read_file|pg_read_binary_file|pg_ls_\w+|pg_stat_file|lo_import|lo_export|lo_\w+|dblink\w*|set_config|pg_advisory\w*|pg_notify|pg_logical_emit_message|pg_create_\w+|pg_drop_\w+|pg_replication_\w+)\s*\(/i

export function onlyCode(query: string, names = false) {
  let output = ''
  let i = 0
  const n = query.length
  while (i < n) {
    const c = query[i] as string
    const d = query[i + 1]
    if (c === '-' && d === '-') {
      while (i < n && query[i] !== '\n') i++
      output += ' '
    } else if (c === '/' && d === '*') {
      let level = 1
      i += 2
      while (i < n && level > 0) {
        if (query[i] === '/' && query[i + 1] === '*') {
          level++
          i += 2
        } else if (query[i] === '*' && query[i + 1] === '/') {
          level--
          i += 2
        } else i++
      }
      if (level > 0) throw new Error('unterminated comment')
      output += ' '
    } else if (c === "'" || c === '"') {
      if (c === '"' && /u&$/i.test(query.slice(Math.max(0, i - 2), i)))
        throw new Error('name with unicode escape (U&"...") does not run here')
      i++
      let inside = ''
      while (i < n) {
        if (query[i] === c && query[i + 1] === c) {
          inside += c
          i += 2
        } else if (query[i] === c) break
        else inside += query[i++]
      }
      if (i >= n) throw new Error('texto entre aspas sem fim')
      i++
      output += c === "'" ? "''" : names ? inside : '"x"'
    } else if (c === '$') {
      const m = query.slice(i).match(/^\$([A-Za-z_]\w*)?\$/)
      if (!m) {
        output += c
        i++
        continue
      }
      const end = query.indexOf(m[0], i + m[0].length)
      if (end < 0) throw new Error('bloco $$ sem fim')
      i = end + m[0].length
      output += "''"
    } else {
      output += c
      i++
    }
  }
  return output
}

export function checkQuery(
  query: string,
): { ok: true; sql: string; select: boolean } | { ok: false; motivo: string } {
  const raw = query.trim().replace(/;\s*$/, '')
  if (!raw) return { ok: false, motivo: 'the query is empty' }
  if (raw.length > 20_000) return { ok: false, motivo: 'a consulta passa de 20 mil caracteres' }
  let code: string
  try {
    code = onlyCode(raw)
  } catch (error) {
    return { ok: false, motivo: (error as Error).message }
  }
  if (code.includes(';'))
    return { ok: false, motivo: 'send one statement at a time, with no semicolon in the middle' }
  const first =
    code
      .trim()
      .match(/^\(*\s*([A-Za-z]+)/)?.[1]
      ?.toLowerCase() ?? ''
  if (!STARTS.has(first))
    return { ok: false, motivo: 'read-only queries only: SELECT, WITH, TABLE, VALUES, EXPLAIN or SHOW' }
  let withNames: string
  try {
    withNames = onlyCode(raw, true)
  } catch (error) {
    return { ok: false, motivo: (error as Error).message }
  }
  const forbidden = (code.match(FUNCTIONS_WITH_EFFECT) ?? withNames.match(FUNCTIONS_WITH_EFFECT))?.[1]
  if (forbidden) return { ok: false, motivo: `the function ${forbidden} does not run here` }
  if (/\binto\b/i.test(code) && first !== 'explain')
    return { ok: false, motivo: 'SELECT INTO creates a table; it does not run here' }
  return { ok: true, sql: raw, select: ['select', 'with', 'table', 'values'].includes(first) }
}

export function databaseAddress(value: string) {
  let u: URL
  try {
    u = new URL(value.trim())
  } catch {
    throw new Error('the vault value is not a database address (postgres://user:password@host:5432/database)')
  }
  if (u.protocol !== 'postgres:' && u.protocol !== 'postgresql:')
    throw new Error('Postgres databases only: the vault address must start with postgres://')
  if (!u.hostname && !u.searchParams.get('host')) throw new Error('the vault address has no host')
  return u
}

const cell = (v: unknown): string => {
  if (v === null || v === undefined) return 'NULL'
  if (v instanceof Date) return v.toISOString()
  if (v instanceof Uint8Array) return `<${v.length} bytes>`
  const t =
    typeof v === 'object' ? JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? String(x) : x)) : String(v)
  const clean = t.replace(/[\t\r\n]+/g, ' ')
  return clean.length > MAX_CELL ? `${clean.slice(0, MAX_CELL)}…` : clean
}

export function formatLines(lines: Record<string, unknown>[], cut: boolean) {
  if (lines.length === 0) return 'No rows.'
  const columns = Object.keys(lines[0] as Record<string, unknown>)
  const parts = [columns.join('\t')]
  let size = parts[0]?.length ?? 0
  let shown = 0
  for (const l of lines) {
    const line = columns.map((c) => cell(l[c])).join('\t')
    if (size + line.length > MAX_OUTPUT) break
    parts.push(line)
    size += line.length + 1
    shown++
  }
  const total = `${shown} ${shown === 1 ? 'row' : 'rows'}`
  const notice =
    cut || shown < lines.length
      ? ` (truncated: there is more; filter or aggregate in SQL to see the rest)`
      : ''
  return `${parts.join('\n')}\n\n${total}${notice}.`
}

export interface QueryOptions {
  segundos?: number
  sinal?: AbortSignal
}

export async function readingOnlyQuery(address: string, query: string, o: QueryOptions = {}) {
  const c = checkQuery(query)
  if (!c.ok) throw new Error(c.motivo)
  const u = databaseAddress(address)
  const seconds = Math.min(Math.max(o.segundos ?? 15, 1), 60)
  const sql = new SQL(u.toString(), { max: 1, connectionTimeout: 10, idleTimeout: 5 })
  const close = () => void sql.close({ timeout: 0 }).catch(() => {})
  o.sinal?.addEventListener('abort', close, { once: true })
  try {
    const text = c.select ? `SELECT * FROM (${c.sql}\n) AS consulta LIMIT ${MAX_LINES + 1}` : c.sql
    const lines = (await sql.begin('read only', async (tx) => {
      await tx.unsafe(`SET LOCAL statement_timeout = ${seconds * 1000}`)
      await tx.unsafe(`SET LOCAL lock_timeout = ${Math.min(seconds, 5) * 1000}`)
      await tx.unsafe(`SET LOCAL idle_in_transaction_session_timeout = ${(seconds + 5) * 1000}`)
      return [...(await tx.unsafe(text))] as Record<string, unknown>[]
    })) as Record<string, unknown>[]
    const cut = lines.length > MAX_LINES
    return { linhas: lines.slice(0, MAX_LINES), cortadas: cut }
  } catch (error) {
    const password = decodeURIComponent(u.password)
    let msg = (error as Error).message ?? String(error)
    msg = msg.split(address).join('<vault address>')
    msg = valueMask([password], 3)(msg)
    throw new Error(msg.slice(0, 600))
  } finally {
    o.sinal?.removeEventListener('abort', close)
    close()
  }
}
