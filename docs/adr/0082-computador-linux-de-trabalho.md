# 0082. O computador do agente é um Linux de trabalho

- Status: aceito
- Data: 2026-12-15

## Contexto

A imagem da máquina tinha tela, navegador, git e Python, mas não Node, npm, compiladores nem um
jeito de instalar pacotes do sistema. O agente que recebia "clona esse projeto e sobe" parava no
`npm install`, e `npm i -g` falhava sem permissão. O prompt também não dizia o que o computador
tinha, então o agente tentava às cegas ou desistia.

## Decisão

1. **Imagem Docker** (`apps/maquina/Dockerfile`): Node 22 da imagem oficial (npm, npx e o
   corepack com pnpm e yarn), Bun, Python com pip e venv, build-essential, pkg-config, jq,
   ripgrep, zip, ssh e o de sempre (tela, Chromium, git). O usuário `agente` tem sudo sem senha;
   `--build-arg SUDO_AGENTE=nao` tira. O contêiner é o limite de isolamento: com sudo, os agentes
   de uma mesma máquina podem mexer na pasta uns dos outros.
2. **VPS criada pelo broto.chat** e `instalar.sh --dev`: os mesmos pacotes pelo apt e o Node 22
   oficial (tarball do nodejs.org conferido pelo SHASUMS256), com corepack.
3. **Ambiente dos comandos e processos** (`ambienteDoAgente`): na máquina do agente, o HOME é a
   pasta dele, `npm i -g` instala em `~/.npm-global`, e `~/.npm-global/bin`, `~/.local/bin` e
   `~/.bun/bin` entram no PATH; o corepack não pergunta antes de baixar (a pergunta travaria o
   comando, que não tem quem responda). No computador de uma
   pessoa (`conectada`), HOME e PATH continuam os dela.
4. **A máquina conta o que tem** ao ligar (`sistema.programas`: "node 22.11", "pnpm", "python3
   3.11", "sudo apt" ou "apt (root)"…). O prompt do agente diz o sistema, essa lista e como
   instalar o resto, e manda usar `processo_iniciar` para servidor de desenvolvimento e build.
   Só entram no prompt itens com cara de nome de programa (até 30 caracteres, 20 itens). No
   computador de uma pessoa, o prompt pede para instalar só dentro da pasta e perguntar antes de
   mexer no sistema.

## Consequências

- "Clona, instala e sobe" funciona sem a pessoa preparar nada.
- A imagem fica maior (compiladores e Node), em troca de não instalar a cada tarefa.
- Pacotes do sistema instalados por um agente valem para todos da mesma máquina, e somem ao
  recriar o contêiner; o que fica na pasta do agente (projetos, `npm -g`, venvs) continua.
