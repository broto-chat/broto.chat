#!/usr/bin/env bun
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, platform } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { screenLanguage } from '@broto/types'
import { spawn, spawnSync } from 'bun'
import raiz from '../../../package.json'
import { connectMachine } from '../../machine/src/connect'
import { setLanguage as defineIdiomaMaquina } from '../../machine/src/i18n'
import { resources, tem } from '../../machine/src/screen'
import { AREA_PACKAGES, SCREEN_PACKAGES } from '../../machine/src/workArea'
import { diagnostico } from './doctor'
import { setLanguage, t } from './i18n'

const ROOT = resolve(import.meta.dir, '..', '..', '..')

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    idioma: { type: 'string' },
    porta: { type: 'string' },
    dados: { type: 'string' },
    publico: { type: 'string' },
    'sem-abrir': { type: 'boolean' },
    servidor: { type: 'string' },
    token: { type: 'string' },
    ambiente: { type: 'string' },
    ajuda: { type: 'boolean', short: 'h' },
  },
})

const language = screenLanguage(o.idioma ?? Intl.DateTimeFormat().resolvedOptions().locale)
setLanguage(language)
defineIdiomaMaquina(language)
const [command = 'ajuda', sub] = positionals
const ok = (s: string) => console.log(`  \x1b[32m✓\x1b[0m ${s}`)
const miss = (s: string) => console.log(`  \x1b[33m✗\x1b[0m ${s}`)
const linux = platform() === 'linux'

function openInBrowser(url: string) {
  const prog = platform() === 'darwin' ? 'open' : platform() === 'win32' ? 'explorer' : 'xdg-open'
  if (platform() === 'win32' || tem(prog)) spawn([prog, url], { stdout: 'ignore', stderr: 'ignore' })
}

function secret() {
  if (sub !== 'trocar') {
    console.error(t('secret.usage'))
    process.exit(2)
  }
  const data = resolve(o.dados ?? process.env.DATA_DIR ?? join(homedir(), '.broto'))
  const r = spawnSync(
    [
      'bun',
      join(ROOT, 'apps', 'server', 'src', 'main.ts'),
      'segredo-trocar',
      ...(o.ambiente ? ['--ambiente', o.ambiente] : []),
    ],
    { cwd: ROOT, env: { ...process.env, DATA_DIR: data }, stdout: 'inherit', stderr: 'inherit' },
  )
  process.exit(r.exitCode ?? 1)
}

async function start() {
  const port = Number(o.porta ?? process.env.PORT ?? 3000)
  const data = resolve(o.dados ?? process.env.DATA_DIR ?? join(homedir(), '.broto'))
  const web = join(ROOT, 'apps', 'web', 'dist')
  mkdirSync(data, { recursive: true })
  if (!existsSync(join(web, 'index.html'))) {
    console.log(t('start.building'))
    const b = spawnSync(['bun', 'run', '--filter', '@broto/web', 'build'], {
      cwd: ROOT,
      stdout: 'inherit',
      stderr: 'inherit',
    })
    if (b.exitCode !== 0) process.exit(b.exitCode ?? 1)
  }
  const local = `http://localhost:${port}`
  const srv = spawn(['bun', join(ROOT, 'apps', 'server', 'src', 'main.ts')], {
    cwd: ROOT,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      DATA_DIR: data,
      WEB_DIR: web,
      PUBLIC_URL: o.publico ?? process.env.PUBLIC_URL ?? local,
    },
    stdout: 'inherit',
    stderr: 'inherit',
  })
  const target = () => srv.kill('SIGTERM')
  process.on('SIGINT', target)
  process.on('SIGTERM', target)
  for (let i = 0; i < 100; i++) {
    if (srv.exitCode !== null) process.exit(srv.exitCode)
    const alive = await fetch(`${local}/api/health`)
      .then((r) => r.ok)
      .catch(() => false)
    if (alive) {
      console.log(
        t('start.ready', {
          local,
          publico: o.publico ? t('start.publicSuffix', { publico: o.publico }) : '',
        }),
      )
      if (!o['sem-abrir']) openInBrowser(local)
      break
    }
    await Bun.sleep(150)
  }
  process.exit(await srv.exited)
}

function verify() {
  console.log(t('check.title'))
  const v = Bun.version.split('.').map(Number)
  if ((v[0] ?? 0) > 1 || ((v[0] ?? 0) === 1 && (v[1] ?? 0) >= 2)) ok(`Bun ${Bun.version}`)
  else miss(t('check.bunOld', { versao: Bun.version }))
  const r = resources()
  if (!linux) {
    miss(t('check.noScreenOs'))
  } else {
    if (r.tela) ok(t('check.screenOk'))
    else miss(t('check.screenMissing'))
    if (r.areaCompleta) ok(t('check.desktopOk'))
    else if (r.janelas) miss(t('check.desktopWm', { janelas: r.janelas }))
    else miss(t('check.noWm'))
  }
  if (r.navegador) ok(t('check.browserOk', { navegador: r.navegador }))
  else miss(t('check.browserMissing'))
  if (tem('docker')) ok(t('check.dockerOk'))
  else console.log(t('check.dockerMissing'))
  console.log(t('check.data', { dados: resolve(o.dados ?? join(homedir(), '.broto')) }))
}

async function doctor() {
  const port = Number(o.porta ?? process.env.PORT ?? 3000)
  const data = resolve(o.dados ?? process.env.DATA_DIR ?? join(homedir(), '.broto'))
  console.log(t('doctor.title'))
  const r = await diagnostico({ versao: raiz.version, dados: data, servidor: `http://localhost:${port}` })
  for (const c of r) (c.ok ? ok : miss)(c.texto)
  const failures = r.filter((c) => !c.ok).length
  console.log(failures ? t('doctor.problems', { n: failures }) : t('doctor.allGood'))
  process.exit(failures ? 1 : 0)
}

function preparar() {
  if (!linux || !tem('apt-get')) {
    console.log(t('prepare.unsupported'))
    return
  }
  const sudo = process.getuid?.() === 0 ? [] : ['sudo']
  const packages = [...SCREEN_PACKAGES, ...AREA_PACKAGES]
  console.log(
    t('prepare.willInstall', {
      pacotes: packages.join(' '),
      navegador: resources().navegador ? '' : t('prepare.andBrowser'),
    }),
  )
  const exec = (cmd: string[]) => {
    const p = spawnSync([...sudo, ...cmd], {
      stdout: 'inherit',
      stderr: 'inherit',
      env: { ...process.env, DEBIAN_FRONTEND: 'noninteractive' },
    })
    if (p.exitCode !== 0) process.exit(p.exitCode ?? 1)
  }
  exec(['apt-get', 'update', '-qq'])
  exec(['apt-get', 'install', '-y', '-qq', '--no-install-recommends', ...packages])
  if (!resources().navegador) {
    const file = spawnSync(['dpkg', '--print-architecture']).stdout.toString().trim()
    if (file === 'amd64') {
      const deb = '/tmp/broto-chrome.deb'
      exec([
        'curl',
        '-fsSL',
        '-o',
        deb,
        'https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb',
      ])
      exec(['apt-get', 'install', '-y', '-qq', deb])
    } else exec(['apt-get', 'install', '-y', '-qq', 'chromium'])
  }
  console.log('')
  verify()
}

function connect() {
  const server = o.servidor ?? process.env.BROTO_SERVIDOR
  const token = o.token ?? process.env.BROTO_TOKEN
  if (!server || !token) {
    console.error(t('connect.usage'))
    process.exit(1)
  }
  const m = connectMachine({
    servidor: server,
    token,
    raiz: process.env.BROTO_RAIZ ?? join(homedir(), '.broto-maquina'),
    log: (s) => console.log(t('connect.log', { s })),
  })
  const exit = () => {
    m.para()
    process.exit(0)
  }
  process.on('SIGINT', exit)
  process.on('SIGTERM', exit)
}

function service() {
  if (!linux || !tem('systemctl')) {
    console.log(t('service.unsupported'))
    return
  }
  const folder = join(homedir(), '.config', 'systemd', 'user')
  const file = join(folder, 'broto.service')
  if (sub === 'remover') {
    spawnSync(['systemctl', '--user', 'disable', '--now', 'broto'])
    rmSync(file, { force: true })
    spawnSync(['systemctl', '--user', 'daemon-reload'])
    console.log(t('service.removed'))
    return
  }
  if (sub !== 'instalar') {
    console.log(t('service.usage'))
    return
  }
  mkdirSync(folder, { recursive: true })
  const args = ['iniciar', '--sem-abrir']
  if (o.porta) args.push('--porta', o.porta)
  if (o.dados) args.push('--dados', resolve(o.dados))
  if (o.publico) args.push('--publico', o.publico)
  writeFileSync(
    file,
    `[Unit]
Description=broto.chat
After=network-online.target

[Service]
ExecStart=${process.execPath} ${join(import.meta.dir, 'main.ts')} ${args.join(' ')}
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
`,
  )
  spawnSync(['systemctl', '--user', 'daemon-reload'])
  const r = spawnSync(['systemctl', '--user', 'enable', '--now', 'broto'], {
    stdout: 'inherit',
    stderr: 'inherit',
  })
  if (r.exitCode !== 0) {
    console.log(t('service.failed', { arq: file }))
    return
  }
  console.log(t('service.done'))
}

if (o.ajuda || command === 'ajuda' || command === 'help') console.log(t('help.text'))
else if (command === 'iniciar') await start()
else if (command === 'verificar') verify()
else if (command === 'doctor') await doctor()
else if (command === 'preparar') preparar()
else if (command === 'conectar') connect()
else if (command === 'servico') service()
else if (command === 'segredo') secret()
else {
  console.error(t('unknownCommand', { comando: command }))
  console.log(t('help.text'))
  process.exit(1)
}
