#!/usr/bin/env bun
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, platform } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { screenLanguage } from '@broto/types'
import { spawn, spawnSync } from 'bun'
import raiz from '../../../package.json'
import { connectMachine } from '../../maquina/src/connect'
import { setLanguage as defineIdiomaMaquina } from '../../maquina/src/i18n'
import { resources, tem } from '../../maquina/src/screen'
import { AREA_PACKAGES, SCREEN_PACKAGES } from '../../maquina/src/workArea'
import { diagnostico } from './doctor'
import { defineIdioma, t } from './i18n'

const RAIZ = resolve(import.meta.dir, '..', '..', '..')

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

const idioma = screenLanguage(o.idioma ?? Intl.DateTimeFormat().resolvedOptions().locale)
defineIdioma(idioma)
defineIdiomaMaquina(idioma)
const [comando = 'ajuda', sub] = positionals
const ok = (s: string) => console.log(`  \x1b[32m✓\x1b[0m ${s}`)
const falta = (s: string) => console.log(`  \x1b[33m✗\x1b[0m ${s}`)
const linux = platform() === 'linux'

function abreNoNavegador(url: string) {
  const prog = platform() === 'darwin' ? 'open' : platform() === 'win32' ? 'explorer' : 'xdg-open'
  if (platform() === 'win32' || tem(prog)) spawn([prog, url], { stdout: 'ignore', stderr: 'ignore' })
}

function segredo() {
  if (sub !== 'trocar') {
    console.error(t('secret.usage'))
    process.exit(2)
  }
  const dados = resolve(o.dados ?? process.env.DATA_DIR ?? join(homedir(), '.broto'))
  const r = spawnSync(
    [
      'bun',
      join(RAIZ, 'apps', 'server', 'src', 'main.ts'),
      'segredo-trocar',
      ...(o.ambiente ? ['--ambiente', o.ambiente] : []),
    ],
    { cwd: RAIZ, env: { ...process.env, DATA_DIR: dados }, stdout: 'inherit', stderr: 'inherit' },
  )
  process.exit(r.exitCode ?? 1)
}

async function iniciar() {
  const porta = Number(o.porta ?? process.env.PORT ?? 3000)
  const dados = resolve(o.dados ?? process.env.DATA_DIR ?? join(homedir(), '.broto'))
  const web = join(RAIZ, 'apps', 'web', 'dist')
  mkdirSync(dados, { recursive: true })
  if (!existsSync(join(web, 'index.html'))) {
    console.log(t('start.building'))
    const b = spawnSync(['bun', 'run', '--filter', '@broto/web', 'build'], {
      cwd: RAIZ,
      stdout: 'inherit',
      stderr: 'inherit',
    })
    if (b.exitCode !== 0) process.exit(b.exitCode ?? 1)
  }
  const local = `http://localhost:${porta}`
  const srv = spawn(['bun', join(RAIZ, 'apps', 'server', 'src', 'main.ts')], {
    cwd: RAIZ,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(porta),
      DATA_DIR: dados,
      WEB_DIR: web,
      PUBLIC_URL: o.publico ?? process.env.PUBLIC_URL ?? local,
    },
    stdout: 'inherit',
    stderr: 'inherit',
  })
  const para = () => srv.kill('SIGTERM')
  process.on('SIGINT', para)
  process.on('SIGTERM', para)
  for (let i = 0; i < 100; i++) {
    if (srv.exitCode !== null) process.exit(srv.exitCode)
    const vivo = await fetch(`${local}/api/health`)
      .then((r) => r.ok)
      .catch(() => false)
    if (vivo) {
      console.log(
        t('start.ready', {
          local,
          publico: o.publico ? t('start.publicSuffix', { publico: o.publico }) : '',
        }),
      )
      if (!o['sem-abrir']) abreNoNavegador(local)
      break
    }
    await Bun.sleep(150)
  }
  process.exit(await srv.exited)
}

function verificar() {
  console.log(t('check.title'))
  const v = Bun.version.split('.').map(Number)
  if ((v[0] ?? 0) > 1 || ((v[0] ?? 0) === 1 && (v[1] ?? 0) >= 2)) ok(`Bun ${Bun.version}`)
  else falta(t('check.bunOld', { versao: Bun.version }))
  const r = resources()
  if (!linux) {
    falta(t('check.noScreenOs'))
  } else {
    if (r.tela) ok(t('check.screenOk'))
    else falta(t('check.screenMissing'))
    if (r.areaCompleta) ok(t('check.desktopOk'))
    else if (r.janelas) falta(t('check.desktopWm', { janelas: r.janelas }))
    else falta(t('check.noWm'))
  }
  if (r.navegador) ok(t('check.browserOk', { navegador: r.navegador }))
  else falta(t('check.browserMissing'))
  if (tem('docker')) ok(t('check.dockerOk'))
  else console.log(t('check.dockerMissing'))
  console.log(t('check.data', { dados: resolve(o.dados ?? join(homedir(), '.broto')) }))
}

async function doctor() {
  const porta = Number(o.porta ?? process.env.PORT ?? 3000)
  const dados = resolve(o.dados ?? process.env.DATA_DIR ?? join(homedir(), '.broto'))
  console.log(t('doctor.title'))
  const r = await diagnostico({ versao: raiz.version, dados, servidor: `http://localhost:${porta}` })
  for (const c of r) (c.ok ? ok : falta)(c.texto)
  const falhas = r.filter((c) => !c.ok).length
  console.log(falhas ? t('doctor.problems', { n: falhas }) : t('doctor.allGood'))
  process.exit(falhas ? 1 : 0)
}

function preparar() {
  if (!linux || !tem('apt-get')) {
    console.log(t('prepare.unsupported'))
    return
  }
  const sudo = process.getuid?.() === 0 ? [] : ['sudo']
  const pacotes = [...SCREEN_PACKAGES, ...AREA_PACKAGES]
  console.log(
    t('prepare.willInstall', {
      pacotes: pacotes.join(' '),
      navegador: resources().navegador ? '' : t('prepare.andBrowser'),
    }),
  )
  const roda = (cmd: string[]) => {
    const p = spawnSync([...sudo, ...cmd], {
      stdout: 'inherit',
      stderr: 'inherit',
      env: { ...process.env, DEBIAN_FRONTEND: 'noninteractive' },
    })
    if (p.exitCode !== 0) process.exit(p.exitCode ?? 1)
  }
  roda(['apt-get', 'update', '-qq'])
  roda(['apt-get', 'install', '-y', '-qq', '--no-install-recommends', ...pacotes])
  if (!resources().navegador) {
    const arq = spawnSync(['dpkg', '--print-architecture']).stdout.toString().trim()
    if (arq === 'amd64') {
      const deb = '/tmp/broto-chrome.deb'
      roda([
        'curl',
        '-fsSL',
        '-o',
        deb,
        'https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb',
      ])
      roda(['apt-get', 'install', '-y', '-qq', deb])
    } else roda(['apt-get', 'install', '-y', '-qq', 'chromium'])
  }
  console.log('')
  verificar()
}

function conectar() {
  const servidor = o.servidor ?? process.env.BROTO_SERVIDOR
  const token = o.token ?? process.env.BROTO_TOKEN
  if (!servidor || !token) {
    console.error(t('connect.usage'))
    process.exit(1)
  }
  const m = connectMachine({
    servidor,
    token,
    raiz: process.env.BROTO_RAIZ ?? join(homedir(), '.broto-maquina'),
    log: (s) => console.log(t('connect.log', { s })),
  })
  const sai = () => {
    m.para()
    process.exit(0)
  }
  process.on('SIGINT', sai)
  process.on('SIGTERM', sai)
}

function servico() {
  if (!linux || !tem('systemctl')) {
    console.log(t('service.unsupported'))
    return
  }
  const pasta = join(homedir(), '.config', 'systemd', 'user')
  const arq = join(pasta, 'broto.service')
  if (sub === 'remover') {
    spawnSync(['systemctl', '--user', 'disable', '--now', 'broto'])
    rmSync(arq, { force: true })
    spawnSync(['systemctl', '--user', 'daemon-reload'])
    console.log(t('service.removed'))
    return
  }
  if (sub !== 'instalar') {
    console.log(t('service.usage'))
    return
  }
  mkdirSync(pasta, { recursive: true })
  const args = ['iniciar', '--sem-abrir']
  if (o.porta) args.push('--porta', o.porta)
  if (o.dados) args.push('--dados', resolve(o.dados))
  if (o.publico) args.push('--publico', o.publico)
  writeFileSync(
    arq,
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
    console.log(t('service.failed', { arq }))
    return
  }
  console.log(t('service.done'))
}

if (o.ajuda || comando === 'ajuda' || comando === 'help') console.log(t('help.text'))
else if (comando === 'iniciar') await iniciar()
else if (comando === 'verificar') verificar()
else if (comando === 'doctor') await doctor()
else if (comando === 'preparar') preparar()
else if (comando === 'conectar') conectar()
else if (comando === 'servico') servico()
else if (comando === 'segredo') segredo()
else {
  console.error(t('unknownCommand', { comando }))
  console.log(t('help.text'))
  process.exit(1)
}
