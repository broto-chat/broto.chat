import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const ROUTE_FOLDER = join(import.meta.dir, '..', 'apps', 'server', 'src', 'routes')
export const ROUTE_INDEX = join(ROUTE_FOLDER, 'index.ts')
export const DEMO_FOLDER = join(import.meta.dir, '..', 'apps', 'web', 'src', 'demo', 'routes')
export const DEMO_INDEX = join(DEMO_FOLDER, 'index.ts')

export function folderAreas(files: string[]) {
  return files
    .filter((a) => /^[a-z][A-Za-z0-9]*\.ts$/.test(a) && a !== 'indice.ts' && a !== 'index.ts')
    .map((a) => a.slice(0, -'.ts'.length))
    .sort()
}

const BIOME_WIDTH = 110

function listAreas(areas: string[]) {
  const singleLine = `export const AREAS = [${areas.join(', ')}] as const satisfies readonly Area[]`
  if (singleLine.length <= BIOME_WIDTH) return singleLine
  return [
    'export const AREAS = [',
    ...areas.map((a) => `  ${a},`),
    '] as const satisfies readonly Area[]',
  ].join('\n')
}

export function routeIndex(
  areas: string[],
  areaType = '../http/context',
  exportada: (area: string) => string = () => 'rotas',
) {
  return [
    `import type { Area } from '${areaType}'`,
    ...areas.map((a) => `import { ${exportada(a)} as ${a} } from './${a}'`),
    '',
    listAreas(areas),
    '',
  ].join('\n')
}

export const generateRoutesExpectedIndex = () =>
  routeIndex(folderAreas(readdirSync(ROUTE_FOLDER)), '../http/context', (a) => `${a}Routes`)

export const generateRoutesRecordedIndex = () => readFileSync(ROUTE_INDEX, 'utf8')

export const demoExpectedIndex = () =>
  routeIndex(folderAreas(readdirSync(DEMO_FOLDER)), '../server', (a) => `${a}Routes`)

export const demoRecordedIndex = () => readFileSync(DEMO_INDEX, 'utf8')

if (import.meta.main) {
  writeFileSync(ROUTE_INDEX, generateRoutesExpectedIndex())
  writeFileSync(DEMO_INDEX, demoExpectedIndex())
  console.log(`routes/index.ts: ${folderAreas(readdirSync(ROUTE_FOLDER)).length} area(s)`)
  console.log(`demo/routes/index.ts: ${folderAreas(readdirSync(DEMO_FOLDER)).length} area(s)`)
}
