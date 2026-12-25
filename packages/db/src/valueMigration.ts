import mapa from '../english-values.json'

export type ValueColumn = { default?: string; values: Record<string, string> }
export type ValueIndex = { name: string; before: string; after: string }
export type DataPath = {
  table: 'events' | 'changes' | 'watchers'
  match: string
  key: string
  field?: string
  renameTo?: string
  object?: boolean
}
export type ValueGroup = {
  status: 'migrated' | 'planned'
  columns: Record<string, ValueColumn>
  json?: Record<string, { values: Record<string, string> }>
  values?: Record<string, Record<string, string>>
  paths?: DataPath[]
  indexes?: ValueIndex[]
  toolNames?: Record<string, string>
  groupIds?: Record<string, string>
}

export const VALUE_GROUPS = mapa.groups as Record<string, ValueGroup>

export const fieldValues = (field: string): Record<string, string> => {
  for (const g of Object.values(VALUE_GROUPS)) {
    const found = g.columns[field]?.values ?? g.json?.[field]?.values ?? g.values?.[field]
    if (found) return found
  }
  throw new Error(`no values mapped for ${field}`)
}

export type Direction = 'ida' | 'volta'

const quotes = (s: string) => `'${s.replaceAll("'", "''")}'`

const invert = (values: Record<string, string>) =>
  Object.fromEntries(Object.entries(values).map(([old, fresh]) => [fresh, old]))

export const columnValues = (c: ValueColumn, direction: Direction) =>
  direction === 'ida' ? c.values : invert(c.values)

const columnDefault = (c: ValueColumn, direction: Direction) => {
  if (c.default === undefined) return undefined
  const values = columnValues(c, direction)
  const origin = direction === 'ida' ? c.default : (c.values[c.default] ?? c.default)
  return values[origin] ?? origin
}

const cases = (column: string, values: Record<string, string>) =>
  `CASE ${column} ${Object.entries(values)
    .map(([ofOf, target]) => `WHEN ${quotes(ofOf)} THEN ${quotes(target)}`)
    .join(' ')} ELSE ${column} END`

const DATA_COLUMNS = {
  events: { columns: ['data'], filter: (m: string) => `substr(type, 1, ${m.length}) = ${quotes(m)}` },
  changes: { columns: ['before_data', 'after_data'], filter: (m: string) => `target_type = ${quotes(m)}` },
  watchers: { columns: ['target'], filter: (m: string) => `type = ${quotes(m)}` },
} as const

function pathMigration(p: DataPath, direction: Direction): string[] {
  const { columns, filter } = DATA_COLUMNS[p.table]
  if (p.renameTo) {
    const [from, to] = direction === 'ida' ? [p.key, p.renameTo] : [p.renameTo, p.key]
    return columns.map(
      (
        c,
      ) => `UPDATE ${p.table} SET ${c} = json_remove(json_set(${c}, '$.${to}', json(${c} -> '$.${from}')), '$.${from}')
    WHERE json_valid(${c}) AND ${filter(p.match)} AND json_type(${c}, '$.${from}') IS NOT NULL AND json_type(${c}, '$.${to}') IS NULL;`,
    )
  }
  const values = columnValues({ values: fieldValues(p.field as string) }, direction)
  const ofOf = Object.keys(values).map(quotes).join(', ')
  const path = quotes(`$.${p.key}`)
  return columns.map((c) => {
    const base = `json_valid(${c}) AND ${filter(p.match)}`
    if (!p.object)
      return `UPDATE ${p.table} SET ${c} = json_set(${c}, ${path}, ${cases(`json_extract(${c}, ${path})`, values)})
    WHERE ${base} AND json_extract(${c}, ${path}) IN (${ofOf});`
    const each = `json_each(${p.table}.${c}, ${path}) AS je`
    return `UPDATE ${p.table} SET ${c} = json_set(${c}, ${path}, json((SELECT json_group_object(je.key, ${cases('je.value', values)}) FROM ${each})))
    WHERE ${base} AND json_type(${c}, ${path}) = 'object'
      AND EXISTS (SELECT 1 FROM ${each} WHERE je.value IN (${ofOf}))
      AND NOT EXISTS (SELECT 1 FROM ${each} WHERE je.type != 'text');`
  })
}

const inverted = (values: Record<string, string>, direction: Direction) =>
  direction === 'ida' ? values : invert(values)

const inList = (values: Record<string, string>) => Object.keys(values).map(quotes).join(', ')

const POLICY_COLUMNS = [
  { table: 'agents', column: 'autonomy', path: '$.regras' },
  { table: 'departments', column: 'autonomy', path: '$.regras' },
  { table: 'workspaces', column: 'settings', path: '$.autonomia.regras' },
] as const

function toolSql(toolNames: Record<string, string>, groupIds: Record<string, string>, direction: Direction) {
  const tools = inverted(toolNames, direction)
  const groups = inverted(groupIds, direction)
  const sql: string[] = []
  if (Object.keys(tools).length) {
    for (const table of ['approvals', 'effects'])
      sql.push(`UPDATE ${table} SET tool = ${cases('tool', tools)} WHERE tool IN (${inList(tools)});`)
    sql.push(
      `UPDATE agents SET always_approved = (SELECT json_group_array(${cases('value', tools)}) FROM (SELECT value FROM json_each(agents.always_approved) ORDER BY key))
    WHERE json_valid(always_approved) AND json_type(always_approved) = 'array'
      AND EXISTS (SELECT 1 FROM json_each(agents.always_approved) WHERE value IN (${inList(tools)}))
      AND NOT EXISTS (SELECT 1 FROM json_each(agents.always_approved) WHERE type != 'text');`,
    )
    const targets = Object.fromEntries(
      Object.entries(tools).map(([from, to]) => [`ferramenta:${from}`, `ferramenta:${to}`]),
    )
    for (const { table, column, path } of POLICY_COLUMNS) {
      const rules = `json_each(${table}.${column}, '${path}')`
      const root = path.slice(0, path.lastIndexOf('.'))
      const target = "json_extract(r.value, '$.alvo')"
      sql.push(
        `UPDATE ${table} SET ${column} = json_set(${column}, '${path}', json((SELECT json_group_array(json(CASE WHEN ${target} IN (${inList(targets)}) THEN json_set(r.value, '$.alvo', ${cases(target, targets)}) ELSE r.value END)) FROM (SELECT r.value FROM ${rules} AS r ORDER BY r.key) AS r)))
    WHERE json_valid(${column}) AND json_type(${column}, '${path}') = 'array' AND json_type(${column}, '${root}') = 'object'
      AND EXISTS (SELECT 1 FROM ${rules} AS r WHERE ${target} IN (${inList(targets)}));`,
      )
    }
  }
  if (Object.keys(groups).length) {
    sql.push(
      `UPDATE conversation_scope SET group_name = ${cases('group_name', groups)} WHERE group_name IN (${inList(groups)});`,
      `UPDATE agents SET access = (SELECT json_group_object(${cases('key', groups)}, value) FROM json_each(agents.access))
    WHERE json_valid(access) AND json_type(access) = 'object'
      AND EXISTS (SELECT 1 FROM json_each(agents.access) WHERE key IN (${inList(groups)}))
      AND NOT EXISTS (SELECT 1 FROM json_each(agents.access) WHERE type != 'text');`,
    )
  }
  return sql
}

export function valueMigration(group: string, direction: Direction): string {
  const g = VALUE_GROUPS[group] as ValueGroup
  const sql: string[] = []
  for (const i of g.indexes ?? []) sql.push(`DROP INDEX ${i.name};`)
  for (const [key, column] of Object.entries(g.columns)) {
    const [table, name] = key.split('.') as [string, string]
    const values = columnValues(column, direction)
    const defaultValue = columnDefault(column, direction)
    if (defaultValue === undefined) {
      const ofOf = Object.keys(values).map(quotes).join(', ')
      sql.push(`UPDATE ${table} SET ${name} = ${cases(name, values)} WHERE ${name} IN (${ofOf});`)
      continue
    }
    const tmp = `${name}__v`
    sql.push(
      `ALTER TABLE ${table} ADD COLUMN ${tmp} TEXT NOT NULL DEFAULT ${quotes(defaultValue)};`,
      `UPDATE ${table} SET ${tmp} = ${cases(name, values)};`,
      `ALTER TABLE ${table} DROP COLUMN ${name};`,
      `ALTER TABLE ${table} RENAME COLUMN ${tmp} TO ${name};`,
    )
  }
  for (const [key, column] of Object.entries(g.json ?? {})) {
    const [table, name] = key.split('.') as [string, string]
    const values = columnValues({ values: column.values }, direction)
    const ofOf = Object.keys(values).map(quotes).join(', ')
    sql.push(
      `UPDATE ${table} SET ${name} = (SELECT json_group_object(key, ${cases('value', values)}) FROM json_each(${table}.${name}))
    WHERE json_valid(${name}) AND json_type(${name}) = 'object'
      AND EXISTS (SELECT 1 FROM json_each(${table}.${name}) WHERE value IN (${ofOf}))
      AND NOT EXISTS (SELECT 1 FROM json_each(${table}.${name}) WHERE type != 'text');`,
    )
  }
  for (const p of g.paths ?? []) sql.push(...pathMigration(p, direction))
  sql.push(...toolSql(g.toolNames ?? {}, g.groupIds ?? {}, direction))
  for (const i of g.indexes ?? []) sql.push(`${direction === 'ida' ? i.after : i.before};`)
  return `\n  ${sql.join('\n  ')}\n`
}
