import { describe, expect, test } from 'bun:test'
import { chmodSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { temporaryFolder } from '../packages/types/src/temporary'

const script = readFileSync(new URL('../instalar.sh', import.meta.url), 'utf8')

function runNotice(secret: string) {
  const fn = script.match(/aviso_segredo\(\) \{[\s\S]*?\n\}/)?.[0] ?? ''
  const r = Bun.spawnSync([
    'sh',
    '-c',
    `AMBIENTE=/etc/broto-chat.env\nBROTO_SECRET='${secret}'\n${fn}\naviso_segredo`,
  ])
  return r.stdout.toString() + r.stderr.toString()
}

test('the notice says where the secret is and why to keep it offsite, without the value', () => {
  const value = 'secret-test-value-123'
  const output = runNotice(value)
  expect(output).toContain('BROTO_SECRET')
  expect(output).toContain('/etc/broto-chat.env')
  expect(output).toContain('outside the server')
  expect(output).toContain('does not restore the vault')
  expect(output).not.toContain(value)
  expect(output).not.toContain('—')
})

test('the installer calls the notice at the end and never prints the secret', () => {
  expect(script).toMatch(/\naviso_segredo\n[^\n]*\nexit 0/)
  expect(script).not.toMatch(/(echo|printf|diz)[^\n]*\$SEGREDO/)
})

// ---- #581: option values, mandatory sum, update that rolls back on its own

// a function from instalar.sh: single-line or with the } alone at the end
function funcao(name: string) {
  const line = script.match(new RegExp(`^${name}\\(\\) \\{.*\\}$`, 'm'))?.[0]
  return line ?? script.match(new RegExp(`^${name}\\(\\) \\{\\n[\\s\\S]*?\\n\\}`, 'm'))?.[0] ?? ''
}
const base = ['diz', 'falha', 'valor', 'porta_valida'].map(funcao).join('\n')

// runs a snippet with fake commands (curl, systemctl, sha256sum) at the start of PATH
// With isolado, PATH only has the basic tools (sed, grep...) and the fakes: apt-get, ufw, sshd,
// ss, docker and sudo of the computer running the test are never called (neither in CI nor as root).
const BASICAS =
  'sed sort tr grep awk cat head tail cut wc mkdir chmod rm touch sleep dirname basename id uname sh'
function execute(body: string, fake: Record<string, string>, extra = '', isolado = false) {
  const dir = temporaryFolder('instalar-')
  const bin = join(dir, 'bin')
  mkdirSync(bin)
  if (isolado) {
    for (const name of BASICAS.split(' ')) {
      const real = Bun.which(name)
      if (real) symlinkSync(real, join(bin, name))
    }
  }
  for (const [name, content] of Object.entries(fake)) {
    writeFileSync(join(bin, name), `#!/bin/sh\n${content}\n`)
    chmodSync(join(bin, name), 0o755)
  }
  const r = Bun.spawnSync(
    ['/bin/sh', '-c', `set -eu\nSUDO=""\nTMP='${dir}'\nPASTA='${dir}/opt'\n${base}\n${extra}\n${body}`],
    {
      env: { PATH: isolado ? bin : `${bin}:/usr/bin:/bin`, D: dir },
    },
  )
  return { codigo: r.exitCode, saida: r.stdout.toString() + r.stderr.toString(), dir }
}

test('an option without a value stops with a clear message, without a shell error', () => {
  for (const args of ['--porta', '--dominio --tailscale', '--versao ""']) {
    const r = execute(`set -- ${args}\nvalor "$@"\necho passou`, {})
    expect(r.codigo).toBe(1)
    expect(r.saida).toContain(`option ${args.split(' ')[0]} needs a value`)
    expect(r.saida).not.toContain('passou')
  }
  expect(execute('set -- --porta 8080\nvalor "$@"\necho passou', {}).saida).toContain('passou')
  expect(script).toMatch(/--porta\) valor "\$@"; porta_valida "\$2"; PORTA=/)
})

const sum = funcao('confere_soma')
const curlSums = (content: string) => `[ "$3" = "-o" ] || exit 1\nprintf '%s' '${content}' > "$4"`
const sha = 'echo "abc123  $1"'

test('SHA-256 sum matches: installs', () => {
  const r = execute(
    'confere_soma "$D/x.tar.gz" https://x/SHA256SUMS broto.tar.gz && echo ok',
    {
      curl: curlSums('abc123  broto.tar.gz\n'),
      sha256sum: sha,
    },
    sum,
  )
  expect(r.saida).toContain('ok')
})

test('without SHA256SUMS, without the file line or with a different sum: does not install', () => {
  const cases: [string, string][] = [
    ['exit 22', 'could not download the SHA-256 sum'],
    [curlSums('abc123  outro.tar.gz\n'), 'is not in SHA256SUMS'],
    [curlSums('fff999  broto.tar.gz\n'), 'does not match (SHA-256)'],
  ]
  for (const [curl, msg] of cases) {
    const r = execute(
      'confere_soma "$D/x.tar.gz" https://x/SHA256SUMS broto.tar.gz && echo instalou',
      { curl, sha256sum: sha },
      sum,
    )
    expect(r.codigo).toBe(1)
    expect(r.saida).toContain(msg)
    expect(r.saida).not.toContain('instalou')
  }
  // the old path, where the sum was optional, is gone
  expect(script).not.toMatch(/\[ -z "\$ESPERADO" \] \|\|/)
})

// DADOS and ANTES come from the installer; in the test they stay inside the temporary folder
const update =
  'DADOS="$TMP/dados"\nANTES="$DADOS/broto.db.antes-da-atualizacao"\nmkdir -p "$DADOS"\n' +
  ['espera_saude', 'volta_anterior', 'copia_antes', 'sem_atualizador'].map(funcao).join('\n')

test('--atualizar: a new version that does not start goes back to the previous one, which stays up', () => {
  // health only answers after the previous one is back (marker created by the fake systemctl)
  const r = execute(
    'mkdir -p "$PASTA" "$PASTA.anterior"\ntouch "$PASTA/nova" "$PASTA.anterior/velha"\nsleep() { :; }\nespera_saude 47821 3 || volta_anterior 47821',
    {
      curl: '[ -f "$D/opt/velha" ]',
      systemctl: 'echo "systemctl $*" >> "$D/log"',
    },
    update,
  )
  expect(r.codigo).toBe(1)
  expect(r.saida).toContain('the previous one is back and running')
  const log = readFileSync(join(r.dir, 'log'), 'utf8')
  expect(log).toContain('systemctl stop broto-chat')
  expect(log).toContain('systemctl restart broto-chat')
  expect(Bun.file(join(r.dir, 'opt', 'velha')).size).toBe(0)
  expect(Bun.file(join(r.dir, 'opt.quebrada', 'nova')).size).toBe(0)
})

test('--atualizar: the rollback also restores the database from before the swap', () => {
  const r = execute(
    'mkdir -p "$PASTA" "$PASTA.anterior"\ntouch "$PASTA.anterior/velha"\nprintf novo >"$DADOS/broto.db"\nprintf wal >"$DADOS/broto.db-wal"\nprintf antigo >"$ANTES"\nsleep() { :; }\nespera_saude 47821 3 || volta_anterior 47821',
    { curl: '[ -f "$D/opt/velha" ]', systemctl: 'true', chown: 'true' },
    update,
  )
  expect(r.saida).toContain('the previous one is back and running')
  expect(readFileSync(join(r.dir, 'dados', 'broto.db'), 'utf8')).toBe('antigo')
  expect(readFileSync(join(r.dir, 'dados', 'broto.db.quebrado'), 'utf8')).toBe('novo')
  expect(Bun.file(join(r.dir, 'dados', 'broto.db-wal')).size).toBe(0)
})

test('--atualizar: without the database copy, nothing is swapped', () => {
  const r = execute(
    'mkdir -p "$PASTA" "$PASTA.anterior"\ntouch "$PASTA/nova" "$PASTA.anterior/velha" "$PASTA.anterior/broto-servidor" "$DADOS/broto.db"\nchmod +x "$PASTA.anterior/broto-servidor"\ncopia_antes',
    { su: 'exit 1' },
    update,
  )
  expect(r.codigo).toBe(1)
  expect(r.saida).toContain('Nothing was changed')
  expect(Bun.file(join(r.dir, 'opt', 'velha')).size).toBe(0)
})

test('--atualizar: with the copy done, the swap goes on', () => {
  const r = execute(
    'mkdir -p "$PASTA.anterior"\ntouch "$PASTA.anterior/broto-servidor" "$DADOS/broto.db"\nchmod +x "$PASTA.anterior/broto-servidor"\ncopia_antes',
    { su: 'touch "$D/dados/broto.db.antes-da-atualizacao.parcial"' },
    update,
  )
  expect(r.codigo).toBe(0)
  expect(r.saida).toContain('database copy kept')
  expect(Bun.file(join(r.dir, 'dados', 'broto.db.antes-da-atualizacao')).size).toBe(0)
})

test('--sem-atualizar turns off the updater and the installer respects the option', () => {
  const r = execute('sem_atualizador', { systemctl: 'echo "systemctl $*" >> "$D/log"' }, update)
  expect(r.codigo).toBe(0)
  expect(readFileSync(join(r.dir, 'log'), 'utf8')).toContain('disable --now broto-chat-atualiza.path')
  expect(script).toMatch(/--sem-atualizar\) SEM_ATUALIZADOR=1/)
  expect(script).toMatch(
    /if \[ "\$SEM_ATUALIZADOR" = 1 \]; then sem_atualizador; else instala_atualizador; fi/,
  )
  expect(script).toMatch(/copia_antes\n[^\n]*SEM_ATUALIZADOR/)
})

test('--atualizar: a new version that starts stays, without rolling back', () => {
  const r = execute(
    'mkdir -p "$PASTA" "$PASTA.anterior"\nespera_saude 47821 3 || volta_anterior 47821\necho stayed',
    { curl: 'exit 0', systemctl: 'echo "systemctl $*" >> "$D/log"' },
    update,
  )
  expect(r.saida).toContain('stayed')
  expect(r.saida).not.toContain('going back')
})

test('--atualizar checks health on the installed service port', () => {
  expect(script).toMatch(/PORTA_SERVICO="\$\(\$SUDO sed -n 's\/\^PORT=\/\/p' "\$AMBIENTE"/)
  expect(script).toMatch(/espera_saude "\$PORTA_SERVICO" 60 \|\| volta_anterior "\$PORTA_SERVICO"/)
})

test('port only accepts a number from 1 to 65535', () => {
  for (const p of ['0', '65536', 'abc', '80;x', '-1', '0000080']) {
    const r = execute(`porta_valida '${p}' && echo passou`, {})
    expect(r.saida).toContain('invalid port')
    expect(r.saida).not.toContain('passou')
  }
  for (const p of ['1', '8080', '65535'])
    expect(execute(`porta_valida ${p} && echo passou`, {}).saida).toContain('passou')
})

test('--atualizar uses only the last PORT= line of the environment', () => {
  expect(script).toMatch(/s\/\^PORT=\/\/p' "\$AMBIENTE" 2>\/dev\/null \| tail -1/)
})

test('the whole script rejects an invalid port or a missing value before anything else', () => {
  const cases: [string[], string][] = [
    [['--porta', 'abc'], 'invalid port'],
    [['--porta', '0'], 'invalid port'],
    [['--porta', '70000'], 'invalid port'],
    [['--porta'], 'needs a value'],
  ]
  for (const [args, msg] of cases) {
    const r = Bun.spawnSync(['sh', join(import.meta.dir, '..', 'instalar.sh'), ...args], {
      stderr: 'pipe',
      stdout: 'pipe',
    })
    expect(r.exitCode).toBe(1)
    const error = r.stderr.toString()
    expect(error).toContain(msg)
    expect(error).not.toContain('not found')
  }
})

test('the instalar.sh syntax is valid', () => {
  const r = Bun.spawnSync(['sh', '-n', fileURLToPath(new URL('../instalar.sh', import.meta.url))])
  expect(r.exitCode).toBe(0)
})

test('the default listens only on 127.0.0.1 and 0.0.0.0 only comes with --inseguro', () => {
  expect(script).toContain('HOST=127.0.0.1')
  const atribuicoes = script.match(/^\s+HOST=0\.0\.0\.0$/gm) ?? []
  expect(atribuicoes.length).toBe(1)
  const i = script.search(/^\s+HOST=0\.0\.0\.0$/m)
  expect(script.lastIndexOf('"$INSEGURO" = 1', i)).toBeGreaterThan(-1)
  expect(script).toContain('--inseguro) INSEGURO=1')
})

test('the end shows the SSH tunnel in local mode', () => {
  expect(script).toContain('ssh -L $PORTA:127.0.0.1:$PORTA')
})

// ---- #458: ports, existing rules, automatic updates, logs and token

const protecao = [
  'portas_ssh',
  'escutas_publicas',
  'confirma',
  'protege_servidor',
  'atualizacoes_automaticas',
]
  .map(funcao)
  .join('\n')

// fake ufw: 'show added' returns the rules already registered; the rest goes to the log
const fakeUfw = (rules: string) =>
  `case "$1" in show) printf '%s\\n' 'Added user rules (see ufw status for running firewall):' '${rules}' ;; status) echo 'Status: inactive' ;; *) echo "ufw $*" >> "$D/log" ;; esac`
const WITHOUT_RULES = '(None)'
const WITH_RULES = 'ufw allow 22/tcp'
// fake ss: what is listening (column 4 = local address)
const fakeSs = (...local: string[]) =>
  `case "$*" in *p*) exit 0 ;; esac\nprintf '%s\\n' ${local.map((l) => `'LISTEN 0 128 ${l} 0.0.0.0:*'`).join(' ')}`
const LOCAL_ONLY = fakeSs('127.0.0.1:47821', '[::1]:631', '127.0.0.53%lo:53')

function logOf(dir: string) {
  try {
    return readFileSync(join(dir, 'log'), 'utf8')
  } catch {
    return ''
  }
}

test('without rules: opens only SSH and the mode ports, denying the rest', () => {
  const r = execute(
    'protege_servidor "80 443"',
    { ufw: fakeUfw(WITHOUT_RULES), ss: LOCAL_ONLY },
    protecao,
    true,
  )
  const log = logOf(r.dir)
  expect(log).toContain('ufw allow 22/tcp')
  expect(log).toContain('ufw allow 80/tcp')
  expect(log).toContain('ufw allow 443/tcp')
  expect(log).toContain('ufw default deny incoming')
  expect(log).toContain('ufw --force enable')
  // SSH is allowed before turning it on
  expect(log.indexOf('allow 22/tcp')).toBeLessThan(log.indexOf('--force enable'))
  expect(log).not.toMatch(/ufw allow (?!(22|80|443)\/tcp)/)
})

test('SSH: adds the sshd port, the one sshd really listens on and the current session one', () => {
  const r = execute(
    'SSH_CONNECTION="1.2.3.4 5555 5.6.7.8 2200"\nportas_ssh',
    {
      sshd: 'printf "port 2222\\nport 22\\n"',
      ss: 'printf "LISTEN 0 128 0.0.0.0:2323 0.0.0.0:* users:((\\"sshd\\",pid=1,fd=3))\\n"',
    },
    protecao,
    true,
  )
  expect(r.saida.trim().split(/\s+/).sort()).toEqual(['22', '2200', '2222', '2323'])
})

test('Tailscale: allows the tailscale0 interface and only it; without Tailscale, none of that', () => {
  const fake = { ufw: fakeUfw(WITHOUT_RULES), ss: LOCAL_ONLY }
  const using = execute('TAILSCALE=1\nprotege_servidor ""', fake, protecao, true)
  const log = logOf(using.dir)
  expect(log).toContain('ufw allow in on tailscale0')
  expect(log).toContain('ufw allow 22/tcp')
  expect(log).not.toContain('80/tcp')
  const without = execute('TAILSCALE=0\nprotege_servidor ""', fake, protecao, true)
  expect(logOf(without.dir)).not.toContain('tailscale0')
})

test('a service already listening on the network: without a terminal it does not turn on ufw and lists the ports', () => {
  const r = execute(
    'protege_servidor "80 443"',
    {
      ufw: fakeUfw(WITHOUT_RULES),
      ss: fakeSs('0.0.0.0:22', '0.0.0.0:5432', '[::]:25', '127.0.0.1:47821'),
    },
    `${protecao}\nconfirma() { return 1; }`,
    true,
  )
  expect(r.codigo).toBe(0)
  expect(r.saida).toContain('I did not turn on ufw')
  expect(r.saida).toContain('5432')
  expect(r.saida).toContain('25')
  expect(logOf(r.dir)).toBe('')
})

test('a service listening and a yes answer: turns it on, with SSH allowed first', () => {
  const r = execute(
    'protege_servidor ""',
    { ufw: fakeUfw(WITHOUT_RULES), ss: fakeSs('0.0.0.0:5432') },
    `${protecao}\nconfirma() { return 0; }`,
    true,
  )
  const log = logOf(r.dir)
  expect(log.indexOf('allow 22/tcp')).toBeLessThan(log.indexOf('--force enable'))
  expect(log).toContain('ufw default deny incoming')
})

test('rules registered with ufw off count as rules: without an answer, it does not touch them', () => {
  const r = execute(
    'protege_servidor "80 443"',
    { ufw: fakeUfw(WITH_RULES), ss: LOCAL_ONLY },
    `${protecao}\nconfirma() { return 1; }`,
    true,
  )
  expect(r.saida).toContain('I did not touch your ufw rules')
  expect(logOf(r.dir)).toBe('')
})

test('with rules and a yes answer: only adds, without changing the default or deleting', () => {
  const r = execute(
    'protege_servidor "80 443"',
    { ufw: fakeUfw(WITH_RULES), ss: LOCAL_ONLY },
    `${protecao}\nconfirma() { return 0; }`,
    true,
  )
  const log = logOf(r.dir)
  expect(log).toContain('ufw allow 443/tcp')
  expect(log).not.toContain('default')
  expect(log).not.toMatch(/delete|reset/)
})

test('without ufw: does not touch anything and warns', () => {
  const r = execute('protege_servidor ""', {}, protecao, true)
  expect(r.codigo).toBe(0)
  expect(r.saida).toContain('does not have ufw')
})

test('Docker present: warns that it publishes ports outside ufw', () => {
  const r = execute(
    'protege_servidor ""',
    { ufw: fakeUfw(WITHOUT_RULES), ss: LOCAL_ONLY, docker: 'exit 0' },
    protecao,
    true,
  )
  expect(r.saida).toContain('Docker publishes ports outside ufw')
})

// the real confirma, in the system sh (dash in CI), without a controlling terminal (ssh without -t, cloud-init)
const hasSetsid = Bun.which('setsid') !== null
test.skipIf(!hasSetsid)(
  'confirma without a terminal: returns 1 and the script goes on (does not die in dash)',
  () => {
    const r = Bun.spawnSync(
      [
        'setsid',
        '/bin/sh',
        '-c',
        `${funcao('confirma')}\nconfirma "question?" </dev/null\necho "codigo=$?"\necho after`,
      ],
      { stdin: 'ignore' },
    )
    const output = r.stdout.toString()
    expect(output).toContain('codigo=1')
    expect(output).toContain('after')
  },
)

test('the terminal guard uses a subshell, with no special builtin with redirection', () => {
  expect(funcao('confirma')).toContain('(exec </dev/tty) 2>/dev/null')
  expect(funcao('confirma')).not.toContain('{ : </dev/tty; }')
})

test('unattended-upgrades is installed and turned on; the computer apt is never called', () => {
  const r = execute(
    'atualizacoes_automaticas',
    { 'apt-get': 'echo "apt-get $*" >> "$D/log"', tee: 'cat > "$D/auto$$"' },
    protecao,
    true,
  )
  expect(logOf(r.dir)).toContain('install -y -qq unattended-upgrades')
  expect(r.saida).not.toContain('could not')
  // without apt-get on PATH: does nothing, not even an error
  const without = execute('atualizacoes_automaticas && echo ok', {}, protecao, true)
  expect(without.saida).toContain('ok')
  expect(logOf(without.dir)).toBe('')
})

test('a busy or failing apt does not bring the installer down: warns and goes on', () => {
  const r = execute(
    'atualizacoes_automaticas\necho carried on',
    { 'apt-get': 'exit 100', tee: 'cat >/dev/null' },
    protecao,
    true,
  )
  expect(r.codigo).toBe(0)
  expect(r.saida).toContain('could not turn on automatic updates')
  expect(r.saida).toContain('carried on')
})

test('the environment file is created with umask 077, with no window readable by others', () => {
  expect(script).toMatch(/umask 077; cat > "\$1"' _ "\$AMBIENTE"/)
})

test('the environment ships with JSON logs and the metrics token, and the end does not print the token', () => {
  expect(script).toContain('LOG_FORMATO=json')
  expect(script).toContain('METRICAS_TOKEN=$METRICAS')
  expect(script).toMatch(/sed -n 's\/\^METRICAS_TOKEN=\/\/p'/)
  expect(script).not.toMatch(/(echo|printf|diz)[^\n]*\$METRICAS/)
})

test('SSH is only recommended: the installer never edits sshd_config', () => {
  expect(script).toContain('recomenda_ssh')
  expect(script).not.toMatch(/(sed -i|tee|>>?)[^\n]*sshd_config/)
  expect(script).not.toMatch(/systemctl (re)?(start|load|restart) (ssh|sshd)/)
})

test('the firewall runs before waiting for the service and only in the full install', () => {
  expect(script.indexOf('protege_servidor "$ABRIR"')).toBeGreaterThan(script.indexOf('exit 0\nfi\n'))
})

// ---- ADR 0058: the updater that the server fires through the trigger

const updater = script.match(/<<'ATUALIZA_SH'\n([\s\S]*?)\nATUALIZA_SH/)?.[1] ?? ''

function runUpdater(installer: string, curlDownload = true) {
  const dir = temporaryFolder('atualiza-')
  const data = join(dir, 'dados')
  const bin = join(dir, 'bin')
  mkdirSync(data)
  mkdirSync(bin)
  writeFileSync(join(dir, 'ambiente'), 'PORT=5555\n')
  // the request carries junk on purpose: none of it may reach the installer
  writeFileSync(join(data, 'atualizar.pedido'), '{"versao":"0.0.1; rm -rf /"}')
  const fake: Record<string, string> = {
    chown: 'exit 0',
    curl: [
      'for a in "$@"; do ultimo="$a"; done',
      'case "$*" in',
      `  *instalar.sh*) ${curlDownload ? `printf '%s' '${installer.replace(/'/g, "'\\''")}' > "$ultimo"` : 'exit 22'} ;;`,
      `  *api/health*) echo '{"ok":true,"versao":"9.9.9"}' ;;`,
      'esac',
    ].join('\n'),
  }
  for (const [name, content] of Object.entries(fake)) {
    writeFileSync(join(bin, name), `#!/bin/sh\n${content}\n`)
    chmodSync(join(bin, name), 0o755)
  }
  const body = updater
    .replace('DADOS=/var/lib/broto-chat', `DADOS='${data}'`)
    .replace('/etc/broto-chat.env', join(dir, 'ambiente'))
    .replace('/run/broto-chat-atualiza.lock', join(dir, 'trava'))
  writeFileSync(join(dir, 'atualiza.sh'), body)
  const r = Bun.spawnSync(['sh', join(dir, 'atualiza.sh')], {
    env: { PATH: `${bin}:${process.env.PATH}`, ARGS_LOG: join(dir, 'args') },
  })
  const read = (n: string) => {
    try {
      return readFileSync(join(data, n), 'utf8')
    } catch {
      return ''
    }
  }
  return {
    status: r.exitCode,
    dados: data,
    resultado: read('atualizar.resultado'),
    log: read('atualizar.log'),
    dir,
    le: read,
  }
}

test('the updater is in the installer, goes up on --atualizar and on the full install', () => {
  expect(updater).toContain('PEDIDO=')
  expect(script).toMatch(
    /PORTA_SERVICO="\$PORTA"\n {2}copia_antes\n {2}if \[ "\$SEM_ATUALIZADOR" = 1 \]; then sem_atualizador; else instala_atualizador; fi/,
  )
  expect(script).toMatch(
    /enable --now broto-chat >\/dev\/null\nif \[ "\$SEM_ATUALIZADOR" = 1 \]; then sem_atualizador; else instala_atualizador; fi/,
  )
  expect(script).toContain('BROTO_INSTALACAO=vps')
  expect(script).toContain('PathExists=$DADOS/atualizar.pedido')
})

test('the updater never reads the request: it only checks that it exists and deletes it', () => {
  const usages = updater.split('\n').filter((l) => l.includes('$PEDIDO'))
  expect(usages).toEqual(['[ -e "$PEDIDO" ] || exit 0', 'rm -f "$PEDIDO"'])
})

test('success: deletes the request, runs --atualizar with no outside argument and writes the version', () => {
  const r = runUpdater('echo "args:$*" > "$ARGS_LOG"; echo "▸ updated"; exit 0')
  expect(r.status).toBe(0)
  expect(r.le('atualizar.pedido')).toBe('')
  expect(readFileSync(join(r.dir, 'args'), 'utf8').trim()).toBe('args:--atualizar')
  const j = JSON.parse(r.resultado)
  expect(j).toMatchObject({ ok: true, versao: '9.9.9', erro: null })
  expect(j.em).toBeNumber()
  expect(r.log).toContain('updated')
})

test('failure: the result carries the installer sentence, with no quotes that break the JSON', () => {
  const r = runUpdater(`printf '\\033[1;31m✗\\033[0m the "new" version did not start\\n' >&2; exit 1`)
  const j = JSON.parse(r.resultado)
  expect(j.ok).toBe(false)
  expect(j.erro).toBe('the new version did not start')
})

test('without downloading the installer: result with an error and nothing runs', () => {
  const r = runUpdater('exit 0', false)
  expect(JSON.parse(r.resultado)).toMatchObject({ ok: false, erro: 'could not download the installer' })
})

test('git goes in on install and on --atualizar, without reinstalling if it exists (ADR 0062)', () => {
  expect(script).toMatch(/instala_atualizador; fi\n {2}garante_git\n {2}\$SUDO systemctl restart broto-chat/)
  expect(script).toMatch(/instala_atualizador; fi\ngarante_git\n\$SUDO systemctl restart broto-chat/)
  expect(script).toContain('command -v git >/dev/null 2>&1 && return 0')
})

test('gh and Node go in along with git, each one without blocking the install (ADR 0135)', () => {
  expect(script).toMatch(/garante_git\(\) \{\n {2}garante_ferramentas\n/)
  expect(script).toContain('for par in gh:gh node:nodejs npm:npm; do')
  expect(script).toContain('command -v "$prog" >/dev/null 2>&1 && continue')
})

describe('instalar.sh --canal', () => {
  test('accepts stable and beta, refuses the rest, and stores it in the environment', () => {
    const fn = funcao('canal_valido')
    const exec = (c: string) =>
      Bun.spawnSync(['sh', '-c', `falha() { echo "$*" >&2; exit 1; }\n${fn}\ncanal_valido '${c}'`])
    expect(exec('beta').exitCode).toBe(0)
    expect(exec('estavel').exitCode).toBe(0)
    const bad = exec('nightly')
    expect(bad.exitCode).toBe(1)
    expect(bad.stderr.toString()).toContain('invalid channel')
    expect(script).toContain('CANAL=$CANAL\nEOF')
    expect(script).toContain('--canal) valor')
  })

  test('on beta it looks for the newest release, prerelease included, and downloads by tag', () => {
    expect(script).toContain('releases?per_page=10')
    expect(script).toContain('releases/download/v$VERSAO/')
    expect(script).toContain('[ "$CANAL" = beta ]')
    expect(script).not.toContain('—')
  })

  // a renamed repository answers the API with a 301: without -L the body has no tag (#973)
  test('beta finds the version even when the API redirects', () => {
    const block = script.match(/^if \[ -z "\$VERSAO" \] && \[ "\$CANAL" = beta \]; then\n[\s\S]*?\nfi$/m)?.[0]
    const curl = `case " $* " in *" -fsSL "*) printf '%s' '[{"tag_name":"v0.3.0-beta.2"}]' ;; *) printf '%s' '{"message":"Moved Permanently"}' ;; esac`
    const r = execute(`${block}\necho "versao=$VERSAO"`, { curl }, 'VERSAO=""\nCANAL=beta\nREPO=a/b')
    expect(r.saida).toContain('versao=0.3.0-beta.2')
  })

  test('a GitHub tag becomes the version', () => {
    const json = '[{"tag_name": "v0.3.0-beta.2"},{"tag_name":"v0.2.9"}]'
    const r = Bun.spawnSync([
      'sh',
      '-c',
      `printf '%s' '${json}' | grep -o '"tag_name": *"v[0-9][0-9.]*\\(-[0-9A-Za-z.]*\\)\\{0,1\\}"' | head -1 | sed 's/.*"v\\([^"]*\\)"$/\\1/'`,
    ])
    expect(r.stdout.toString().trim()).toBe('0.3.0-beta.2')
  })
})

const compareVersion = funcao('versao_menor')

test('versao_menor follows semver, with the pre-release older than the release', () => {
  const cases: [string, string, number][] = [
    ['0.2.6', '0.3.0', 0],
    ['0.3.0', '0.2.6', 1],
    ['0.3.0-beta.1', '0.3.0', 0],
    ['0.3.0', '0.3.0-beta.1', 1],
    ['0.3.0-beta.1', '0.3.0-beta.2', 0],
    ['0.3.0', '0.3.0', 1],
    ['0.10.0', '0.9.0', 1],
  ]
  for (const [a, b, expected] of cases) {
    const r = execute(`versao_menor ${a} ${b}`, {}, compareVersion)
    expect([a, b, r.codigo]).toEqual([a, b, expected])
  }
})

test('--atualizar refuses a version older than the installed one before downloading', () => {
  expect(script).toMatch(/versao_menor "\$VERSAO" "\$INSTALADA"/)
  expect(script.indexOf('versao_menor "$VERSAO"')).toBeLessThan(script.indexOf('diz "downloading broto.chat'))
})

function size(mb: number, screen: 0 | 1, cpus = 2) {
  return execute(
    `echo 'MemTotal: ${mb * 1024} kB' > "$D/meminfo"\nMEMINFO="$D/meminfo"\navisa_tamanho ${screen}\necho seguiu`,
    { nproc: `echo ${cpus}` },
    funcao('avisa_tamanho'),
  )
}

test('a small machine gets a warning and the install goes on', () => {
  const r = size(1000, 1)
  expect(r.codigo).toBe(0)
  expect(r.saida).toContain('this machine is small (1000 MB of memory, 2 vCPU)')
  expect(r.saida).toContain('--sem-tela')
  expect(r.saida).toContain('seguiu')
})

test('a big enough machine gets the recommended size and how many agents fit', () => {
  for (const [mb, cpus, fit] of [
    [1968, 2, 1],
    [3900, 2, 3],
    [7900, 2, 3],
    [7900, 4, 10],
    [3900, 4, 3],
  ] as const) {
    const r = size(mb, 1, cpus)
    expect(r.saida).toContain('recommended size')
    expect(r.saida).toContain(`up to ${fit} agent(s)`)
    expect(r.saida).not.toContain('is small')
  }
})

test('with the screen, one vCPU is never called comfortable', () => {
  for (const mb of [1968, 7900]) {
    const r = size(mb, 1, 1)
    expect(r.codigo).toBe(0)
    expect(r.saida).toContain('this machine has 1 vCPU')
    expect(r.saida).not.toContain('comfortable')
    expect(r.saida).toContain('seguiu')
  }
  expect(size(968, 0, 1).saida).not.toContain('vCPU:')
})

test('without the screen the minimum is smaller', () => {
  const r = size(968, 0)
  expect(r.saida).not.toContain('is small')
  expect(r.saida).not.toContain('agent(s)')
  expect(size(700, 0).saida).toContain('is small')
})

test('the size notice runs before the download and not on --atualizar', () => {
  const notice = script.indexOf('[ "$SO_ATUALIZA" = 1 ] || avisa_tamanho "$TELA"')
  expect(notice).toBeGreaterThan(-1)
  expect(notice).toBeLessThan(script.indexOf('diz "downloading broto.chat'))
})
