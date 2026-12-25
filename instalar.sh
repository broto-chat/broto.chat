#!/bin/sh
# Installs the broto.chat server on a Linux machine (a VPS, a team server) and keeps it always on.
#
#   curl -fsSL https://raw.githubusercontent.com/broto-chat/broto.chat/main/instalar.sh | sh
#
# Options (after "sh -s --"):
#   --tailscale        only people on your Tailscale network can open it (no open ports, with HTTPS)
#   --dominio D        a domain of yours that points to this server: Caddy takes care of HTTPS
#   --porta N          server port (default 47821)
#   --versao V         a specific version (default: the latest)
#   --canal C          estavel (default) or beta. Beta also gets pre-releases (0.3.0-beta.1);
#                      the channel is kept and the updater follows it. Switch with --atualizar --canal C
#   --sem-tela         do not install the agents' screen and browser (terminal and files only)
#   --inseguro         opens http://IP:port to the internet, without HTTPS (for testing only; password and session travel in the clear)
#   --atualizar        only swaps the program for the new version, keeping the data; if the new one
#                      does not start, it goes back to the previous one on its own
#                      Before swapping, it keeps a copy of the database; if the new one does not start in 60 s, the
#                      program and the database go back to the previous ones.
#   --sem-atualizar    does not install the updater (neither the button nor the overnight run): the version only changes
#                      when you run --atualizar. Where the updater already exists, it is turned off.
#   (the nightly database copy is part of the full install, not of --atualizar; see docs/copia-na-vps.md)
#
# Once installed, a new version shows up on screen with the Update button and installs itself
# overnight: the installer leaves the updater (broto-chat-atualiza) waiting for the server's request.
# Full guide: docs/vps.md. How it works: docs/adr/0058-versao-nova-do-servidor.md.
#
# Without --tailscale or --dominio, the server listens only on 127.0.0.1 (no public port). At the end the
# installer shows the SSH tunnel for the first access. For the team, use --dominio or --tailscale.
set -eu
diz() { printf '\033[1;33m▸\033[0m %s\n' "$*"; }
falha() { printf '\033[1;31m✗\033[0m %s\n' "$*" >&2; exit 1; }
# option that takes a value: "--porta" alone or "--porta --tailscale" stop with a clear message
valor() {
  case "${2:-}" in
    '' | --*) falha "option $1 needs a value" ;;
  esac
}
# port must be a number from 1 to 65535: it goes into the environment, the Caddyfile and tailscale serve
porta_valida() {
  case "$1" in
    '' | *[!0-9]*) falha "invalid port: $1 (use a number from 1 to 65535)" ;;
  esac
  [ "${#1}" -le 5 ] && [ "$1" -ge 1 ] && [ "$1" -le 65535 ] || falha "invalid port: $1 (use a number from 1 to 65535)"
}

# update channel: only estavel or beta (goes into the service environment)
canal_valido() {
  case "$1" in
    estavel | beta) ;;
    *) falha "invalid channel: $1 (use estavel or beta)" ;;
  esac
}

REPO="broto-chat/broto.chat"
PORTA=47821
VERSAO=""
CANAL=""
DOMINIO=""
TAILSCALE=0
SO_ATUALIZA=0
SEM_ATUALIZADOR=0
TELA=1
INSEGURO=0
while [ $# -gt 0 ]; do
  case "$1" in
    --tailscale) TAILSCALE=1; shift ;;
    --dominio) valor "$@"; DOMINIO="$2"; shift 2 ;;
    --porta) valor "$@"; porta_valida "$2"; PORTA="$2"; shift 2 ;;
    --versao) valor "$@"; VERSAO="$2"; shift 2 ;;
    --canal) valor "$@"; canal_valido "$2"; CANAL="$2"; shift 2 ;;
    --atualizar) SO_ATUALIZA=1; shift ;;
    --sem-atualizar) SEM_ATUALIZADOR=1; shift ;;
    --sem-tela) TELA=0; shift ;;
    --inseguro) INSEGURO=1; shift ;;
    *) echo "unknown option: $1" >&2; exit 1 ;;
  esac
done

[ "$(uname -s)" = Linux ] || falha "this installer is for Linux. On Mac and Windows, use the broto.chat app."
SUDO=""
[ "$(id -u)" = 0 ] || SUDO="sudo"
command -v systemctl >/dev/null 2>&1 || falha "systemd is required (Ubuntu, Debian, Fedora…)"
command -v curl >/dev/null 2>&1 || falha "curl is required"

case "$(uname -m)" in
  x86_64 | amd64) ARQ=x64 ;;
  aarch64 | arm64) ARQ=arm64 ;;
  *) falha "unsupported processor: $(uname -m)" ;;
esac

PASTA=/opt/broto-chat
DADOS=/var/lib/broto-chat
AMBIENTE=/etc/broto-chat.env
ANTES="$DADOS/broto.db.antes-da-atualizacao"

# Master secret notice. Never prints the value. The same text shows up in the server Health screen.
aviso_segredo() {
  echo "  Keep BROTO_SECRET outside the server. It is in $AMBIENTE."
  echo "  The vault, tokens and keys only open with it: a database copy without it does not restore the vault."
}

# The SHA-256 sum is mandatory: without the release SHA256SUMS, or without the file line, it does not install.
confere_soma() {
  curl -fsSL "$2" -o "$TMP/SHA256SUMS" 2>/dev/null || falha "could not download the SHA-256 sum ($2). Nothing was changed."
  ESPERADO="$(grep " \*\{0,1\}$3\$" "$TMP/SHA256SUMS" | head -1 | cut -d' ' -f1)"
  [ -n "$ESPERADO" ] || falha "the SHA-256 sum of $3 is not in SHA256SUMS. Nothing was changed."
  RECEBIDO="$(sha256sum "$1" | cut -d' ' -f1)"
  [ "$ESPERADO" = "$RECEBIDO" ] || falha "the downloaded file does not match (SHA-256). Nothing was changed."
}

# Waits for /api/health to answer on the given port, for up to $2 seconds.
espera_saude() {
  i=0
  until curl -fsS "http://127.0.0.1:$1/api/health" >/dev/null 2>&1; do
    i=$((i + 1))
    [ "$i" -lt "$2" ] || return 1
    sleep 1
  done
}

# Update that did not start: restores the previous folder and restarts (#581).
volta_anterior() {
  [ -d "$PASTA.anterior" ] || falha "the new version did not start and there is no previous one to go back to. See: journalctl -u broto-chat -n 50"
  diz "the new version did not start; going back to the previous one"
  $SUDO systemctl stop broto-chat || true
  # the database goes back too: the new version may have migrated the schema and the previous one does not understand it
  if [ -f "$ANTES" ]; then
    $SUDO rm -f "$DADOS/broto.db-wal" "$DADOS/broto.db-shm"
    $SUDO mv -f "$DADOS/broto.db" "$DADOS/broto.db.quebrado" || true
    $SUDO cp "$ANTES" "$DADOS/broto.db"
    $SUDO chown broto:broto "$DADOS/broto.db"
    $SUDO chmod 600 "$DADOS/broto.db"
  fi
  $SUDO rm -rf "$PASTA.quebrada"
  $SUDO mv "$PASTA" "$PASTA.quebrada"
  $SUDO mv "$PASTA.anterior" "$PASTA"
  $SUDO systemctl restart broto-chat
  espera_saude "$1" 60 || falha "not even the previous one started. See: journalctl -u broto-chat -n 50"
  falha "the new version did not start; the previous one is back and running. The new one was left in $PASTA.quebrada for analysis."
}

# True (0) when version $1 is older than $2. Semver: 0.3.0-beta.1 is older than 0.3.0.
versao_menor() {
  [ "$1" != "$2" ] || return 1
  A="${1%%-*}"
  B="${2%%-*}"
  if [ "$A" = "$B" ]; then
    # same core: the pre-release is older than the release
    [ "$1" != "$A" ] && [ "$2" = "$B" ] && return 0
    [ "$1" = "$A" ] && return 1
    [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -1)" = "$1" ]
    return
  fi
  [ "$(printf '%s\n%s\n' "$A" "$B" | sort -V | head -1)" = "$A" ]
}

# Size notice. The numbers come from docs/limites-do-servidor.md. It only warns, never stops the install.
# $1: 1 when the agents' screen is installed.
avisa_tamanho() {
  MEM="$(awk '/^MemTotal:/ { print int($2 / 1024) }' "${MEMINFO:-/proc/meminfo}" 2>/dev/null || true)"
  CPUS="$(nproc 2>/dev/null || true)"
  case "$MEM" in '' | *[!0-9]*) return 0 ;; esac
  case "$CPUS" in '' | *[!0-9]*) CPUS=1 ;; esac
  if [ "$1" = 1 ]; then
    diz "recommended size: 1 agent with screen 2 GB and 2 vCPU, 3 agents 4 GB and 2 vCPU, 10 agents 8 GB and 4 vCPU"
    MINIMO=1800
  else
    diz "recommended size without the agents' screen: 1 GB and 1 vCPU"
    MINIMO=900
  fi
  if [ "$MEM" -lt "$MINIMO" ]; then
    printf '\033[1;31m!\033[0m this machine is small (%s MB of memory, %s vCPU). It may run out of memory: use a bigger one%s.\n' \
      "$MEM" "$CPUS" "$([ "$1" = 1 ] && printf ' or run again with --sem-tela')" >&2
    return 0
  fi
  [ "$1" = 1 ] || return 0
  if [ "$CPUS" -lt 2 ]; then
    printf '\033[1;31m!\033[0m this machine has %s vCPU: the agents\047 screen needs at least 2. It may be slow: use a bigger one or run again with --sem-tela.\n' \
      "$CPUS" >&2
    return 0
  fi
  CABEM=1
  [ "$MEM" -lt 3500 ] || CABEM=3
  if [ "$MEM" -ge 7400 ] && [ "$CPUS" -ge 4 ]; then CABEM=10; fi
  diz "this machine has $MEM MB and $CPUS vCPU: comfortable for up to $CABEM agent(s) with screen at the same time"
}

# The channel is what the person asked for now; else the stored one; else stable.
CANAL_PEDIDO="$CANAL"
[ -n "$CANAL" ] || CANAL="$($SUDO sed -n 's/^CANAL=//p' "$AMBIENTE" 2>/dev/null | tail -1 || true)"
case "$CANAL" in estavel | beta) ;; *) CANAL=estavel ;; esac

# On beta, the version is the newest published release, stable or pre-release (drafts do not show).
if [ -z "$VERSAO" ] && [ "$CANAL" = beta ]; then
  VERSAO="$(curl -fsSL --max-time 20 "https://api.github.com/repos/$REPO/releases?per_page=10" 2>/dev/null |
    grep -o '"tag_name": *"v[0-9][0-9.]*\(-[0-9A-Za-z.]*\)\{0,1\}"' | head -1 | sed 's/.*"v\([^"]*\)"$/\1/' || true)"
  [ -n "$VERSAO" ] || falha "could not find a version on the beta channel. Try again or use --versao."
  diz "beta channel: version $VERSAO"
fi

# --atualizar never installs an older version than the running one (e.g. leaving beta without --versao).
if [ "$SO_ATUALIZA" = 1 ] && [ -n "$VERSAO" ]; then
  PORTA_ATUAL="$($SUDO sed -n 's/^PORT=//p' "$AMBIENTE" 2>/dev/null | tail -1 || true)"
  INSTALADA="$(curl -fsS --max-time 5 "http://127.0.0.1:${PORTA_ATUAL:-$PORTA}/api/health" 2>/dev/null | sed -n 's/.*"versao":"\([0-9A-Za-z.-]*\)".*/\1/p' || true)"
  if [ -n "$INSTALADA" ] && versao_menor "$VERSAO" "$INSTALADA"; then
    falha "version $VERSAO is older than the installed $INSTALADA. Nothing was changed. To go back on purpose, restore a database copy and reinstall."
  fi
fi

if [ -n "$VERSAO" ]; then
  URL="https://github.com/$REPO/releases/download/v$VERSAO/broto-servidor-linux-$ARQ.tar.gz"
else
  URL="https://github.com/$REPO/releases/latest/download/broto-servidor-linux-$ARQ.tar.gz"
fi

[ "$SO_ATUALIZA" = 1 ] || avisa_tamanho "$TELA"

diz "downloading broto.chat ($ARQ)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
curl -fsSL "$URL" -o "$TMP/servidor.tar.gz" || falha "could not download $URL"
confere_soma "$TMP/servidor.tar.gz" "$(dirname "$URL")/SHA256SUMS" "broto-servidor-linux-$ARQ.tar.gz"
mkdir -p "$TMP/novo"
tar -xzf "$TMP/servidor.tar.gz" -C "$TMP/novo"

# the service user: no login, owns only the data
if ! id broto >/dev/null 2>&1; then
  $SUDO useradd --system --home "$DADOS" --shell /usr/sbin/nologin broto
fi
$SUDO mkdir -p "$PASTA" "$DADOS"
$SUDO rm -rf "$PASTA.anterior"
[ -d "$PASTA/web" ] && $SUDO mv "$PASTA" "$PASTA.anterior" && $SUDO mkdir -p "$PASTA"
$SUDO cp -r "$TMP/novo/." "$PASTA/"
$SUDO chmod 755 "$PASTA/broto-servidor" "$PASTA/broto-maquina"
$SUDO chown -R broto:broto "$DADOS"

# ---- updater (ADR 0058): the server leaves the trigger at $DADOS/atualizar.pedido and systemd runs
# this as root. Nothing inside the request is read: it always installs the latest, with SHA-256 checked.
# gh and Node so agents can open PRs and run projects without stopping to install (ADR 0131).
# Each one separately and without blocking the install: what is missing, the agent installs in its own folder.
garante_ferramentas() {
  command -v apt-get >/dev/null 2>&1 || return 0
  for par in gh:gh node:nodejs npm:npm; do
    prog=${par%%:*}
    pacote=${par#*:}
    command -v "$prog" >/dev/null 2>&1 && continue
    diz "installing $prog for the agents"
    DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y -qq "$pacote" >/dev/null 2>&1 ||
      diz "could not install $prog now; the agents install it in their own folder when they need it"
  done
}

# git so agents can clone and push commits from the terminal (ADR 0062); idempotent
garante_git() {
  garante_ferramentas
  command -v git >/dev/null 2>&1 && return 0
  command -v apt-get >/dev/null 2>&1 || return 0
  diz "installing git for the agents"
  DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y -qq git ca-certificates >/dev/null ||
    diz "could not install git now (apt may be busy); the agents stay without git until: apt-get install git"
}

# Turns off the updater for whoever asked for --sem-atualizar (idempotent)
sem_atualizador() {
  $SUDO systemctl disable --now broto-chat-atualiza.path >/dev/null 2>&1 || true
  $SUDO rm -f /etc/systemd/system/broto-chat-atualiza.path /etc/systemd/system/broto-chat-atualiza.service \
    /usr/local/sbin/broto-chat-atualiza
  $SUDO systemctl daemon-reload
}

# Database copy before swapping the version (#463). Uses the previous program: the new one may migrate the database.
# Without a copy it does not swap: restores the previous folder and stops.
copia_antes() {
  [ -f "$DADOS/broto.db" ] && [ -x "$PASTA.anterior/broto-servidor" ] || return 0
  $SUDO rm -f "$ANTES" "$ANTES.parcial"
  if ! $SUDO su -s /bin/sh broto -c "umask 077; DATA_DIR='$DADOS' '$PASTA.anterior/broto-servidor' copia '$ANTES.parcial'" ||
    ! $SUDO mv "$ANTES.parcial" "$ANTES"; then
    $SUDO rm -f "$ANTES.parcial"
    $SUDO rm -rf "$PASTA"
    $SUDO mv "$PASTA.anterior" "$PASTA"
    falha "could not keep the database copy before the swap. Nothing was changed."
  fi
  diz "database copy kept at $ANTES"
}

instala_atualizador() {
  $SUDO tee /usr/local/sbin/broto-chat-atualiza.novo >/dev/null <<'ATUALIZA_SH'
#!/bin/sh
# broto.chat updater (ADR 0058). Trigger: /var/lib/broto-chat/atualizar.pedido, written by the
# server (user broto). The request content is ignored. The output files are born in a root-owned
# folder and only then go to the data folder with mv, which swaps the path and does not follow links.
set -u
DADOS=/var/lib/broto-chat
PEDIDO="$DADOS/atualizar.pedido"
[ -e "$PEDIDO" ] || exit 0
rm -f "$PEDIDO"
if command -v flock >/dev/null 2>&1; then
  exec 9>/run/broto-chat-atualiza.lock
  flock -n 9 || exit 0
fi
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
entrega() {
  chown broto:broto "$TMP/$1" && chmod 644 "$TMP/$1" && mv -f "$TMP/$1" "$DADOS/$1"
}
resultado() {
  ERRO="$(printf '%s' "$3" | tr -d '\033' | sed 's/\[[0-9;]*m//g; s/^ *//' | tr -d '"\\' | tr -d '\000-\037' | cut -c1-280)"
  if [ -n "$ERRO" ]; then ERRO="\"$ERRO\""; else ERRO=null; fi
  printf '{"ok":%s,"versao":"%s","erro":%s,"em":%s}\n' "$1" "$2" "$ERRO" "$(date +%s)" >"$TMP/atualizar.resultado"
  entrega atualizar.resultado
}
if ! curl -fsSL --max-time 120 https://raw.githubusercontent.com/broto-chat/broto.chat/main/instalar.sh -o "$TMP/instalar.sh"; then
  resultado false "" "could not download the installer"
  exit 0
fi
if sh "$TMP/instalar.sh" --atualizar >"$TMP/atualizar.log" 2>&1; then
  PORTA="$(sed -n 's/^PORT=//p' /etc/broto-chat.env | tail -1)"
  V="$(curl -fsS --max-time 5 "http://127.0.0.1:${PORTA:-47821}/api/health" | sed -n 's/.*"versao":"\([0-9A-Za-z.-]*\)".*/\1/p')"
  resultado true "$V" ""
else
  resultado false "" "$(grep '✗' "$TMP/atualizar.log" | tail -1 | sed 's/^.*✗ *//')"
fi
entrega atualizar.log
ATUALIZA_SH
  $SUDO chmod 755 /usr/local/sbin/broto-chat-atualiza.novo
  # mv swaps the whole file: an updater running right now keeps reading the old one
  $SUDO mv -f /usr/local/sbin/broto-chat-atualiza.novo /usr/local/sbin/broto-chat-atualiza
  $SUDO tee /etc/systemd/system/broto-chat-atualiza.service >/dev/null <<EOF
[Unit]
Description=broto.chat, update requested by the server

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/broto-chat-atualiza
TimeoutStartSec=15min
EOF
  $SUDO tee /etc/systemd/system/broto-chat-atualiza.path >/dev/null <<EOF
[Unit]
Description=broto.chat, waits for the update request

[Path]
PathExists=$DADOS/atualizar.pedido
Unit=broto-chat-atualiza.service

[Install]
WantedBy=paths.target
EOF
  $SUDO systemctl daemon-reload
  $SUDO systemctl enable --now broto-chat-atualiza.path >/dev/null
  # servers installed before the updater now learn they are a VPS
  $SUDO grep -q '^BROTO_INSTALACAO=' "$AMBIENTE" 2>/dev/null || echo 'BROTO_INSTALACAO=vps' | $SUDO tee -a "$AMBIENTE" >/dev/null
}

if [ "$SO_ATUALIZA" = 1 ]; then
  # channel requested with --atualizar: replaces the CANAL= line of the environment (or creates it)
  if [ -n "$CANAL_PEDIDO" ] && [ -f "$AMBIENTE" ]; then
    $SUDO sed -i '/^CANAL=/d' "$AMBIENTE"
    echo "CANAL=$CANAL_PEDIDO" | $SUDO tee -a "$AMBIENTE" >/dev/null
  fi
  # the real port is the installed service one, not the default
  PORTA_SERVICO="$($SUDO sed -n 's/^PORT=//p' "$AMBIENTE" 2>/dev/null | tail -1 || true)"
  [ -n "$PORTA_SERVICO" ] || PORTA_SERVICO="$PORTA"
  copia_antes
  if [ "$SEM_ATUALIZADOR" = 1 ]; then sem_atualizador; else instala_atualizador; fi
  garante_git
  $SUDO systemctl restart broto-chat
  diz "waiting for the new version to start"
  espera_saude "$PORTA_SERVICO" 60 || volta_anterior "$PORTA_SERVICO"
  diz "updated. The data stays in $DADOS."
  exit 0
fi

# ---- the agents' screen: virtual desktop and browser (the "on this server" machines)

if [ "$TELA" = 1 ] && command -v apt-get >/dev/null 2>&1; then
  diz "installing the agents' screen and browser"
  export DEBIAN_FRONTEND=noninteractive
  $SUDO apt-get update -qq
  $SUDO apt-get install -y -qq --no-install-recommends tigervnc-standalone-server openbox xdotool imagemagick x11-xserver-utils fonts-noto-core fonts-noto-color-emoji xfwm4 xfce4-panel xfdesktop4 xfce4-settings thunar xfce4-terminal dbus-x11 adwaita-icon-theme gnome-themes-extra elementary-xfce-icon-theme >/dev/null
  if ! command -v google-chrome >/dev/null 2>&1 && ! command -v chromium >/dev/null 2>&1; then
    if [ "$(dpkg --print-architecture)" = amd64 ]; then
      curl -fsSL -o "$TMP/chrome.deb" https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
      $SUDO apt-get install -y -qq "$TMP/chrome.deb" >/dev/null
    else
      $SUDO apt-get install -y -qq chromium >/dev/null
    fi
  fi
fi

# ---- how people get in

HOST=127.0.0.1
if [ "$TAILSCALE" = 1 ]; then
  if ! command -v tailscale >/dev/null 2>&1; then
    diz "installing Tailscale"
    curl -fsSL https://raw.githubusercontent.com/tailscale/tailscale/0d1977ca509a6d73b792a5a083b427fe9c505369/scripts/installer.sh | $SUDO sh
  fi
  if ! $SUDO tailscale status >/dev/null 2>&1; then
    diz "sign in to your Tailscale account with the link below"
    $SUDO tailscale up
  fi
  NOME="$($SUDO tailscale status --json | sed -n 's/.*"DNSName": *"\([^"]*\)\.".*/\1/p' | head -1)"
  [ -n "$NOME" ] || falha "could not find this server's name on Tailscale"
  PUBLICO="https://$NOME"
elif [ -n "$DOMINIO" ]; then
  if ! command -v caddy >/dev/null 2>&1; then
    diz "installing Caddy (automatic HTTPS)"
    if command -v apt-get >/dev/null 2>&1; then
      $SUDO apt-get install -y -qq debian-keyring debian-archive-keyring apt-transport-https gnupg >/dev/null
      curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | $SUDO gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
      curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | $SUDO tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
      $SUDO apt-get update -qq && $SUDO apt-get install -y -qq caddy >/dev/null
    elif command -v dnf >/dev/null 2>&1; then
      $SUDO dnf install -y -q caddy
    else
      falha "install Caddy (https://caddyserver.com/docs/install) and run again"
    fi
  fi
  printf '%s {\n\treverse_proxy 127.0.0.1:%s\n}\n' "$DOMINIO" "$PORTA" | $SUDO tee /etc/caddy/Caddyfile >/dev/null
  $SUDO systemctl enable --now caddy >/dev/null 2>&1 || true
  $SUDO systemctl reload caddy
  PUBLICO="https://$DOMINIO"
elif [ "$INSEGURO" = 1 ]; then
  HOST=0.0.0.0
  printf '\033[1;31m!\033[0m --inseguro: port %s is open to the internet, without HTTPS. Password and session travel unprotected.\n' "$PORTA" >&2
  IP="$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | cut -d' ' -f1)"
  PUBLICO="http://$IP:$PORTA"
else
  # safe default: only this machine sees it; access comes through an SSH tunnel
  PUBLICO="http://127.0.0.1:$PORTA"
  if [ -f "$AMBIENTE" ] && $SUDO grep -q '^HOST=0.0.0.0' "$AMBIENTE"; then
    diz "warning: this server was open to the internet and now listens only on 127.0.0.1. To keep it open, run with --inseguro; for the team, use --dominio or --tailscale."
  fi
fi

# ---- environment and service (the master secret is born once and stays)

SEGREDO=""
[ -f "$AMBIENTE" ] && SEGREDO="$($SUDO sed -n 's/^BROTO_SECRET=//p' "$AMBIENTE")"
[ -n "$SEGREDO" ] || SEGREDO="$(head -c 32 /dev/urandom | base64 | tr -d '/+=\n' | head -c 43)"
# metrics token (#458): born once and stays, like the master secret
METRICAS=""
[ -f "$AMBIENTE" ] && METRICAS="$($SUDO sed -n 's/^METRICAS_TOKEN=//p' "$AMBIENTE" | tail -1)"
[ -n "$METRICAS" ] || METRICAS="$(head -c 48 /dev/urandom | base64 | tr -d '/+=\n' | head -c 48)"
$SUDO sh -c 'umask 077; cat > "$1"' _ "$AMBIENTE" <<EOF
NODE_ENV=production
PORT=$PORTA
HOST=$HOST
PUBLIC_URL=$PUBLICO
DATA_DIR=$DADOS
WEB_DIR=$PASTA/web
MAQUINA_BIN=$PASTA/broto-maquina
BROTO_SECRET=$SEGREDO
LOG_FORMATO=json
METRICAS_TOKEN=$METRICAS
BROTO_INSTALACAO=vps
CANAL=$CANAL
EOF
$SUDO chmod 600 "$AMBIENTE"

$SUDO tee /etc/systemd/system/broto-chat.service >/dev/null <<EOF
[Unit]
Description=broto.chat
After=network-online.target
Wants=network-online.target

[Service]
User=broto
EnvironmentFile=$AMBIENTE
ExecStart=$PASTA/broto-servidor
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=full
ReadWritePaths=$DADOS

[Install]
WantedBy=multi-user.target
EOF
$SUDO systemctl daemon-reload
$SUDO systemctl enable --now broto-chat >/dev/null
if [ "$SEM_ATUALIZADOR" = 1 ]; then sem_atualizador; else instala_atualizador; fi
garante_git
$SUDO systemctl restart broto-chat

# ---- server protection (#458): never locks the person out. SSH goes in first, no existing
# rule is deleted and, if there are rules, it only touches them if the person says yes.

# SSH ports: the sshd one (config), the ones sshd really listens on (ssh.socket may differ from
# the config) and the current session one. Falls back to 22 if nothing can be read.
portas_ssh() {
  P="$($SUDO sshd -T 2>/dev/null | sed -n 's/^port //p' | sort -u | tr '\n' ' ')"
  P="$P $(ss -tlnpH 2>/dev/null | grep sshd | awk '{print $4}' | sed 's/.*://' | sort -u | tr '\n' ' ')"
  [ -n "${SSH_CONNECTION:-}" ] && P="$P ${SSH_CONNECTION##* }"
  P="$(echo "$P" | tr ' ' '\n' | grep -E '^[0-9]+$' | sort -un | tr '\n' ' ')"
  [ -n "$P" ] || P=22
  echo "$P"
}

# ports listening outside the computer itself (and the Tailscale network), besides SSH and the ones the
# installer opens. $1 = ports opened by the installer
escutas_publicas() {
  EXCETO=" $(portas_ssh) $1 "
  ss -tlnH 2>/dev/null | awk '{print $4}' | grep -Ev '^(127\.|\[::1\]|100\.|\[fd7a:)' | sed 's/.*://' | sort -un |
    while read -r p; do
      case "$EXCETO" in *" $p "*) ;; *) printf '%s ' "$p" ;; esac
    done
}

# asks y/N on the terminal (the script comes through a pipe, so it reads from /dev/tty); without a terminal, the answer is no.
# The terminal test runs in a subshell: in dash, a redirect that fails on a special
# builtin (:) ends the whole shell.
confirma() {
  if (exec </dev/tty) 2>/dev/null; then
    printf '%s [y/N] ' "$1" >/dev/tty
    read -r R </dev/tty 2>/dev/null || R=n
    case "$R" in y | Y | yes | Yes) return 0 ;; esac
  fi
  return 1
}

# $1 = ports open besides SSH, separated by spaces (empty = SSH only)
protege_servidor() {
  if ! command -v ufw >/dev/null 2>&1; then
    diz "this server does not have ufw: I did not touch the ports. If you use another firewall, leave only SSH${1:+ and ports $1} open."
    return 0
  fi
  # rules already registered, even with ufw turned off
  REGRAS="$($SUDO ufw show added 2>/dev/null | grep -c '^ufw ' || true)"
  ESCUTAS="$(escutas_publicas "$1")"
  JA_ATIVO=0
  if [ "$REGRAS" -gt 0 ]; then
    confirma "ufw already has rules. May I just add SSH${1:+ and ports $1} (none of your rules is deleted)?" || {
      diz "I did not touch your ufw rules. Check that only SSH${1:+ and ports $1} stay open."
      return 0
    }
    JA_ATIVO=1
  elif [ -n "$ESCUTAS" ]; then
    confirma "other services are listening on the network (ports: ${ESCUTAS% }). Turning on the firewall will block them. Turn it on anyway?" || {
      diz "I did not turn on ufw: there are services on the network (ports: ${ESCUTAS% }). Allow what you need and run again, or turn on the firewall yourself."
      return 0
    }
  fi
  for p in $(portas_ssh) $1; do
    $SUDO ufw allow "$p/tcp" >/dev/null
  done
  # Tailscale: the team traffic comes in through the tailscale0 interface
  [ "${TAILSCALE:-0}" = 1 ] && $SUDO ufw allow in on tailscale0 >/dev/null
  if [ "$JA_ATIVO" = 0 ]; then
    $SUDO ufw default deny incoming >/dev/null
    $SUDO ufw default allow outgoing >/dev/null
  fi
  $SUDO ufw --force enable >/dev/null
  diz "ufw on: only SSH${1:+ and ports $1} open"
  if command -v docker >/dev/null 2>&1; then
    diz "warning: Docker publishes ports outside ufw. Check what is exposed with 'docker ps'."
  fi
}

# security fixes installed on their own (Debian and Ubuntu), without automatic reboot.
# Optional: if it fails (apt busy), the installer carries on.
atualizacoes_automaticas() {
  command -v apt-get >/dev/null 2>&1 || return 0
  diz "turning on automatic security updates"
  if {
    $SUDO apt-get update -qq >/dev/null &&
      DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y -qq unattended-upgrades >/dev/null &&
      printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' | $SUDO tee /etc/apt/apt.conf.d/20auto-upgrades >/dev/null &&
      printf 'Unattended-Upgrade::Automatic-Reboot "false";\n' | $SUDO tee /etc/apt/apt.conf.d/52broto-sem-reinicio >/dev/null
  }; then :; else
    diz "could not turn on automatic updates (apt may be busy). The rest is ready; try later: apt-get install unattended-upgrades"
  fi
}

# recommendation only: switching SSH login to keys is the person's decision
recomenda_ssh() {
  echo "  SSH: log in with a key and turn off the password (PasswordAuthentication no, in /etc/ssh/sshd_config)."
  echo "  Only do this after testing the key login in another window. The installer does not touch SSH."
}

# ---- nightly copy (#456): VACUUM INTO every night, the 14 newest stay in $DADOS/copias

$SUDO mkdir -p "$DADOS/copias"
$SUDO chown broto:broto "$DADOS/copias"
$SUDO chmod 700 "$DADOS/copias"
$SUDO tee /usr/local/sbin/broto-copia >/dev/null <<'COPIA_SH'
#!/bin/sh
# broto.chat nightly copy. Optional settings in /etc/broto-chat-copia.env (docs/copia-na-vps.md).
set -eu
DADOS="${DATA_DIR:-/var/lib/broto-chat}"
BIN="${BROTO_BIN:-/opt/broto-chat/broto-servidor}"
PASTA="${COPIAS_DIR:-$DADOS/copias}"
MANTER="${COPIAS_MANTER:-14}"
umask 077
mkdir -p "$PASTA"
NOME="broto-$(date -u +%Y-%m-%d_%H-%M-%S).db"
CIFRADA="$PASTA/$NOME.cifrada.tmp"
# cleans up before starting: if the copy or the encryption fails, no .parcial or .tmp is left
trap 'rm -f "$PASTA/$NOME.parcial" "$CIFRADA"' EXIT
"$BIN" copia "$PASTA/$NOME.parcial"
mv "$PASTA/$NOME.parcial" "$PASTA/$NOME"
# keeps only the newest (the date is in the name, so name order is time order)
ls -1 "$PASTA" | grep '^broto-.*\.db$' | sort -r | tail -n +"$((MANTER + 1))" | while read -r velha; do
  rm -f "$PASTA/$velha"
done
echo "copy ready: $PASTA/$NOME"

# optional upload offsite, always encrypted (AES-256, password in COPIA_FORA_SENHA_ARQUIVO)
[ -n "${COPIA_FORA_PASTA:-}${COPIA_FORA_S3:-}" ] || exit 0
[ -r "${COPIA_FORA_SENHA_ARQUIVO:-}" ] || { echo "COPIA_FORA_SENHA_ARQUIVO does not exist or cannot be read: I will not send without encrypting" >&2; exit 1; }
command -v openssl >/dev/null 2>&1 || { echo "openssl is required to encrypt" >&2; exit 1; }
openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -in "$PASTA/$NOME" -out "$CIFRADA" -pass "file:$COPIA_FORA_SENHA_ARQUIVO"
if [ -n "${COPIA_FORA_PASTA:-}" ]; then
  mkdir -p "$COPIA_FORA_PASTA"
  cp "$CIFRADA" "$COPIA_FORA_PASTA/$NOME.enc"
  ls -1 "$COPIA_FORA_PASTA" | grep '^broto-.*\.db\.enc$' | sort -r | tail -n +"$((MANTER + 1))" | while read -r velha; do
    rm -f "$COPIA_FORA_PASTA/$velha"
  done
fi
if [ -n "${COPIA_FORA_S3:-}" ]; then
  command -v aws >/dev/null 2>&1 || { echo "COPIA_FORA_S3 needs the aws cli (any compatible S3 works, with COPIA_FORA_ENDPOINT)" >&2; exit 1; }
  aws s3 cp --only-show-errors ${COPIA_FORA_ENDPOINT:+--endpoint-url "$COPIA_FORA_ENDPOINT"} "$CIFRADA" "${COPIA_FORA_S3%/}/$NOME.enc"
fi
echo "encrypted copy sent offsite"
COPIA_SH
$SUDO chmod 755 /usr/local/sbin/broto-copia

$SUDO tee /etc/systemd/system/broto-chat-copia.service >/dev/null <<EOF
[Unit]
Description=broto.chat, nightly database copy

[Service]
Type=oneshot
User=broto
Environment=DATA_DIR=$DADOS
EnvironmentFile=-/etc/broto-chat-copia.env
Environment=BROTO_BIN=$PASTA/broto-servidor
ExecStart=/usr/local/sbin/broto-copia
NoNewPrivileges=true
ProtectSystem=full
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$DADOS
EOF
$SUDO tee /etc/systemd/system/broto-chat-copia.timer >/dev/null <<EOF
[Unit]
Description=broto.chat, database copy every night

[Timer]
OnCalendar=*-*-* 03:30:00
RandomizedDelaySec=10min
Persistent=true

[Install]
WantedBy=timers.target
EOF
$SUDO systemctl daemon-reload
$SUDO systemctl enable --now broto-chat-copia.timer >/dev/null

if [ "$TAILSCALE" = 1 ]; then
  $SUDO tailscale serve --bg --https=443 "http://127.0.0.1:$PORTA" >/dev/null
fi

# ports besides SSH: 80 and 443 with a domain, the server one only with --inseguro, none with Tailscale
ABRIR=""
[ -n "$DOMINIO" ] && [ "$TAILSCALE" = 0 ] && ABRIR="80 443"
[ "$INSEGURO" = 1 ] && [ "$TAILSCALE" = 0 ] && [ -z "$DOMINIO" ] && ABRIR="$PORTA"
protege_servidor "$ABRIR"
atualizacoes_automaticas

diz "waiting for it to start"
espera_saude "$PORTA" 60 || falha "it did not start. See: journalctl -u broto-chat -n 50"

printf '\n\033[1;32m✓ broto.chat ready at\033[0m  %s\n\n' "$PUBLICO"
if [ "$HOST" = 127.0.0.1 ] && [ -z "$DOMINIO" ] && [ "$TAILSCALE" = 0 ]; then
  SSH_HOST="$(hostname -I 2>/dev/null | cut -d' ' -f1)"
  echo "  No port was opened. For the first access, on YOUR computer, run:"
  echo ""
  echo "    ssh -L $PORTA:127.0.0.1:$PORTA your-user@${SSH_HOST:-SERVER-IP}"
  echo ""
  echo "  and open http://127.0.0.1:$PORTA in the browser (or in the app, under \"On a server\")."
  echo "  For the team to get in without a tunnel, run again with --dominio your.domain.com or --tailscale."
else
  echo "  Open this address in the broto.chat app (under \"On a server\") or in the browser."
fi
echo "  Database copy every night in $DADOS/copias (the 14 newest). Restore: docs/copia-na-vps.md."
echo "  The data lives in $DADOS. A new version shows up on screen with the Update button and installs itself overnight."
echo "  JSON logs (LOG_FORMATO=json) and the metrics METRICAS_TOKEN are in $AMBIENTE."
recomenda_ssh
aviso_segredo
[ "$HOST" = 0.0.0.0 ] && echo "  No HTTPS (--inseguro). For the team, use --dominio your.domain.com or --tailscale."
exit 0
