# 0082. The agent's computer is a working Linux

- Status: accepted
- Date: 2026-12-15

## Context

The machine image had a screen, browser, git and Python, but no Node, npm, compilers or a way to
install system packages. An agent that got "clone this project and bring it up" stopped at
`npm install`, and `npm i -g` failed for lack of permission. The prompt also did not say what the
computer had, so the agent tried blindly or gave up.

## Decision

1. **Docker image** (`apps/maquina/Dockerfile`): Node 22 from the official image (npm, npx and
   corepack with pnpm and yarn), Bun, Python with pip and venv, build-essential, pkg-config, jq,
   ripgrep, zip, ssh and the usual (screen, Chromium, git). The `agente` user has passwordless sudo;
   `--build-arg SUDO_AGENTE=nao` removes it. The container is the isolation boundary: with sudo,
   agents on the same machine can touch each other's folders.
2. **VPS created by broto.chat** and `instalar.sh --dev`: the same packages through apt and the
   official Node 22 (tarball from nodejs.org checked against SHASUMS256), with corepack.
3. **Environment for commands and processes** (`ambienteDoAgente`): on the agent's machine, HOME is
   its folder, `npm i -g` installs into `~/.npm-global`, and `~/.npm-global/bin`, `~/.local/bin` and
   `~/.bun/bin` go on the PATH; corepack does not ask before downloading (the question would hang
   the command, which has nobody to answer). On a person's computer (`conectada`), HOME and PATH
   remain theirs.
4. **The machine reports what it has** on startup (`sistema.programas`: "node 22.11", "pnpm",
   "python3 3.11", "sudo apt" or "apt (root)"...). The agent's prompt states the system, this list
   and how to install the rest, and tells it to use `processo_iniciar` for development servers and
   builds. Only items that look like a program name enter the prompt (up to 30 characters, 20
   items). On a person's computer, the prompt asks to install only inside the folder and to ask
   before touching the system.

## Consequences

- "Clone, install and bring it up" works without the person preparing anything.
- The image gets bigger (compilers and Node), in exchange for not installing on every task.
- System packages installed by one agent apply to everyone on the same machine, and go away when
  the container is recreated; what stays in the agent's folder (projects, `npm -g`, venvs) remains.
