import mapa from '../valores-em-ingles.json'

export type ColunaDeValores = { default?: string; values: Record<string, string> }
export type IndiceDeValores = { name: string; before: string; after: string }
export type GrupoDeValores = {
  status: 'migrated' | 'planned'
  columns: Record<string, ColunaDeValores>
  indexes?: IndiceDeValores[]
}

export const GRUPOS_DE_VALORES = mapa.groups as Record<string, GrupoDeValores>

export type Direcao = 'ida' | 'volta'

const aspas = (s: string) => `'${s.replaceAll("'", "''")}'`

const inverte = (valores: Record<string, string>) =>
  Object.fromEntries(Object.entries(valores).map(([antigo, novo]) => [novo, antigo]))

export const valoresDaColuna = (c: ColunaDeValores, direcao: Direcao) =>
  direcao === 'ida' ? c.values : inverte(c.values)

const padraoDaColuna = (c: ColunaDeValores, direcao: Direcao) => {
  if (c.default === undefined) return undefined
  const valores = valoresDaColuna(c, direcao)
  const origem = direcao === 'ida' ? c.default : (c.values[c.default] ?? c.default)
  return valores[origem] ?? origem
}

const casos = (coluna: string, valores: Record<string, string>) =>
  `CASE ${coluna} ${Object.entries(valores)
    .map(([de, para]) => `WHEN ${aspas(de)} THEN ${aspas(para)}`)
    .join(' ')} ELSE ${coluna} END`

export function migracaoDeValores(grupo: string, direcao: Direcao): string {
  const g = GRUPOS_DE_VALORES[grupo] as GrupoDeValores
  const sql: string[] = []
  for (const i of g.indexes ?? []) sql.push(`DROP INDEX ${i.name};`)
  for (const [chave, coluna] of Object.entries(g.columns)) {
    const [tabela, nome] = chave.split('.') as [string, string]
    const valores = valoresDaColuna(coluna, direcao)
    const padrao = padraoDaColuna(coluna, direcao)
    if (padrao === undefined) {
      const de = Object.keys(valores).map(aspas).join(', ')
      sql.push(`UPDATE ${tabela} SET ${nome} = ${casos(nome, valores)} WHERE ${nome} IN (${de});`)
      continue
    }
    const tmp = `${nome}__v`
    sql.push(
      `ALTER TABLE ${tabela} ADD COLUMN ${tmp} TEXT NOT NULL DEFAULT ${aspas(padrao)};`,
      `UPDATE ${tabela} SET ${tmp} = ${casos(nome, valores)};`,
      `ALTER TABLE ${tabela} DROP COLUMN ${nome};`,
      `ALTER TABLE ${tabela} RENAME COLUMN ${tmp} TO ${nome};`,
    )
  }
  for (const i of g.indexes ?? []) sql.push(`${direcao === 'ida' ? i.after : i.before};`)
  return `\n  ${sql.join('\n  ')}\n`
}
