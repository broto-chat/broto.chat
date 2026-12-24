import { existsSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { $ } from 'bun'
import { NOTCH_HELPER } from './macSignature'

export interface MacApp {
  arch: string
  app: string
  zip: string
}

export const ARCHS_MAC = ['arm64', 'x64'] as const

export function macApps(build: string, version: string): MacApp[] {
  const apps = ARCHS_MAC.map((arch) => ({
    arch,
    app: join(build, 'pacote', `broto.chat-darwin-${arch}`, 'broto.chat.app'),
    zip: join(build, `broto.chat-${version}-mac-${arch}.zip`),
  }))
  const miss = apps.filter((a) => !existsSync(a.app) || !existsSync(a.zip)).map((a) => a.arch)
  if (miss.length > 0)
    throw new Error(`missing the app or zip for Mac ${miss.join(' and ')}: run empacota.ts for both`)
  const expected = new Set(apps.map((a) => a.zip))
  const sobrando = (existsSync(build) ? readdirSync(build) : [])
    .filter((name) => /^broto\.chat-.*-mac-.*\.zip$/.test(name))
    .map((name) => join(build, name))
    .filter((zip) => !expected.has(zip))
  if (sobrando.length > 0) throw new Error(`Mac zip with no app to notarize: ${sobrando.join(', ')}`)
  return apps
}

export function notarizationResult(json: string): { id: string; aceito: boolean; status: string } {
  let r: { id?: unknown; status?: unknown }
  try {
    r = JSON.parse(json)
  } catch {
    throw new Error('notarytool did not respond with JSON')
  }
  const id = typeof r.id === 'string' ? r.id : ''
  const status = typeof r.status === 'string' ? r.status : 'unknown'
  return { id, aceito: status === 'Accepted', status }
}

async function notariza({ arch, app, zip }: MacApp, key: string[]) {
  console.log(`\n· ${arch}: sending to Apple notarization`)
  if (!existsSync(join(app, 'Contents', 'Resources', NOTCH_HELPER)))
    throw new Error(`the ${arch} app shipped without the notch helper`)

  const output = await $`xcrun notarytool submit ${zip} ${key} --wait --timeout 1h --output-format json`
    .nothrow()
    .quiet()
  const r = notarizationResult(output.stdout.toString())
  console.log(`  ${arch}: ${r.status}${r.id ? ` (${r.id})` : ''}`)
  if (!r.aceito) {
    if (r.id) await $`xcrun notarytool log ${r.id} ${key}`.nothrow()
    throw new Error(`Apple did not notarize the ${arch} app (${r.status})`)
  }

  await $`xcrun stapler staple ${app}`
  await $`xcrun stapler validate ${app}`
  await $`codesign --verify --deep --strict --verbose=2 ${app}`
  await $`spctl --assess --type execute --verbose=2 ${app}`
  rmSync(zip, { force: true })
  await $`ditto -c -k --keepParent ${app} ${zip}`
  console.log(`  ${arch}: notarized, stapled and zip rebuilt`)
}

export function notarizationKey(): string[] | null {
  const { ASC_KEY_P8, ASC_KEY_ID, ASC_ISSUER_ID } = process.env
  if (!ASC_KEY_P8 || !ASC_KEY_ID || !ASC_ISSUER_ID || !existsSync(ASC_KEY_P8)) return null
  return ['--key', ASC_KEY_P8, '--key-id', ASC_KEY_ID, '--issuer', ASC_ISSUER_ID]
}

if (import.meta.main) {
  const key = notarizationKey()
  if (!key) throw new Error('ASC_KEY_P8, ASC_KEY_ID or ASC_ISSUER_ID is missing for notarization')
  const root = join(import.meta.dir, '..')
  const version = (await Bun.file(join(root, 'package.json')).json()).version as string
  const apps = macApps(join(root, 'build'), version)
  for (const a of apps) await notariza(a, key)
}
