# The agents' machine in a container: a working Linux with a virtual desktop, a browser,
# Node (npm, pnpm, yarn through corepack), Bun, Python and compilers, and the program that
# connects to the broto.chat server (ADR 0082). Build from the repository root:
#   docker build -f apps/maquina/Dockerfile -t broto-maquina .
# Without sudo for the agents (system packages stay as they are):
#   docker build -f apps/maquina/Dockerfile --build-arg SUDO_AGENTE=nao -t broto-maquina .
FROM node:26-bookworm-slim@sha256:4a5807762790d6e489c993634938788d597859e636be4c5219f4f3690119ba2f AS node

FROM oven/bun:1-debian@sha256:5093ee12bc622d7a9bff71ead39a6f248e68d4161646ed6a208daa9464464709
ARG SUDO_AGENTE=sim
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      tigervnc-standalone-server openbox xdotool imagemagick x11-xserver-utils \
      xfwm4 xfce4-panel xfdesktop4 xfce4-settings thunar xfce4-terminal dbus-x11 adwaita-icon-theme gnome-themes-extra elementary-xfce-icon-theme \
      chromium fonts-noto fonts-noto-color-emoji ca-certificates curl wget git openssh-client \
      python3 python3-pip python3-venv python3-dev build-essential pkg-config \
      sudo procps less nano jq ripgrep unzip zip xz-utils file \
    && rm -rf /var/lib/apt/lists/*
# Node from the official image, with npm and corepack (pnpm and yarn on demand)
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
    && ln -s ../lib/node_modules/corepack/dist/corepack.js /usr/local/bin/corepack \
    && corepack enable pnpm yarn \
    && node --version && npm --version
WORKDIR /app
COPY package.json bun.lock ./
COPY packages/tipos packages/tipos
COPY apps/maquina apps/maquina
RUN bun install --filter @broto/maquina --production
# The container is the isolation boundary: with sudo, this machine's agents install system
# packages (apt) and can touch everything inside it, including each other's folders.
RUN useradd -m -s /bin/bash agente && mkdir -p /dados && chown agente /dados \
    && if [ "$SUDO_AGENTE" = sim ]; then \
         echo 'agente ALL=(root) NOPASSWD: ALL' > /etc/sudoers.d/agente && chmod 440 /etc/sudoers.d/agente; \
       fi
USER agente
ENV BROTO_RAIZ=/dados
CMD ["bun", "apps/maquina/src/main.ts"]
