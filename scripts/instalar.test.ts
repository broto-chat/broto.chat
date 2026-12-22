import { describe, expect, test } from 'bun:test'
import { chmodSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pastaTemporaria } from '../packages/tipos/src/temporaria'

const script = readFileSync(new URL('../instalar.sh', import.meta.url), 'utf8')

function rodarAviso(segredo: string) {
  const fn = script.match(/aviso_segredo\(\) \{[\s\S]*?\n\}/)?.[0] ?? ''
  const r = Bun.spawnSync([
    'sh',
    '-c',
    `AMBIENTE=/etc/broto-chat.env\nBROTO_SECRET='${segredo}'\n${fn}\naviso_segredo`,
  ])
  return r.stdout.toString() + r.stderr.toString()
}

test('o aviso diz onde está o segredo e por que guardar fora, sem o valor', () => {
  const valor = 'valor-secreto-de-teste-123'
  const saida = rodarAviso(valor)
  expect(saida).toContain('BROTO_SECRET')
  expect(saida).toContain('/etc/broto-chat.env')
  expect(saida).toContain('fora do servidor')
  expect(saida).toContain('não restaura o cofre')
  expect(saida).not.toContain(valor)
  expect(saida).not.toContain('—')
})

test('o instalador chama o aviso no fim e nunca imprime o segredo', () => {
  expect(script).toMatch(/\naviso_segredo\n[^\n]*\nexit 0/)
  expect(script).not.toMatch(/(echo|printf|diz)[^\n]*\$SEGREDO/)
})

// ---- #581: valor das opções, soma obrigatória, atualização que volta sozinha

// uma função do instalar.sh: de uma linha só ou com o } sozinho no fim
function funcao(nome: string) {
  const linha = script.match(new RegExp(`^${nome}\\(\\) \\{.*\\}$`, 'm'))?.[0]
  return linha ?? script.match(new RegExp(`^${nome}\\(\\) \\{\\n[\\s\\S]*?\\n\\}`, 'm'))?.[0] ?? ''
}
const base = ['diz', 'falha', 'valor', 'porta_valida'].map(funcao).join('\n')

// roda um trecho com comandos falsos (curl, systemctl, sha256sum) no começo do PATH
// Com isolado, o PATH só tem as ferramentas básicas (sed, grep...) e os falsos: apt-get, ufw, sshd,
// ss, docker e sudo do computador que roda o teste nunca são chamados (nem na CI, nem como root).
const BASICAS =
  'sed sort tr grep awk cat head tail cut wc mkdir chmod rm touch sleep dirname basename id uname sh'
function rodar(corpo: string, falsos: Record<string, string>, extra = '', isolado = false) {
  const dir = pastaTemporaria('instalar-')
  const bin = join(dir, 'bin')
  mkdirSync(bin)
  if (isolado) {
    for (const nome of BASICAS.split(' ')) {
      const real = Bun.which(nome)
      if (real) symlinkSync(real, join(bin, nome))
    }
  }
  for (const [nome, conteudo] of Object.entries(falsos)) {
    writeFileSync(join(bin, nome), `#!/bin/sh\n${conteudo}\n`)
    chmodSync(join(bin, nome), 0o755)
  }
  const r = Bun.spawnSync(
    ['/bin/sh', '-c', `set -eu\nSUDO=""\nTMP='${dir}'\nPASTA='${dir}/opt'\n${base}\n${extra}\n${corpo}`],
    {
      env: { PATH: isolado ? bin : `${bin}:/usr/bin:/bin`, D: dir },
    },
  )
  return { codigo: r.exitCode, saida: r.stdout.toString() + r.stderr.toString(), dir }
}

test('opção sem valor para com mensagem clara, sem erro do shell', () => {
  for (const args of ['--porta', '--dominio --tailscale', '--versao ""']) {
    const r = rodar(`set -- ${args}\nvalor "$@"\necho passou`, {})
    expect(r.codigo).toBe(1)
    expect(r.saida).toContain(`a opção ${args.split(' ')[0]} precisa de um valor`)
    expect(r.saida).not.toContain('passou')
  }
  expect(rodar('set -- --porta 8080\nvalor "$@"\necho passou', {}).saida).toContain('passou')
  expect(script).toMatch(/--porta\) valor "\$@"; porta_valida "\$2"; PORTA=/)
})

const soma = funcao('confere_soma')
const curlSomas = (conteudo: string) => `[ "$3" = "-o" ] || exit 1\nprintf '%s' '${conteudo}' > "$4"`
const sha = 'echo "abc123  $1"'

test('soma SHA-256 confere: instala', () => {
  const r = rodar(
    'confere_soma "$D/x.tar.gz" https://x/SHA256SUMS broto.tar.gz && echo ok',
    {
      curl: curlSomas('abc123  broto.tar.gz\n'),
      sha256sum: sha,
    },
    soma,
  )
  expect(r.saida).toContain('ok')
})

test('sem SHA256SUMS, sem a linha do arquivo ou com soma diferente: não instala', () => {
  const casos: [string, string][] = [
    ['exit 22', 'não deu para baixar a soma'],
    [curlSomas('abc123  outro.tar.gz\n'), 'não está no SHA256SUMS'],
    [curlSomas('fff999  broto.tar.gz\n'), 'não confere (SHA-256)'],
  ]
  for (const [curl, msg] of casos) {
    const r = rodar(
      'confere_soma "$D/x.tar.gz" https://x/SHA256SUMS broto.tar.gz && echo instalou',
      { curl, sha256sum: sha },
      soma,
    )
    expect(r.codigo).toBe(1)
    expect(r.saida).toContain(msg)
    expect(r.saida).not.toContain('instalou')
  }
  // não sobra o caminho antigo, em que a soma era opcional
  expect(script).not.toMatch(/\[ -z "\$ESPERADO" \] \|\|/)
})

// DADOS e ANTES vêm do instalador; no teste ficam dentro da pasta temporária
const atualiza =
  'DADOS="$TMP/dados"\nANTES="$DADOS/broto.db.antes-da-atualizacao"\nmkdir -p "$DADOS"\n' +
  ['espera_saude', 'volta_anterior', 'copia_antes', 'sem_atualizador'].map(funcao).join('\n')

test('--atualizar: versão nova que não liga volta para a anterior, que fica no ar', () => {
  // a saúde só responde depois que a anterior volta (marca criada pelo systemctl falso)
  const r = rodar(
    'mkdir -p "$PASTA" "$PASTA.anterior"\ntouch "$PASTA/nova" "$PASTA.anterior/velha"\nsleep() { :; }\nespera_saude 47821 3 || volta_anterior 47821',
    {
      curl: '[ -f "$D/opt/velha" ]',
      systemctl: 'echo "systemctl $*" >> "$D/log"',
    },
    atualiza,
  )
  expect(r.codigo).toBe(1)
  expect(r.saida).toContain('a anterior voltou e está no ar')
  const log = readFileSync(join(r.dir, 'log'), 'utf8')
  expect(log).toContain('systemctl stop broto-chat')
  expect(log).toContain('systemctl restart broto-chat')
  expect(Bun.file(join(r.dir, 'opt', 'velha')).size).toBe(0)
  expect(Bun.file(join(r.dir, 'opt.quebrada', 'nova')).size).toBe(0)
})

test('--atualizar: a volta devolve também o banco de antes da troca', () => {
  const r = rodar(
    'mkdir -p "$PASTA" "$PASTA.anterior"\ntouch "$PASTA.anterior/velha"\nprintf novo >"$DADOS/broto.db"\nprintf wal >"$DADOS/broto.db-wal"\nprintf antigo >"$ANTES"\nsleep() { :; }\nespera_saude 47821 3 || volta_anterior 47821',
    { curl: '[ -f "$D/opt/velha" ]', systemctl: 'true', chown: 'true' },
    atualiza,
  )
  expect(r.saida).toContain('a anterior voltou e está no ar')
  expect(readFileSync(join(r.dir, 'dados', 'broto.db'), 'utf8')).toBe('antigo')
  expect(readFileSync(join(r.dir, 'dados', 'broto.db.quebrado'), 'utf8')).toBe('novo')
  expect(Bun.file(join(r.dir, 'dados', 'broto.db-wal')).size).toBe(0)
})

test('--atualizar: sem a cópia do banco, nada é trocado', () => {
  const r = rodar(
    'mkdir -p "$PASTA" "$PASTA.anterior"\ntouch "$PASTA/nova" "$PASTA.anterior/velha" "$PASTA.anterior/broto-servidor" "$DADOS/broto.db"\nchmod +x "$PASTA.anterior/broto-servidor"\ncopia_antes',
    { su: 'exit 1' },
    atualiza,
  )
  expect(r.codigo).toBe(1)
  expect(r.saida).toContain('Nada foi trocado')
  expect(Bun.file(join(r.dir, 'opt', 'velha')).size).toBe(0)
})

test('--atualizar: com a cópia feita, a troca segue', () => {
  const r = rodar(
    'mkdir -p "$PASTA.anterior"\ntouch "$PASTA.anterior/broto-servidor" "$DADOS/broto.db"\nchmod +x "$PASTA.anterior/broto-servidor"\ncopia_antes',
    { su: 'touch "$D/dados/broto.db.antes-da-atualizacao.parcial"' },
    atualiza,
  )
  expect(r.codigo).toBe(0)
  expect(r.saida).toContain('cópia do banco guardada')
  expect(Bun.file(join(r.dir, 'dados', 'broto.db.antes-da-atualizacao')).size).toBe(0)
})

test('--sem-atualizar desliga o atualizador e o instalador respeita a opção', () => {
  const r = rodar('sem_atualizador', { systemctl: 'echo "systemctl $*" >> "$D/log"' }, atualiza)
  expect(r.codigo).toBe(0)
  expect(readFileSync(join(r.dir, 'log'), 'utf8')).toContain('disable --now broto-chat-atualiza.path')
  expect(script).toMatch(/--sem-atualizar\) SEM_ATUALIZADOR=1/)
  expect(script).toMatch(
    /if \[ "\$SEM_ATUALIZADOR" = 1 \]; then sem_atualizador; else instala_atualizador; fi/,
  )
  expect(script).toMatch(/copia_antes\n[^\n]*SEM_ATUALIZADOR/)
})

test('--atualizar: versão nova que liga fica, sem voltar', () => {
  const r = rodar(
    'mkdir -p "$PASTA" "$PASTA.anterior"\nespera_saude 47821 3 || volta_anterior 47821\necho ficou',
    { curl: 'exit 0', systemctl: 'echo "systemctl $*" >> "$D/log"' },
    atualiza,
  )
  expect(r.saida).toContain('ficou')
  expect(r.saida).not.toContain('voltando')
})

test('--atualizar confere a saúde na porta do serviço instalado', () => {
  expect(script).toMatch(/PORTA_SERVICO="\$\(\$SUDO sed -n 's\/\^PORT=\/\/p' "\$AMBIENTE"/)
  expect(script).toMatch(/espera_saude "\$PORTA_SERVICO" 60 \|\| volta_anterior "\$PORTA_SERVICO"/)
})

test('porta só aceita número de 1 a 65535', () => {
  for (const p of ['0', '65536', 'abc', '80;x', '-1', '0000080']) {
    const r = rodar(`porta_valida '${p}' && echo passou`, {})
    expect(r.saida).toContain('porta inválida')
    expect(r.saida).not.toContain('passou')
  }
  for (const p of ['1', '8080', '65535'])
    expect(rodar(`porta_valida ${p} && echo passou`, {}).saida).toContain('passou')
})

test('--atualizar usa só a última linha PORT= do ambiente', () => {
  expect(script).toMatch(/s\/\^PORT=\/\/p' "\$AMBIENTE" 2>\/dev\/null \| tail -1/)
})

test('o script inteiro barra porta inválida ou sem valor antes de qualquer coisa', () => {
  const casos: [string[], string][] = [
    [['--porta', 'abc'], 'porta inválida'],
    [['--porta', '0'], 'porta inválida'],
    [['--porta', '70000'], 'porta inválida'],
    [['--porta'], 'precisa de um valor'],
  ]
  for (const [args, msg] of casos) {
    const r = Bun.spawnSync(['sh', join(import.meta.dir, '..', 'instalar.sh'), ...args], {
      stderr: 'pipe',
      stdout: 'pipe',
    })
    expect(r.exitCode).toBe(1)
    const erro = r.stderr.toString()
    expect(erro).toContain(msg)
    expect(erro).not.toContain('not found')
  }
})

test('a sintaxe do instalar.sh é válida', () => {
  const r = Bun.spawnSync(['sh', '-n', fileURLToPath(new URL('../instalar.sh', import.meta.url))])
  expect(r.exitCode).toBe(0)
})

test('o padrão escuta só em 127.0.0.1 e 0.0.0.0 só vem com --inseguro', () => {
  expect(script).toContain('HOST=127.0.0.1')
  const atribuicoes = script.match(/^\s+HOST=0\.0\.0\.0$/gm) ?? []
  expect(atribuicoes.length).toBe(1)
  const i = script.search(/^\s+HOST=0\.0\.0\.0$/m)
  expect(script.lastIndexOf('"$INSEGURO" = 1', i)).toBeGreaterThan(-1)
  expect(script).toContain('--inseguro) INSEGURO=1')
})

test('o fim mostra o túnel SSH no modo local', () => {
  expect(script).toContain('ssh -L $PORTA:127.0.0.1:$PORTA')
})

// ---- #458: portas, regras existentes, atualizações automáticas, logs e token

const protecao = [
  'portas_ssh',
  'escutas_publicas',
  'confirma',
  'protege_servidor',
  'atualizacoes_automaticas',
]
  .map(funcao)
  .join('\n')

// ufw falso: 'show added' devolve as regras já cadastradas; o resto vai para o log
const ufwFalso = (regras: string) =>
  `case "$1" in show) printf '%s\\n' 'Added user rules (see ufw status for running firewall):' '${regras}' ;; status) echo 'Status: inactive' ;; *) echo "ufw $*" >> "$D/log" ;; esac`
const SEM_REGRAS = '(None)'
const COM_REGRAS = 'ufw allow 22/tcp'
// ss falso: o que escuta (coluna 4 = endereço local)
const ssFalso = (...locais: string[]) =>
  `case "$*" in *p*) exit 0 ;; esac\nprintf '%s\\n' ${locais.map((l) => `'LISTEN 0 128 ${l} 0.0.0.0:*'`).join(' ')}`
const SO_LOCAL = ssFalso('127.0.0.1:47821', '[::1]:631', '127.0.0.53%lo:53')

function logDe(dir: string) {
  try {
    return readFileSync(join(dir, 'log'), 'utf8')
  } catch {
    return ''
  }
}

test('sem regras: abre só o SSH e as portas do modo, negando o resto', () => {
  const r = rodar('protege_servidor "80 443"', { ufw: ufwFalso(SEM_REGRAS), ss: SO_LOCAL }, protecao, true)
  const log = logDe(r.dir)
  expect(log).toContain('ufw allow 22/tcp')
  expect(log).toContain('ufw allow 80/tcp')
  expect(log).toContain('ufw allow 443/tcp')
  expect(log).toContain('ufw default deny incoming')
  expect(log).toContain('ufw --force enable')
  // o SSH é liberado antes de ligar
  expect(log.indexOf('allow 22/tcp')).toBeLessThan(log.indexOf('--force enable'))
  expect(log).not.toMatch(/ufw allow (?!(22|80|443)\/tcp)/)
})

test('SSH: soma a porta do sshd, a que o sshd escuta de verdade e a da sessão atual', () => {
  const r = rodar(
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

test('Tailscale: libera a interface tailscale0 e só ela; sem Tailscale, nada disso', () => {
  const falsos = { ufw: ufwFalso(SEM_REGRAS), ss: SO_LOCAL }
  const com = rodar('TAILSCALE=1\nprotege_servidor ""', falsos, protecao, true)
  const log = logDe(com.dir)
  expect(log).toContain('ufw allow in on tailscale0')
  expect(log).toContain('ufw allow 22/tcp')
  expect(log).not.toContain('80/tcp')
  const sem = rodar('TAILSCALE=0\nprotege_servidor ""', falsos, protecao, true)
  expect(logDe(sem.dir)).not.toContain('tailscale0')
})

test('serviço já escutando na rede: sem terminal não liga o ufw e lista as portas', () => {
  const r = rodar(
    'protege_servidor "80 443"',
    {
      ufw: ufwFalso(SEM_REGRAS),
      ss: ssFalso('0.0.0.0:22', '0.0.0.0:5432', '[::]:25', '127.0.0.1:47821'),
    },
    `${protecao}\nconfirma() { return 1; }`,
    true,
  )
  expect(r.codigo).toBe(0)
  expect(r.saida).toContain('não liguei o ufw')
  expect(r.saida).toContain('5432')
  expect(r.saida).toContain('25')
  expect(logDe(r.dir)).toBe('')
})

test('serviço escutando e resposta sim: liga, com o SSH liberado antes', () => {
  const r = rodar(
    'protege_servidor ""',
    { ufw: ufwFalso(SEM_REGRAS), ss: ssFalso('0.0.0.0:5432') },
    `${protecao}\nconfirma() { return 0; }`,
    true,
  )
  const log = logDe(r.dir)
  expect(log.indexOf('allow 22/tcp')).toBeLessThan(log.indexOf('--force enable'))
  expect(log).toContain('ufw default deny incoming')
})

test('regras cadastradas com o ufw desligado contam como regras: sem resposta, não mexe', () => {
  const r = rodar(
    'protege_servidor "80 443"',
    { ufw: ufwFalso(COM_REGRAS), ss: SO_LOCAL },
    `${protecao}\nconfirma() { return 1; }`,
    true,
  )
  expect(r.saida).toContain('não mexi nas suas regras')
  expect(logDe(r.dir)).toBe('')
})

test('com regras e resposta sim: só acrescenta, sem trocar o padrão nem apagar', () => {
  const r = rodar(
    'protege_servidor "80 443"',
    { ufw: ufwFalso(COM_REGRAS), ss: SO_LOCAL },
    `${protecao}\nconfirma() { return 0; }`,
    true,
  )
  const log = logDe(r.dir)
  expect(log).toContain('ufw allow 443/tcp')
  expect(log).not.toContain('default')
  expect(log).not.toMatch(/delete|reset/)
})

test('sem ufw: não mexe e avisa', () => {
  const r = rodar('protege_servidor ""', {}, protecao, true)
  expect(r.codigo).toBe(0)
  expect(r.saida).toContain('não tem o ufw')
})

test('Docker presente: avisa que ele publica portas por fora do ufw', () => {
  const r = rodar(
    'protege_servidor ""',
    { ufw: ufwFalso(SEM_REGRAS), ss: SO_LOCAL, docker: 'exit 0' },
    protecao,
    true,
  )
  expect(r.saida).toContain('Docker publica portas por fora do ufw')
})

// o confirma de verdade, no sh do sistema (dash na CI), sem terminal de controle (ssh sem -t, cloud-init)
const temSetsid = Bun.which('setsid') !== null
test.skipIf(!temSetsid)('confirma sem terminal: devolve 1 e o script continua (não morre no dash)', () => {
  const r = Bun.spawnSync(
    [
      'setsid',
      '/bin/sh',
      '-c',
      `${funcao('confirma')}\nconfirma "pergunta?" </dev/null\necho "codigo=$?"\necho depois`,
    ],
    { stdin: 'ignore' },
  )
  const saida = r.stdout.toString()
  expect(saida).toContain('codigo=1')
  expect(saida).toContain('depois')
})

test('a trava do terminal usa subshell, sem builtin especial com redirecionamento', () => {
  expect(funcao('confirma')).toContain('(exec </dev/tty) 2>/dev/null')
  expect(funcao('confirma')).not.toContain('{ : </dev/tty; }')
})

test('unattended-upgrades é instalado e ligado; o apt do computador nunca é chamado', () => {
  const r = rodar(
    'atualizacoes_automaticas',
    { 'apt-get': 'echo "apt-get $*" >> "$D/log"', tee: 'cat > "$D/auto$$"' },
    protecao,
    true,
  )
  expect(logDe(r.dir)).toContain('install -y -qq unattended-upgrades')
  expect(r.saida).not.toContain('não consegui')
  // sem apt-get no PATH: não faz nada, nem erro
  const sem = rodar('atualizacoes_automaticas && echo ok', {}, protecao, true)
  expect(sem.saida).toContain('ok')
  expect(logDe(sem.dir)).toBe('')
})

test('apt ocupado ou falhando não derruba o instalador: avisa e segue', () => {
  const r = rodar(
    'atualizacoes_automaticas\necho seguiu',
    { 'apt-get': 'exit 100', tee: 'cat >/dev/null' },
    protecao,
    true,
  )
  expect(r.codigo).toBe(0)
  expect(r.saida).toContain('não consegui ligar as atualizações automáticas')
  expect(r.saida).toContain('seguiu')
})

test('o arquivo de ambiente nasce com umask 077, sem janela legível por outros', () => {
  expect(script).toMatch(/umask 077; cat > "\$1"' _ "\$AMBIENTE"/)
})

test('o ambiente sai com logs JSON e o token das métricas, e o fim não imprime o token', () => {
  expect(script).toContain('LOG_FORMATO=json')
  expect(script).toContain('METRICAS_TOKEN=$METRICAS')
  expect(script).toMatch(/sed -n 's\/\^METRICAS_TOKEN=\/\/p'/)
  expect(script).not.toMatch(/(echo|printf|diz)[^\n]*\$METRICAS/)
})

test('o SSH só é recomendado: o instalador nunca edita o sshd_config', () => {
  expect(script).toContain('recomenda_ssh')
  expect(script).not.toMatch(/(sed -i|tee|>>?)[^\n]*sshd_config/)
  expect(script).not.toMatch(/systemctl (re)?(start|load|restart) (ssh|sshd)/)
})

test('o firewall roda antes de esperar o serviço e só na instalação completa', () => {
  expect(script.indexOf('protege_servidor "$ABRIR"')).toBeGreaterThan(script.indexOf('exit 0\nfi\n'))
})

// ---- ADR 0058: o atualizador que o servidor dispara pelo gatilho

const atualizador = script.match(/<<'ATUALIZA_SH'\n([\s\S]*?)\nATUALIZA_SH/)?.[1] ?? ''

function rodaAtualizador(instalador: string, curlBaixa = true) {
  const dir = pastaTemporaria('atualiza-')
  const dados = join(dir, 'dados')
  const bin = join(dir, 'bin')
  mkdirSync(dados)
  mkdirSync(bin)
  writeFileSync(join(dir, 'ambiente'), 'PORT=5555\n')
  // o pedido traz lixo de propósito: nada dele pode chegar ao instalador
  writeFileSync(join(dados, 'atualizar.pedido'), '{"versao":"0.0.1; rm -rf /"}')
  const falsos: Record<string, string> = {
    chown: 'exit 0',
    curl: [
      'for a in "$@"; do ultimo="$a"; done',
      'case "$*" in',
      `  *instalar.sh*) ${curlBaixa ? `printf '%s' '${instalador.replace(/'/g, "'\\''")}' > "$ultimo"` : 'exit 22'} ;;`,
      `  *api/health*) echo '{"ok":true,"versao":"9.9.9"}' ;;`,
      'esac',
    ].join('\n'),
  }
  for (const [nome, conteudo] of Object.entries(falsos)) {
    writeFileSync(join(bin, nome), `#!/bin/sh\n${conteudo}\n`)
    chmodSync(join(bin, nome), 0o755)
  }
  const corpo = atualizador
    .replace('DADOS=/var/lib/broto-chat', `DADOS='${dados}'`)
    .replace('/etc/broto-chat.env', join(dir, 'ambiente'))
    .replace('/run/broto-chat-atualiza.lock', join(dir, 'trava'))
  writeFileSync(join(dir, 'atualiza.sh'), corpo)
  const r = Bun.spawnSync(['sh', join(dir, 'atualiza.sh')], {
    env: { PATH: `${bin}:${process.env.PATH}`, ARGS_LOG: join(dir, 'args') },
  })
  const le = (n: string) => {
    try {
      return readFileSync(join(dados, n), 'utf8')
    } catch {
      return ''
    }
  }
  return {
    status: r.exitCode,
    dados,
    resultado: le('atualizar.resultado'),
    log: le('atualizar.log'),
    dir,
    le,
  }
}

test('o atualizador está no instalador, sobe no --atualizar e na instalação completa', () => {
  expect(atualizador).toContain('PEDIDO=')
  expect(script).toMatch(
    /PORTA_SERVICO="\$PORTA"\n {2}copia_antes\n {2}if \[ "\$SEM_ATUALIZADOR" = 1 \]; then sem_atualizador; else instala_atualizador; fi/,
  )
  expect(script).toMatch(
    /enable --now broto-chat >\/dev\/null\nif \[ "\$SEM_ATUALIZADOR" = 1 \]; then sem_atualizador; else instala_atualizador; fi/,
  )
  expect(script).toContain('BROTO_INSTALACAO=vps')
  expect(script).toContain('PathExists=$DADOS/atualizar.pedido')
})

test('o atualizador nunca lê o pedido: só confere que existe e apaga', () => {
  const usos = atualizador.split('\n').filter((l) => l.includes('$PEDIDO'))
  expect(usos).toEqual(['[ -e "$PEDIDO" ] || exit 0', 'rm -f "$PEDIDO"'])
})

test('deu certo: apaga o pedido, roda --atualizar sem argumento de fora e escreve a versão', () => {
  const r = rodaAtualizador('echo "args:$*" > "$ARGS_LOG"; echo "▸ atualizado"; exit 0')
  expect(r.status).toBe(0)
  expect(r.le('atualizar.pedido')).toBe('')
  expect(readFileSync(join(r.dir, 'args'), 'utf8').trim()).toBe('args:--atualizar')
  const j = JSON.parse(r.resultado)
  expect(j).toMatchObject({ ok: true, versao: '9.9.9', erro: null })
  expect(j.em).toBeNumber()
  expect(r.log).toContain('atualizado')
})

test('deu errado: o resultado traz a frase do instalador, sem aspas que quebrem o JSON', () => {
  const r = rodaAtualizador(`printf '\\033[1;31m✗\\033[0m a versão "nova" não ligou\\n' >&2; exit 1`)
  const j = JSON.parse(r.resultado)
  expect(j.ok).toBe(false)
  expect(j.erro).toBe('a versão nova não ligou')
})

test('sem baixar o instalador: resultado com erro e nada roda', () => {
  const r = rodaAtualizador('exit 0', false)
  expect(JSON.parse(r.resultado)).toMatchObject({ ok: false, erro: 'não deu para baixar o instalador' })
})

test('o git entra na instalação e no --atualizar, sem reinstalar se já existe (ADR 0062)', () => {
  expect(script).toMatch(/instala_atualizador; fi\n {2}garante_git\n {2}\$SUDO systemctl restart broto-chat/)
  expect(script).toMatch(/instala_atualizador; fi\ngarante_git\n\$SUDO systemctl restart broto-chat/)
  expect(script).toContain('command -v git >/dev/null 2>&1 && return 0')
})

test('gh e Node entram junto com o git, cada um sem travar a instalação (ADR 0135)', () => {
  expect(script).toMatch(/garante_git\(\) \{\n {2}garante_ferramentas\n/)
  expect(script).toContain('for par in gh:gh node:nodejs npm:npm; do')
  expect(script).toContain('command -v "$prog" >/dev/null 2>&1 && continue')
})

describe('instalar.sh --canal', () => {
  test('aceita estavel e beta, recusa o resto, e guarda no ambiente', () => {
    const fn = funcao('canal_valido')
    const roda = (c: string) =>
      Bun.spawnSync(['sh', '-c', `falha() { echo "$*" >&2; exit 1; }\n${fn}\ncanal_valido '${c}'`])
    expect(roda('beta').exitCode).toBe(0)
    expect(roda('estavel').exitCode).toBe(0)
    const ruim = roda('nightly')
    expect(ruim.exitCode).toBe(1)
    expect(ruim.stderr.toString()).toContain('canal inválido')
    expect(script).toContain('CANAL=$CANAL\nEOF')
    expect(script).toContain('--canal) valor')
  })

  test('no beta procura a release mais nova, pré-lançamento incluso, e baixa por tag', () => {
    expect(script).toContain('releases?per_page=10')
    expect(script).toContain('releases/download/v$VERSAO/')
    expect(script).toContain('[ "$CANAL" = beta ]')
    expect(script).not.toContain('—')
  })

  test('a tag do GitHub vira a versão', () => {
    const json = '[{"tag_name": "v0.3.0-beta.2"},{"tag_name":"v0.2.9"}]'
    const r = Bun.spawnSync([
      'sh',
      '-c',
      `printf '%s' '${json}' | grep -o '"tag_name": *"v[0-9][0-9.]*\\(-[0-9A-Za-z.]*\\)\\{0,1\\}"' | head -1 | sed 's/.*"v\\([^"]*\\)"$/\\1/'`,
    ])
    expect(r.stdout.toString().trim()).toBe('0.3.0-beta.2')
  })
})
