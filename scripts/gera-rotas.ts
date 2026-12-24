import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const PASTA_DAS_ROTAS = join(import.meta.dir, '..', 'apps', 'server', 'src', 'routes')
export const INDICE_DAS_ROTAS = join(PASTA_DAS_ROTAS, 'index.ts')
export const PASTA_DA_DEMO = join(import.meta.dir, '..', 'apps', 'web', 'src', 'demo', 'routes')
export const INDICE_DA_DEMO = join(PASTA_DA_DEMO, 'index.ts')

export function areasDaPasta(arquivos: string[]) {
  return arquivos
    .filter((a) => /^[a-z][A-Za-z0-9]*\.ts$/.test(a) && a !== 'indice.ts' && a !== 'index.ts')
    .map((a) => a.slice(0, -'.ts'.length))
    .sort()
}

const LARGURA_DO_BIOME = 110

function listaDasAreas(areas: string[]) {
  const umaLinha = `export const AREAS = [${areas.join(', ')}] as const satisfies readonly Area[]`
  if (umaLinha.length <= LARGURA_DO_BIOME) return umaLinha
  return [
    'export const AREAS = [',
    ...areas.map((a) => `  ${a},`),
    '] as const satisfies readonly Area[]',
  ].join('\n')
}

export function indiceDasRotas(
  areas: string[],
  tipoDaArea = '../http/context',
  exportada: (area: string) => string = () => 'rotas',
) {
  return [
    `import type { Area } from '${tipoDaArea}'`,
    ...areas.map((a) => `import { ${exportada(a)} as ${a} } from './${a}'`),
    '',
    listaDasAreas(areas),
    '',
  ].join('\n')
}

export const indiceEsperado = () =>
  indiceDasRotas(areasDaPasta(readdirSync(PASTA_DAS_ROTAS)), '../http/context', (a) => `${a}Routes`)

export const indiceGravado = () => readFileSync(INDICE_DAS_ROTAS, 'utf8')

export const indiceEsperadoDaDemo = () =>
  indiceDasRotas(areasDaPasta(readdirSync(PASTA_DA_DEMO)), '../server', (a) => `${a}Routes`)

export const indiceGravadoDaDemo = () => readFileSync(INDICE_DA_DEMO, 'utf8')

if (import.meta.main) {
  writeFileSync(INDICE_DAS_ROTAS, indiceEsperado())
  writeFileSync(INDICE_DA_DEMO, indiceEsperadoDaDemo())
  console.log(`routes/index.ts: ${areasDaPasta(readdirSync(PASTA_DAS_ROTAS)).length} area(s)`)
  console.log(`demo/routes/index.ts: ${areasDaPasta(readdirSync(PASTA_DA_DEMO)).length} area(s)`)
}
