import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { packager } from '@electron/packager'
import { $ } from 'bun'
import { AJUDANTE_NOTCH, AJUDANTE_SOM, assinaApp, entitlementsPara } from './assinaturaMac'
import { ENTRADAS_DO_APP } from './entradas'
import { montaNotchWeb, PASTA_NOTCH_WEB } from './notchWeb'

const aqui = resolve(import.meta.dir, '..')
const raiz = resolve(aqui, '..', '..')
const build = join(aqui, 'build')
const pkg = JSON.parse(readFileSync(join(aqui, 'package.json'), 'utf8')) as {
  version: string
  productName: string
  devDependencies: Record<string, string>
}
async function infoDoBuild() {
  const commit =
    process.env.GITHUB_SHA?.slice(0, 7) ||
    (
      await $`git rev-parse --short=7 HEAD`
        .cwd(raiz)
        .text()
        .catch(() => '')
    ).trim()
  return commit ? { commit, data: new Date().toISOString() } : undefined
}
const PERMISSOES_DO_MAC = {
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

function escreveTextosDePermissao(appPath: string) {
  const pasta = join(appPath, 'Contents', 'Resources', 'pt_BR.lproj')
  mkdirSync(pasta, { recursive: true })
  const linhas = Object.entries(PERMISSOES_DO_MAC['pt-BR']).map(
    ([chave, texto]) => `"${chave}" = "${texto}";`,
  )
  writeFileSync(join(pasta, 'InfoPlist.strings'), `${linhas.join('\n')}\n`)
}
const passo = (t: string) => console.log(`\n▸ ${t}`)

type Plataforma = 'mac' | 'windows' | 'linux'
const plataforma = (process.env.PLATAFORMA ?? 'mac') as Plataforma
const arch = (process.env.ARCH ??
  (plataforma === 'mac' && !process.argv.includes('--servidor') ? 'arm64' : 'x64')) as 'arm64' | 'x64'
const SO = { mac: 'darwin', windows: 'win32', linux: 'linux' } as const
const BUN = { mac: 'darwin', windows: 'windows', linux: 'linux' } as const
const alvoBun = `bun-${BUN[plataforma]}-${arch}`
const exe = plataforma === 'windows' ? '.exe' : ''

async function mainPreloadsEBoasVindas(destino: string) {
  mkdirSync(destino, { recursive: true })
  for (const [entrada, saida] of ENTRADAS_DO_APP)
    await $`bun build src/${entrada}.ts --target node --format cjs --external electron --outfile ${join(destino, `${saida}.cjs`)}`.cwd(
      aqui,
    )
  for (const f of ['broto-pet.js', 'chapeu3d.js', 'chapeus'])
    cpSync(join(raiz, 'apps', 'web', 'public', f), join(aqui, 'recursos', 'inicio', f), { recursive: true })
  cpSync(
    join(raiz, 'packages', 'tokens', 'src', 'tokens.css'),
    join(aqui, 'recursos', 'inicio', 'tokens.css'),
  )
}

const buildEmbutido = JSON.stringify((await infoDoBuild()) ?? {})
const compila = (entrada: string, saida: string, alvo = alvoBun) =>
  $`bun build --compile --minify --define __BROTO_BUILD__=${buildEmbutido} --target=${alvo} ${entrada} --outfile ${saida}`

if (process.argv.includes('--so-js')) {
  await mainPreloadsEBoasVindas(join(aqui, 'dist'))
  process.exit(0)
}

if (process.argv.includes('--servidor')) {
  const alvo = `bun-linux-${arch}`
  const pasta = join(build, `servidor-linux-${arch}`)
  rmSync(pasta, { recursive: true, force: true })
  mkdirSync(pasta, { recursive: true })
  passo('web interface')
  await $`bun run --filter @broto/web build`.cwd(raiz)
  cpSync(join(raiz, 'apps', 'web', 'dist'), join(pasta, 'web'), { recursive: true })
  passo(`server (${alvo})`)
  await compila(join(raiz, 'apps', 'server', 'src', 'main.ts'), join(pasta, 'broto-servidor'), alvo)
  await compila(join(raiz, 'apps', 'maquina', 'src', 'main.ts'), join(pasta, 'broto-maquina'), alvo)
  const tar = join(build, `broto-servidor-linux-${arch}.tar.gz`)
  await $`tar -czf ${tar} -C ${pasta} .`
  console.log(`\ndone: ${tar}`)
  process.exit(0)
}

rmSync(join(build, 'app'), { recursive: true, force: true })
rmSync(join(build, 'pacote', `${pkg.productName}-${SO[plataforma]}-${arch}`), {
  recursive: true,
  force: true,
})
mkdirSync(join(build, 'app', 'dist'), { recursive: true })

passo('web interface')
await $`bun run --filter @broto/web build`.cwd(raiz)
rmSync(join(build, 'web'), { recursive: true, force: true })
cpSync(join(raiz, 'apps', 'web', 'dist'), join(build, 'web'), { recursive: true })

passo(`server and machine (${alvoBun})`)
rmSync(join(build, 'servidor'), { recursive: true, force: true })
mkdirSync(join(build, 'servidor'), { recursive: true })
await compila(join(raiz, 'apps', 'server', 'src', 'main.ts'), join(build, 'servidor', `broto-servidor${exe}`))
await compila(join(raiz, 'apps', 'maquina', 'src', 'main.ts'), join(build, 'servidor', `broto-maquina${exe}`))

const binarioRodaAqui = SO[plataforma] === process.platform && arch === process.arch
if (binarioRodaAqui) {
  passo('smoke test of the compiled server')
  await $`bun ${join(raiz, 'scripts', 'smoke-release.ts')} ${join(build, 'servidor', `broto-servidor${exe}`)} ${join(build, 'web')}`
} else {
  console.log(
    `\n(smoke test skipped: the ${plataforma}/${arch} target does not run here; run 'bun run smoke:release' on the right machine)`,
  )
}

passo('app (main, preloads and welcome screen)')
await mainPreloadsEBoasVindas(join(build, 'app', 'dist'))
writeFileSync(
  join(build, 'app', 'package.json'),
  JSON.stringify({
    name: 'broto-chat',
    productName: pkg.productName,
    version: pkg.version,
    main: 'dist/main.cjs',
    build: await infoDoBuild(),
  }),
)

async function ajudanteNotch(): Promise<string | undefined> {
  if (plataforma !== 'mac') return undefined
  if (process.platform !== 'darwin') {
    console.log('\n(notch helper skipped: Swift only compiles on the Mac; the app ships without the notch)')
    return undefined
  }
  passo('notch helper (universal)')
  const pasta = join(aqui, 'notch')
  const arquiteturas = ['--arch', 'arm64', '--arch', 'x86_64']
  await $`swift build -c release ${arquiteturas}`.cwd(pasta)
  const bin = (await $`swift build -c release ${arquiteturas} --show-bin-path`.cwd(pasta).text()).trim()
  const binario = join(bin, AJUDANTE_NOTCH)
  const archs = (await $`lipo -archs ${binario}`.text()).trim().split(/\s+/)
  for (const a of ['arm64', 'x86_64'])
    if (!archs.includes(a)) throw new Error(`notch helper is missing ${a} (lipo -archs: ${archs.join(' ')})`)
  console.log(`  ${binario} (${archs.join(' ')})`)
  const som = join(bin, AJUDANTE_SOM)
  const archsSom = (await $`lipo -archs ${som}`.text()).trim().split(/\s+/)
  for (const a of ['arm64', 'x86_64'])
    if (!archsSom.includes(a))
      throw new Error(`sound helper is missing ${a} (lipo -archs: ${archsSom.join(' ')})`)
  ajudanteSom = som
  return binario
}
let ajudanteSom: string | undefined
const notch = await ajudanteNotch()
const notchWeb =
  notch || plataforma === 'windows' ? montaNotchWeb(raiz, join(build, PASTA_NOTCH_WEB)) : undefined

passo(`packaging for ${plataforma} ${arch}`)
const versaoElectron = pkg.devDependencies.electron as string
const recursos = join(aqui, 'recursos')
const icone =
  plataforma === 'mac'
    ? join(recursos, 'broto.icns')
    : plataforma === 'windows' && process.platform === 'win32' && existsSync(join(recursos, 'broto.ico'))
      ? join(recursos, 'broto.ico')
      : undefined
const [saida] = await packager({
  dir: join(build, 'app'),
  out: join(build, 'pacote'),
  name: pkg.productName,
  platform: SO[plataforma],
  arch,
  electronVersion: versaoElectron,
  ...(process.env.ELECTRON_ZIP_DIR ? { electronZipDir: process.env.ELECTRON_ZIP_DIR } : {}),
  appVersion: pkg.version,
  buildVersion: pkg.version,
  appBundleId: 'chat.broto.app',
  appCategoryType: 'public.app-category.productivity',
  appCopyright: 'broto.chat · AGPL-3.0',
  ...(icone ? { icon: icone } : {}),
  asar: true,
  overwrite: true,
  extraResource: [
    join(build, 'servidor'),
    join(build, 'web'),
    join(recursos, 'inicio'),
    join(recursos, 'icone.png'),
    join(recursos, 'trayTemplate.png'),
    join(recursos, 'trayTemplate@2x.png'),
    ...(notch ? [notch] : []),
    ...(ajudanteSom ? [ajudanteSom] : []),
    ...(notchWeb ? [notchWeb] : []),
  ],
  extendInfo: {
    ...PERMISSOES_DO_MAC.en,
    LSMinimumSystemVersion: '12.0',
    NSHumanReadableCopyright: 'broto.chat · AGPL-3.0',
  },
  win32metadata: { CompanyName: 'broto.chat', ProductName: 'broto.chat', FileDescription: 'broto.chat' },
})
if (!saida) throw new Error('the packager produced nothing')

const zip = join(build, `broto.chat-${pkg.version}-${plataforma}-${arch}.zip`)
rmSync(zip, { force: true })
if (plataforma === 'mac') {
  const appPath = join(saida, `${pkg.productName}.app`)
  escreveTextosDePermissao(appPath)
  const identidade = process.env.MAC_IDENTIDADE || '-'
  passo(identidade === '-' ? 'ad-hoc signing, inside out' : 'signing, inside out')
  const rcodesign = process.env.RCODESIGN
  if (process.platform === 'darwin')
    await assinaApp(appPath, { identidade, entitlements: entitlementsPara(recursos, identidade) })
  else if (rcodesign && existsSync(rcodesign)) await $`${rcodesign} sign ${appPath}`
  else console.log('  no signer: on the Mac, run  codesign --force --deep --sign - "broto.chat.app"')
  passo('zip')
  if (process.platform === 'darwin') await $`ditto -c -k --keepParent ${appPath} ${zip}`
  else await $`zip -qry ${zip} ${pkg.productName}.app`.cwd(saida)
} else {
  passo('zip')
  const pasta = saida.split(/[\\/]/).pop() as string
  await $`zip -qry ${zip} ${pasta}`.cwd(join(saida, '..'))
}
console.log(`\ndone: ${zip}`)
