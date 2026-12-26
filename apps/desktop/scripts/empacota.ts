import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { packager } from '@electron/packager'
import { $ } from 'bun'
import { APP_INPUTS } from './inputs'
import { entitlementsFor, NOTCH_HELPER, SOUND_HELPER, signApp } from './macSignature'
import { buildNotchWeb, WEB_NOTCH_FOLDER } from './notchWeb'

const here = resolve(import.meta.dir, '..')
const root = resolve(here, '..', '..')
const build = join(here, 'build')
const pkg = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8')) as {
  version: string
  productName: string
  devDependencies: Record<string, string>
}
async function buildInfo() {
  const commit =
    process.env.GITHUB_SHA?.slice(0, 7) ||
    (
      await $`git rev-parse --short=7 HEAD`
        .cwd(root)
        .text()
        .catch(() => '')
    ).trim()
  return commit ? { commit, data: new Date().toISOString() } : undefined
}
const MAC_PERMISSIONS = {
  en: {
    NSMicrophoneUsageDescription: 'To dictate messages to the agents and transcribe your meetings.',
    NSAudioCaptureUsageDescription: 'To transcribe what the others say in your meetings.',
    NSAppleEventsUsageDescription: 'So the agents can use the apps on this Mac when you allow it.',
  },
  'pt-BR': {
    NSMicrophoneUsageDescription: 'Para ditar mensagens aos agentes e transcrever as suas reuniões.',
    NSAudioCaptureUsageDescription: 'Para transcrever o que os outros dizem nas suas reuniões.',
    NSAppleEventsUsageDescription: 'Para os agentes usarem os apps deste Mac quando você deixar.',
  },
} as const

function writePermissionTexts(appPath: string) {
  const folder = join(appPath, 'Contents', 'Resources', 'pt_BR.lproj')
  mkdirSync(folder, { recursive: true })
  const lines = Object.entries(MAC_PERMISSIONS['pt-BR']).map(([key, text]) => `"${key}" = "${text}";`)
  writeFileSync(join(folder, 'InfoPlist.strings'), `${lines.join('\n')}\n`)
}
const step = (t: string) => console.log(`\n▸ ${t}`)

type Platform = 'mac' | 'windows' | 'linux'
const platform = (process.env.PLATAFORMA ?? 'mac') as Platform
const arch = (process.env.ARCH ??
  (platform === 'mac' && !process.argv.includes('--servidor') ? 'arm64' : 'x64')) as 'arm64' | 'x64'
const OS = { mac: 'darwin', windows: 'win32', linux: 'linux' } as const
const BUN = { mac: 'darwin', windows: 'windows', linux: 'linux' } as const
const bunTarget = `bun-${BUN[platform]}-${arch}`
const exe = platform === 'windows' ? '.exe' : ''

async function mainPreloadsAndWelcome(destination: string) {
  mkdirSync(destination, { recursive: true })
  for (const [input, output] of APP_INPUTS)
    await $`bun build src/${input}.ts --target node --format cjs --external electron --outfile ${join(destination, `${output}.cjs`)}`.cwd(
      here,
    )
  for (const f of ['broto-pet.js', 'chapeu3d.js', 'chapeus'])
    cpSync(join(root, 'apps', 'web', 'public', f), join(here, 'resources', 'start', f), { recursive: true })
  cpSync(
    join(root, 'packages', 'tokens', 'src', 'tokens.css'),
    join(here, 'resources', 'start', 'tokens.css'),
  )
}

const embeddedBuild = JSON.stringify((await buildInfo()) ?? {})
const compila = (input: string, output: string, target = bunTarget) =>
  $`bun build --compile --minify --define __BROTO_BUILD__=${embeddedBuild} --target=${target} ${input} --outfile ${output}`

if (process.argv.includes('--so-js')) {
  await mainPreloadsAndWelcome(join(here, 'dist'))
  process.exit(0)
}

if (process.argv.includes('--servidor')) {
  const target = `bun-linux-${arch}`
  const folder = join(build, `servidor-linux-${arch}`)
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  step('web interface')
  await $`bun run --filter @broto/web build`.cwd(root)
  cpSync(join(root, 'apps', 'web', 'dist'), join(folder, 'web'), { recursive: true })
  step(`server (${target})`)
  await compila(join(root, 'apps', 'server', 'src', 'main.ts'), join(folder, 'broto-servidor'), target)
  await compila(join(root, 'apps', 'machine', 'src', 'main.ts'), join(folder, 'broto-maquina'), target)
  const tar = join(build, `broto-servidor-linux-${arch}.tar.gz`)
  await $`tar -czf ${tar} -C ${folder} .`
  console.log(`\ndone: ${tar}`)
  process.exit(0)
}

rmSync(join(build, 'app'), { recursive: true, force: true })
rmSync(join(build, 'pacote', `${pkg.productName}-${OS[platform]}-${arch}`), {
  recursive: true,
  force: true,
})
mkdirSync(join(build, 'app', 'dist'), { recursive: true })

step('web interface')
await $`bun run --filter @broto/web build`.cwd(root)
rmSync(join(build, 'web'), { recursive: true, force: true })
cpSync(join(root, 'apps', 'web', 'dist'), join(build, 'web'), { recursive: true })

step(`server and machine (${bunTarget})`)
rmSync(join(build, 'servidor'), { recursive: true, force: true })
mkdirSync(join(build, 'servidor'), { recursive: true })
await compila(join(root, 'apps', 'server', 'src', 'main.ts'), join(build, 'servidor', `broto-servidor${exe}`))
await compila(join(root, 'apps', 'machine', 'src', 'main.ts'), join(build, 'servidor', `broto-maquina${exe}`))

const binaryRunHere = OS[platform] === process.platform && arch === process.arch
if (binaryRunHere) {
  step('smoke test of the compiled server')
  await $`bun ${join(root, 'scripts', 'smoke-release.ts')} ${join(build, 'servidor', `broto-servidor${exe}`)} ${join(build, 'web')}`
} else {
  console.log(
    `\n(smoke test skipped: the ${platform}/${arch} target does not run here; run 'bun run smoke:release' on the right machine)`,
  )
}

step('app (main, preloads and welcome screen)')
await mainPreloadsAndWelcome(join(build, 'app', 'dist'))
writeFileSync(
  join(build, 'app', 'package.json'),
  JSON.stringify({
    name: 'broto-chat',
    productName: pkg.productName,
    version: pkg.version,
    main: 'dist/main.cjs',
    build: await buildInfo(),
  }),
)

async function notchHelper(): Promise<string | undefined> {
  if (platform !== 'mac') return undefined
  if (process.platform !== 'darwin') {
    console.log('\n(notch helper skipped: Swift only compiles on the Mac; the app ships without the notch)')
    return undefined
  }
  step('notch helper (universal)')
  const folder = join(here, 'notch')
  const arquiteturas = ['--arch', 'arm64', '--arch', 'x86_64']
  await $`swift build -c release ${arquiteturas}`.cwd(folder)
  const bin = (await $`swift build -c release ${arquiteturas} --show-bin-path`.cwd(folder).text()).trim()
  const binary = join(bin, NOTCH_HELPER)
  const archs = (await $`lipo -archs ${binary}`.text()).trim().split(/\s+/)
  for (const a of ['arm64', 'x86_64'])
    if (!archs.includes(a)) throw new Error(`notch helper is missing ${a} (lipo -archs: ${archs.join(' ')})`)
  console.log(`  ${binary} (${archs.join(' ')})`)
  const sound = join(bin, SOUND_HELPER)
  const archsSound = (await $`lipo -archs ${sound}`.text()).trim().split(/\s+/)
  for (const a of ['arm64', 'x86_64'])
    if (!archsSound.includes(a))
      throw new Error(`sound helper is missing ${a} (lipo -archs: ${archsSound.join(' ')})`)
  soundHelper = sound
  return binary
}
let soundHelper: string | undefined
const notch = await notchHelper()
const notchWeb =
  notch || platform === 'windows' ? buildNotchWeb(root, join(build, WEB_NOTCH_FOLDER)) : undefined

step(`packaging for ${platform} ${arch}`)
const electronVersion = pkg.devDependencies.electron as string
const resources = join(here, 'resources')
const icon =
  platform === 'mac'
    ? join(resources, 'broto.icns')
    : platform === 'windows' && process.platform === 'win32' && existsSync(join(resources, 'broto.ico'))
      ? join(resources, 'broto.ico')
      : undefined
const [output] = await packager({
  dir: join(build, 'app'),
  out: join(build, 'pacote'),
  name: pkg.productName,
  platform: OS[platform],
  arch,
  electronVersion: electronVersion,
  ...(process.env.ELECTRON_ZIP_DIR ? { electronZipDir: process.env.ELECTRON_ZIP_DIR } : {}),
  appVersion: pkg.version,
  buildVersion: pkg.version,
  appBundleId: 'chat.broto.app',
  appCategoryType: 'public.app-category.productivity',
  appCopyright: 'broto.chat · AGPL-3.0',
  ...(icon ? { icon: icon } : {}),
  asar: true,
  overwrite: true,
  extraResource: [
    join(build, 'servidor'),
    join(build, 'web'),
    join(resources, 'start'),
    join(resources, 'icon.png'),
    join(resources, 'trayTemplate.png'),
    join(resources, 'trayTemplate@2x.png'),
    ...(notch ? [notch] : []),
    ...(soundHelper ? [soundHelper] : []),
    ...(notchWeb ? [notchWeb] : []),
  ],
  extendInfo: {
    ...MAC_PERMISSIONS.en,
    LSMinimumSystemVersion: '12.0',
    NSHumanReadableCopyright: 'broto.chat · AGPL-3.0',
  },
  win32metadata: { CompanyName: 'broto.chat', ProductName: 'broto.chat', FileDescription: 'broto.chat' },
})
if (!output) throw new Error('the packager produced nothing')

const zip = join(build, `broto.chat-${pkg.version}-${platform}-${arch}.zip`)
rmSync(zip, { force: true })
if (platform === 'mac') {
  const appPath = join(output, `${pkg.productName}.app`)
  writePermissionTexts(appPath)
  const identity = process.env.MAC_IDENTIDADE || '-'
  step(identity === '-' ? 'ad-hoc signing, inside out' : 'signing, inside out')
  const rcodesign = process.env.RCODESIGN
  if (process.platform === 'darwin')
    await signApp(appPath, { identidade: identity, entitlements: entitlementsFor(resources, identity) })
  else if (rcodesign && existsSync(rcodesign)) await $`${rcodesign} sign ${appPath}`
  else console.log('  no signer: on the Mac, run  codesign --force --deep --sign - "broto.chat.app"')
  step('zip')
  if (process.platform === 'darwin') await $`ditto -c -k --keepParent ${appPath} ${zip}`
  else await $`zip -qry ${zip} ${pkg.productName}.app`.cwd(output)
} else {
  step('zip')
  const folder = output.split(/[\\/]/).pop() as string
  await $`zip -qry ${zip} ${folder}`.cwd(join(output, '..'))
}
console.log(`\ndone: ${zip}`)
