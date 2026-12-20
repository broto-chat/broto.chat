import { existsSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { $ } from 'bun'
import { AJUDANTE_NOTCH } from './assinaturaMac'

export interface AppDoMac {
  arch: string
  app: string
  zip: string
}

export const ARCHS_MAC = ['arm64', 'x64'] as const

export function appsDoMac(build: string, versao: string): AppDoMac[] {
  const apps = ARCHS_MAC.map((arch) => ({
    arch,
    app: join(build, 'pacote', `broto.chat-darwin-${arch}`, 'broto.chat.app'),
    zip: join(build, `broto.chat-${versao}-mac-${arch}.zip`),
  }))
  const faltam = apps.filter((a) => !existsSync(a.app) || !existsSync(a.zip)).map((a) => a.arch)
  if (faltam.length > 0)
    throw new Error(`falta o app ou o zip de Mac ${faltam.join(' e ')}: rode o empacota.ts das duas`)
  const esperados = new Set(apps.map((a) => a.zip))
  const sobrando = (existsSync(build) ? readdirSync(build) : [])
    .filter((nome) => /^broto\.chat-.*-mac-.*\.zip$/.test(nome))
    .map((nome) => join(build, nome))
    .filter((zip) => !esperados.has(zip))
  if (sobrando.length > 0) throw new Error(`zip de Mac sem app para notarizar: ${sobrando.join(', ')}`)
  return apps
}

export function resultadoDaNotarizacao(json: string): { id: string; aceito: boolean; status: string } {
  let r: { id?: unknown; status?: unknown }
  try {
    r = JSON.parse(json)
  } catch {
    throw new Error('o notarytool não respondeu em JSON')
  }
  const id = typeof r.id === 'string' ? r.id : ''
  const status = typeof r.status === 'string' ? r.status : 'desconhecido'
  return { id, aceito: status === 'Accepted', status }
}

async function notariza({ arch, app, zip }: AppDoMac, chave: string[]) {
  console.log(`\n· ${arch}: enviando para a notarização da Apple`)
  if (!existsSync(join(app, 'Contents', 'Resources', AJUDANTE_NOTCH)))
    throw new Error(`o app ${arch} saiu sem o ajudante do notch`)

  const saida = await $`xcrun notarytool submit ${zip} ${chave} --wait --timeout 1h --output-format json`
    .nothrow()
    .quiet()
  const r = resultadoDaNotarizacao(saida.stdout.toString())
  console.log(`  ${arch}: ${r.status}${r.id ? ` (${r.id})` : ''}`)
  if (!r.aceito) {
    if (r.id) await $`xcrun notarytool log ${r.id} ${chave}`.nothrow()
    throw new Error(`a Apple não notarizou o app ${arch} (${r.status})`)
  }

  await $`xcrun stapler staple ${app}`
  await $`xcrun stapler validate ${app}`
  await $`codesign --verify --deep --strict --verbose=2 ${app}`
  await $`spctl --assess --type execute --verbose=2 ${app}`
  rmSync(zip, { force: true })
  await $`ditto -c -k --keepParent ${app} ${zip}`
  console.log(`  ${arch}: notarizado, grampeado e zip refeito`)
}

export function chaveDaNotarizacao(): string[] | null {
  const { ASC_KEY_P8, ASC_KEY_ID, ASC_ISSUER_ID } = process.env
  if (!ASC_KEY_P8 || !ASC_KEY_ID || !ASC_ISSUER_ID || !existsSync(ASC_KEY_P8)) return null
  return ['--key', ASC_KEY_P8, '--key-id', ASC_KEY_ID, '--issuer', ASC_ISSUER_ID]
}

if (import.meta.main) {
  const chave = chaveDaNotarizacao()
  if (!chave) throw new Error('faltam ASC_KEY_P8, ASC_KEY_ID ou ASC_ISSUER_ID para a notarização')
  const raiz = join(import.meta.dir, '..')
  const versao = (await Bun.file(join(raiz, 'package.json')).json()).version as string
  const apps = appsDoMac(join(raiz, 'build'), versao)
  for (const a of apps) await notariza(a, chave)
}
