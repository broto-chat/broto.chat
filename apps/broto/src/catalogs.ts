export const en = {
  'help.text': `broto: broto.chat on your computer

  broto iniciar              starts broto.chat here and opens it in the browser
      --porta 3000             port (default 3000)
      --dados ~/.broto         where the database and the agents' folders live
      --publico URL            public address, for VPS and cloud machines
      --sem-abrir              does not open the browser
  broto verificar            checks what this computer has (screen, browser, Docker)
  broto doctor               diagnoses the installation: data, server, /api/health and the MCP bridge
      --porta 3000             port of the server to check
  broto preparar             installs the agents' screen and browser (Linux with apt)
  broto conectar             connects this computer as a machine of a broto.chat
      --servidor URL           the address of the broto.chat (yours, on a VPS or in the cloud)
      --token T                the token shown when adding the machine
  broto segredo trocar       rotates BROTO_SECRET: backup first, re-encrypts vault and tokens, verifies (server stopped)
      --dados ~/.broto         where the database is
      --ambiente ARQUIVO       file with BROTO_SECRET= to rewrite (VPS: /etc/broto-chat.env)
  broto servico instalar     starts broto.chat on its own when the computer boots (Linux, systemd)
  broto servico remover
`,
  'secret.usage': 'usage: broto segredo trocar [--dados PASTA] [--ambiente ARQUIVO]',
  'start.building': 'Building the interface (only the first time)…',
  'start.ready': '\nReady: {local}{publico}. Ctrl+C stops it.',
  'start.publicSuffix': ' (public: {publico})',
  'check.title': 'broto.chat on this computer:\n',
  'check.bunOld': 'Bun {versao}: update with "bun upgrade"',
  'check.noScreenOs': 'agents screen: only on Linux for now (here they use terminal and files)',
  'check.screenOk': 'agents screen (Xtigervnc, xdotool, ImageMagick)',
  'check.screenMissing': 'agents screen: run "broto preparar"',
  'check.desktopOk': 'full desktop (panel, dock, files and terminal)',
  'check.desktopWm': 'desktop with the window manager only ({janelas}): run "broto preparar"',
  'check.noWm': 'window manager: run "broto preparar"',
  'check.browserOk': 'browser ({navegador})',
  'check.browserMissing': 'browser: install Google Chrome or Chromium',
  'check.dockerOk': 'Docker (for container machines)',
  'check.dockerMissing': '  · Docker not found (optional: container machines)',
  'check.data': '\nData in {dados}',
  'doctor.title': 'broto doctor:\n',
  'doctor.problems': '\n{n} problem(s).',
  'doctor.allGood': '\nAll good.',
  'prepare.unsupported':
    'For now, "broto preparar" installs on its own only on Linux with apt. On other systems, the agents work with terminal and files.',
  'prepare.willInstall': 'I will install: {pacotes}{navegador}',
  'prepare.andBrowser': ' and the browser',
  'connect.usage': 'usage: broto conectar --servidor <address> --token <token>',
  'connect.log': '[machine] {s}',
  'service.unsupported': 'The automatic service uses systemd (Linux). On other systems, run "broto iniciar".',
  'service.removed': 'Service removed.',
  'service.usage': 'usage: broto servico instalar | remover',
  'service.failed':
    'I wrote {arq}, but systemd did not start it. Check with "systemctl --user status broto".',
  'service.done':
    'Done: broto.chat starts by itself with the computer. On a VPS, also run "loginctl enable-linger" so it keeps running without you logging in.',
  unknownCommand: 'unknown command: {comando}\n',
  'doctor.version': 'broto {versao}',
  'doctor.noDataDir': 'data folder {dados} does not exist (it is created on the first "broto iniciar")',
  'doctor.notDir': '{dados} is not a folder',
  'doctor.dataOk': 'data folder {dados} (read and write)',
  'doctor.dataDenied': 'data folder {dados} without read and write permission',
  'doctor.healthStatus': '/api/health answered {status}',
  'doctor.serverUp': 'server up at {base} (version {versao})',
  'doctor.publicAddress': 'public address: {publico}',
  'doctor.noPublicField': '/api/health without the publico field',
  'doctor.versionDiffers': 'server version ({servidor}) differs from the command version ({comando})',
  'doctor.notBroto': '{base} answered, but does not look like a broto.chat',
  'doctor.serverDown': 'server down at {base}: run "broto iniciar"',
  'doctor.bridge404': 'MCP bridge not found (/api/mcp/bridge returned 404)',
  'doctor.bridgeOk': 'MCP bridge present (answered {status})',
  'doctor.bridgeSilent': 'MCP bridge did not answer',
} as const

export const ptBR: Record<keyof typeof en, string> = {
  'help.text': `broto: o broto.chat no seu computador

  broto iniciar              liga o broto.chat aqui e abre no navegador
      --porta 3000             porta (padrão 3000)
      --dados ~/.broto         onde ficam o banco e as pastas dos agentes
      --publico URL            endereço público, para VPS e máquinas na nuvem
      --sem-abrir              não abre o navegador
  broto verificar            confere o que este computador tem (tela, navegador, Docker)
  broto doctor               diagnostica a instalação: dados, servidor, /api/health e ponte MCP
      --porta 3000             porta do servidor a conferir
  broto preparar             instala a tela e o navegador dos agentes (Linux com apt)
  broto conectar             liga este computador como máquina de um broto.chat
      --servidor URL           o endereço do broto.chat (o seu, de uma VPS ou da nuvem)
      --token T                o token que aparece ao adicionar a máquina
  broto segredo trocar       troca o BROTO_SECRET: cópia antes, recifra cofre e tokens, confere (servidor parado)
      --dados ~/.broto         onde está o banco
      --ambiente ARQUIVO       arquivo com BROTO_SECRET= a reescrever (VPS: /etc/broto-chat.env)
  broto servico instalar     liga o broto.chat sozinho quando o computador ligar (Linux, systemd)
  broto servico remover
`,
  'secret.usage': 'uso: broto segredo trocar [--dados PASTA] [--ambiente ARQUIVO]',
  'start.building': 'Montando a interface (só na primeira vez)…',
  'start.ready': '\nPronto: {local}{publico}. Ctrl+C desliga.',
  'start.publicSuffix': ' (público: {publico})',
  'check.title': 'broto.chat neste computador:\n',
  'check.bunOld': 'Bun {versao}: atualize com "bun upgrade"',
  'check.noScreenOs': 'tela dos agentes: por enquanto só em Linux (aqui eles usam terminal e arquivos)',
  'check.screenOk': 'tela dos agentes (Xtigervnc, xdotool, ImageMagick)',
  'check.screenMissing': 'tela dos agentes: rode "broto preparar"',
  'check.desktopOk': 'área de trabalho completa (barra, doca, arquivos e terminal)',
  'check.desktopWm': 'área de trabalho só com o gerenciador de janelas ({janelas}): rode "broto preparar"',
  'check.noWm': 'gerenciador de janelas: rode "broto preparar"',
  'check.browserOk': 'navegador ({navegador})',
  'check.browserMissing': 'navegador: instale o Google Chrome ou o Chromium',
  'check.dockerOk': 'Docker (para máquinas em contêiner)',
  'check.dockerMissing': '  · Docker não encontrado (opcional: máquinas em contêiner)',
  'check.data': '\nDados em {dados}',
  'doctor.title': 'broto doctor:\n',
  'doctor.problems': '\n{n} problema(s).',
  'doctor.allGood': '\nTudo certo.',
  'prepare.unsupported':
    'Por enquanto, "broto preparar" instala sozinho só em Linux com apt. Em outro sistema, os agentes trabalham com terminal e arquivos.',
  'prepare.willInstall': 'Vou instalar: {pacotes}{navegador}',
  'prepare.andBrowser': ' e o navegador',
  'connect.usage': 'uso: broto conectar --servidor <endereço> --token <token>',
  'connect.log': '[máquina] {s}',
  'service.unsupported':
    'O serviço automático usa o systemd (Linux). Em outro sistema, rode "broto iniciar".',
  'service.removed': 'Serviço removido.',
  'service.usage': 'uso: broto servico instalar | remover',
  'service.failed': 'Escrevi {arq}, mas o systemd não ligou. Veja com "systemctl --user status broto".',
  'service.done':
    'Pronto: o broto.chat liga sozinho com o computador. Numa VPS, rode também "loginctl enable-linger" para ele seguir ligado sem você entrar.',
  unknownCommand: 'comando desconhecido: {comando}\n',
  'doctor.version': 'broto {versao}',
  'doctor.noDataDir': 'pasta de dados {dados} não existe (ela nasce no primeiro "broto iniciar")',
  'doctor.notDir': '{dados} não é uma pasta',
  'doctor.dataOk': 'pasta de dados {dados} (leitura e escrita)',
  'doctor.dataDenied': 'pasta de dados {dados} sem permissão de leitura e escrita',
  'doctor.healthStatus': '/api/health respondeu {status}',
  'doctor.serverUp': 'servidor no ar em {base} (versão {versao})',
  'doctor.publicAddress': 'endereço público: {publico}',
  'doctor.noPublicField': '/api/health sem o campo publico',
  'doctor.versionDiffers': 'versão do servidor ({servidor}) difere da do comando ({comando})',
  'doctor.notBroto': '{base} respondeu, mas não parece um broto.chat',
  'doctor.serverDown': 'servidor fora do ar em {base}: rode "broto iniciar"',
  'doctor.bridge404': 'ponte MCP não encontrada (/api/mcp/bridge deu 404)',
  'doctor.bridgeOk': 'ponte MCP presente (respondeu {status})',
  'doctor.bridgeSilent': 'ponte MCP não respondeu',
}
