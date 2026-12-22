#!/bin/sh
# Instala o servidor do broto.chat num Linux (uma VPS, um servidor do time) e deixa ligado sempre.
#
#   curl -fsSL https://raw.githubusercontent.com/broto-chat/broto-chat/main/instalar.sh | sh
#
# Opções (depois de "sh -s --"):
#   --tailscale        só quem está na sua rede do Tailscale abre (sem abrir portas, com HTTPS)
#   --dominio D        um domínio seu que aponta para este servidor: o Caddy cuida do HTTPS
#   --porta N          porta do servidor (padrão 47821)
#   --versao V         uma versão específica (padrão: a mais nova)
#   --canal C          estavel (padrão) ou beta. No beta entram também os pré-lançamentos (0.3.0-beta.1);
#                      o canal fica guardado e o atualizador segue nele. Pode trocar com --atualizar --canal C
#   --sem-tela         não instala a tela e o navegador dos agentes (só terminal e arquivos)
#   --inseguro         abre http://IP:porta para a internet, sem HTTPS (só para teste; senha e sessão passam abertas)
#   --atualizar        só troca o programa pela versão nova, mantendo os dados; se a nova
#                      não ligar, volta sozinho para a anterior
#                      Antes de trocar, guarda uma cópia do banco; se a nova não ligar em 60 s, o
#                      programa e o banco voltam para os de antes.
#   --sem-atualizar    não instala o atualizador (nem o botão, nem a madrugada): a versão só muda
#                      quando você rodar --atualizar. Em quem já tem o atualizador, ele é desligado.
#   (a cópia noturna do banco entra na instalação completa, não no --atualizar; ver docs/copia-na-vps.md)
#
# Depois de instalado, versão nova aparece na tela com o botão Atualizar e entra sozinha de
# madrugada: o instalador deixa o atualizador (broto-chat-atualiza) esperando o pedido do servidor.
# Guia completo: docs/vps.md. Como funciona: docs/adr/0058-versao-nova-do-servidor.md.
#
# Sem --tailscale nem --dominio, o servidor escuta só em 127.0.0.1 (nenhuma porta pública). No fim o
# instalador mostra o túnel SSH para o primeiro acesso. Para o time, use --dominio ou --tailscale.
set -eu
diz() { printf '\033[1;33m▸\033[0m %s\n' "$*"; }
falha() { printf '\033[1;31m✗\033[0m %s\n' "$*" >&2; exit 1; }
# opção que pede valor: "--porta" sozinho ou "--porta --tailscale" param com mensagem clara
valor() {
  case "${2:-}" in
    '' | --*) falha "a opção $1 precisa de um valor" ;;
  esac
}
# porta só número de 1 a 65535: ela vai para o ambiente, o Caddyfile e o tailscale serve
porta_valida() {
  case "$1" in
    '' | *[!0-9]*) falha "porta inválida: $1 (use um número de 1 a 65535)" ;;
  esac
  [ "${#1}" -le 5 ] && [ "$1" -ge 1 ] && [ "$1" -le 65535 ] || falha "porta inválida: $1 (use um número de 1 a 65535)"
}

# canal de atualização: só estavel ou beta (vai para o ambiente do serviço)
canal_valido() {
  case "$1" in
    estavel | beta) ;;
    *) falha "canal inválido: $1 (use estavel ou beta)" ;;
  esac
}

REPO="broto-chat/broto-chat"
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
    *) echo "opção desconhecida: $1" >&2; exit 1 ;;
  esac
done

[ "$(uname -s)" = Linux ] || falha "este instalador é para Linux. No Mac e no Windows, use o app do broto.chat."
SUDO=""
[ "$(id -u)" = 0 ] || SUDO="sudo"
command -v systemctl >/dev/null 2>&1 || falha "precisa do systemd (Ubuntu, Debian, Fedora…)"
command -v curl >/dev/null 2>&1 || falha "precisa do curl"

case "$(uname -m)" in
  x86_64 | amd64) ARQ=x64 ;;
  aarch64 | arm64) ARQ=arm64 ;;
  *) falha "processador não suportado: $(uname -m)" ;;
esac

PASTA=/opt/broto-chat
DADOS=/var/lib/broto-chat
AMBIENTE=/etc/broto-chat.env
ANTES="$DADOS/broto.db.antes-da-atualizacao"

# Aviso do segredo-mestre. Nunca imprime o valor. O mesmo texto aparece na Saúde do servidor.
aviso_segredo() {
  echo "  Guarde o BROTO_SECRET fora do servidor. Ele está em $AMBIENTE."
  echo "  Cofre, tokens e chaves só abrem com ele: uma cópia do banco sem ele não restaura o cofre."
}

# A soma SHA-256 é obrigatória: sem o SHA256SUMS da release, ou sem a linha do arquivo, não instala.
confere_soma() {
  curl -fsSL "$2" -o "$TMP/SHA256SUMS" 2>/dev/null || falha "não deu para baixar a soma SHA-256 ($2). Nada foi trocado."
  ESPERADO="$(grep " \*\{0,1\}$3\$" "$TMP/SHA256SUMS" | head -1 | cut -d' ' -f1)"
  [ -n "$ESPERADO" ] || falha "a soma SHA-256 de $3 não está no SHA256SUMS. Nada foi trocado."
  RECEBIDO="$(sha256sum "$1" | cut -d' ' -f1)"
  [ "$ESPERADO" = "$RECEBIDO" ] || falha "o arquivo baixado não confere (SHA-256). Nada foi trocado."
}

# Espera o /api/health responder na porta dada, por até $2 segundos.
espera_saude() {
  i=0
  until curl -fsS "http://127.0.0.1:$1/api/health" >/dev/null 2>&1; do
    i=$((i + 1))
    [ "$i" -lt "$2" ] || return 1
    sleep 1
  done
}

# Atualização que não ligou: devolve a pasta anterior e religa (#581).
volta_anterior() {
  [ -d "$PASTA.anterior" ] || falha "a versão nova não ligou e não há anterior para voltar. Veja: journalctl -u broto-chat -n 50"
  diz "a versão nova não ligou; voltando para a anterior"
  $SUDO systemctl stop broto-chat || true
  # o banco volta junto: a versão nova pode ter migrado o esquema e a anterior não o entende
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
  espera_saude "$1" 60 || falha "nem a anterior ligou. Veja: journalctl -u broto-chat -n 50"
  falha "a versão nova não ligou; a anterior voltou e está no ar. A nova ficou em $PASTA.quebrada para análise."
}

# O canal vale o que a pessoa pediu agora; sem pedido, o que já estava guardado; sem nada, estável.
CANAL_PEDIDO="$CANAL"
[ -n "$CANAL" ] || CANAL="$($SUDO sed -n 's/^CANAL=//p' "$AMBIENTE" 2>/dev/null | tail -1 || true)"
case "$CANAL" in estavel | beta) ;; *) CANAL=estavel ;; esac

# No beta, a versão é a release mais nova publicada, estável ou pré-lançamento (rascunho não aparece).
if [ -z "$VERSAO" ] && [ "$CANAL" = beta ]; then
  VERSAO="$(curl -fsS --max-time 20 "https://api.github.com/repos/$REPO/releases?per_page=10" 2>/dev/null |
    grep -o '"tag_name": *"v[0-9][0-9.]*\(-[0-9A-Za-z.]*\)\{0,1\}"' | head -1 | sed 's/.*"v\([^"]*\)"$/\1/' || true)"
  [ -n "$VERSAO" ] || falha "não achei uma versão no canal beta. Tente de novo ou use --versao."
  diz "canal beta: versão $VERSAO"
fi

if [ -n "$VERSAO" ]; then
  URL="https://github.com/$REPO/releases/download/v$VERSAO/broto-servidor-linux-$ARQ.tar.gz"
else
  URL="https://github.com/$REPO/releases/latest/download/broto-servidor-linux-$ARQ.tar.gz"
fi

diz "baixando o broto.chat ($ARQ)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
curl -fsSL "$URL" -o "$TMP/servidor.tar.gz" || falha "não deu para baixar $URL"
confere_soma "$TMP/servidor.tar.gz" "$(dirname "$URL")/SHA256SUMS" "broto-servidor-linux-$ARQ.tar.gz"
mkdir -p "$TMP/novo"
tar -xzf "$TMP/servidor.tar.gz" -C "$TMP/novo"

# o usuário do serviço: sem login, dono só dos dados
if ! id broto >/dev/null 2>&1; then
  $SUDO useradd --system --home "$DADOS" --shell /usr/sbin/nologin broto
fi
$SUDO mkdir -p "$PASTA" "$DADOS"
$SUDO rm -rf "$PASTA.anterior"
[ -d "$PASTA/web" ] && $SUDO mv "$PASTA" "$PASTA.anterior" && $SUDO mkdir -p "$PASTA"
$SUDO cp -r "$TMP/novo/." "$PASTA/"
$SUDO chmod 755 "$PASTA/broto-servidor" "$PASTA/broto-maquina"
$SUDO chown -R broto:broto "$DADOS"

# ---- atualizador (ADR 0058): o servidor deixa o gatilho em $DADOS/atualizar.pedido e o systemd roda
# isto como root. Nada de dentro do pedido é lido: instala sempre a mais nova, com o SHA-256 conferido.
# gh e Node para os agentes abrirem PR e rodarem os projetos sem parar para instalar (ADR 0131).
# Cada um à parte e sem travar a instalação: o que faltar, o agente instala na própria pasta.
garante_ferramentas() {
  command -v apt-get >/dev/null 2>&1 || return 0
  for par in gh:gh node:nodejs npm:npm; do
    prog=${par%%:*}
    pacote=${par#*:}
    command -v "$prog" >/dev/null 2>&1 && continue
    diz "instalando o $prog para os agentes"
    DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y -qq "$pacote" >/dev/null 2>&1 ||
      diz "não consegui instalar o $prog agora; os agentes instalam na própria pasta quando precisarem"
  done
}

# git para os agentes clonarem e mandarem commits pelo terminal (ADR 0062); idempotente
garante_git() {
  garante_ferramentas
  command -v git >/dev/null 2>&1 && return 0
  command -v apt-get >/dev/null 2>&1 || return 0
  diz "instalando o git para os agentes"
  DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y -qq git ca-certificates >/dev/null ||
    diz "não consegui instalar o git agora (o apt pode estar ocupado); os agentes ficam sem git até: apt-get install git"
}

# Desliga o atualizador de quem pediu --sem-atualizar (idempotente)
sem_atualizador() {
  $SUDO systemctl disable --now broto-chat-atualiza.path >/dev/null 2>&1 || true
  $SUDO rm -f /etc/systemd/system/broto-chat-atualiza.path /etc/systemd/system/broto-chat-atualiza.service \
    /usr/local/sbin/broto-chat-atualiza
  $SUDO systemctl daemon-reload
}

# Cópia do banco antes de trocar a versão (#463). Usa o programa de antes: o novo pode migrar o banco.
# Sem cópia não troca: devolve a pasta anterior e para.
copia_antes() {
  [ -f "$DADOS/broto.db" ] && [ -x "$PASTA.anterior/broto-servidor" ] || return 0
  $SUDO rm -f "$ANTES" "$ANTES.parcial"
  if ! $SUDO su -s /bin/sh broto -c "umask 077; DATA_DIR='$DADOS' '$PASTA.anterior/broto-servidor' copia '$ANTES.parcial'" ||
    ! $SUDO mv "$ANTES.parcial" "$ANTES"; then
    $SUDO rm -f "$ANTES.parcial"
    $SUDO rm -rf "$PASTA"
    $SUDO mv "$PASTA.anterior" "$PASTA"
    falha "não deu para guardar a cópia do banco antes da troca. Nada foi trocado."
  fi
  diz "cópia do banco guardada em $ANTES"
}

instala_atualizador() {
  $SUDO tee /usr/local/sbin/broto-chat-atualiza.novo >/dev/null <<'ATUALIZA_SH'
#!/bin/sh
# Atualizador do broto.chat (ADR 0058). Gatilho: /var/lib/broto-chat/atualizar.pedido, escrito pelo
# servidor (usuário broto). O conteúdo do pedido é ignorado. Os arquivos de saída nascem numa pasta
# do root e só então vão para a pasta de dados com mv, que troca o caminho e não segue link.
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
if ! curl -fsSL --max-time 120 https://raw.githubusercontent.com/broto-chat/broto-chat/main/instalar.sh -o "$TMP/instalar.sh"; then
  resultado false "" "não deu para baixar o instalador"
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
  # mv troca o arquivo inteiro: um atualizador rodando agora continua lendo o antigo
  $SUDO mv -f /usr/local/sbin/broto-chat-atualiza.novo /usr/local/sbin/broto-chat-atualiza
  $SUDO tee /etc/systemd/system/broto-chat-atualiza.service >/dev/null <<EOF
[Unit]
Description=broto.chat, atualização pedida pelo servidor

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/broto-chat-atualiza
TimeoutStartSec=15min
EOF
  $SUDO tee /etc/systemd/system/broto-chat-atualiza.path >/dev/null <<EOF
[Unit]
Description=broto.chat, espera o pedido de atualização

[Path]
PathExists=$DADOS/atualizar.pedido
Unit=broto-chat-atualiza.service

[Install]
WantedBy=paths.target
EOF
  $SUDO systemctl daemon-reload
  $SUDO systemctl enable --now broto-chat-atualiza.path >/dev/null
  # servidores instalados antes do atualizador passam a saber que são VPS
  $SUDO grep -q '^BROTO_INSTALACAO=' "$AMBIENTE" 2>/dev/null || echo 'BROTO_INSTALACAO=vps' | $SUDO tee -a "$AMBIENTE" >/dev/null
}

if [ "$SO_ATUALIZA" = 1 ]; then
  # canal pedido com --atualizar: troca a linha CANAL= do ambiente (ou a cria)
  if [ -n "$CANAL_PEDIDO" ] && [ -f "$AMBIENTE" ]; then
    $SUDO sed -i '/^CANAL=/d' "$AMBIENTE"
    echo "CANAL=$CANAL_PEDIDO" | $SUDO tee -a "$AMBIENTE" >/dev/null
  fi
  # a porta de verdade é a do serviço instalado, não o padrão
  PORTA_SERVICO="$($SUDO sed -n 's/^PORT=//p' "$AMBIENTE" 2>/dev/null | tail -1 || true)"
  [ -n "$PORTA_SERVICO" ] || PORTA_SERVICO="$PORTA"
  copia_antes
  if [ "$SEM_ATUALIZADOR" = 1 ]; then sem_atualizador; else instala_atualizador; fi
  garante_git
  $SUDO systemctl restart broto-chat
  diz "esperando a versão nova ligar"
  espera_saude "$PORTA_SERVICO" 60 || volta_anterior "$PORTA_SERVICO"
  diz "atualizado. Os dados continuam em $DADOS."
  exit 0
fi

# ---- a tela dos agentes: área de trabalho virtual e navegador (as máquinas "neste servidor")

if [ "$TELA" = 1 ] && command -v apt-get >/dev/null 2>&1; then
  diz "instalando a tela e o navegador dos agentes"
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

# ---- por onde entra

HOST=127.0.0.1
if [ "$TAILSCALE" = 1 ]; then
  if ! command -v tailscale >/dev/null 2>&1; then
    diz "instalando o Tailscale"
    curl -fsSL https://raw.githubusercontent.com/tailscale/tailscale/0d1977ca509a6d73b792a5a083b427fe9c505369/scripts/installer.sh | $SUDO sh
  fi
  if ! $SUDO tailscale status >/dev/null 2>&1; then
    diz "entre na sua conta do Tailscale pelo link abaixo"
    $SUDO tailscale up
  fi
  NOME="$($SUDO tailscale status --json | sed -n 's/.*"DNSName": *"\([^"]*\)\.".*/\1/p' | head -1)"
  [ -n "$NOME" ] || falha "não achei o nome deste servidor no Tailscale"
  PUBLICO="https://$NOME"
elif [ -n "$DOMINIO" ]; then
  if ! command -v caddy >/dev/null 2>&1; then
    diz "instalando o Caddy (HTTPS automático)"
    if command -v apt-get >/dev/null 2>&1; then
      $SUDO apt-get install -y -qq debian-keyring debian-archive-keyring apt-transport-https gnupg >/dev/null
      curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | $SUDO gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
      curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | $SUDO tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
      $SUDO apt-get update -qq && $SUDO apt-get install -y -qq caddy >/dev/null
    elif command -v dnf >/dev/null 2>&1; then
      $SUDO dnf install -y -q caddy
    else
      falha "instale o Caddy (https://caddyserver.com/docs/install) e rode de novo"
    fi
  fi
  printf '%s {\n\treverse_proxy 127.0.0.1:%s\n}\n' "$DOMINIO" "$PORTA" | $SUDO tee /etc/caddy/Caddyfile >/dev/null
  $SUDO systemctl enable --now caddy >/dev/null 2>&1 || true
  $SUDO systemctl reload caddy
  PUBLICO="https://$DOMINIO"
elif [ "$INSEGURO" = 1 ]; then
  HOST=0.0.0.0
  printf '\033[1;31m!\033[0m --inseguro: a porta %s fica aberta na internet, sem HTTPS. Senha e sessão passam sem proteção.\n' "$PORTA" >&2
  IP="$(curl -fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | cut -d' ' -f1)"
  PUBLICO="http://$IP:$PORTA"
else
  # padrão seguro: só esta máquina enxerga; o acesso vem por túnel SSH
  PUBLICO="http://127.0.0.1:$PORTA"
  if [ -f "$AMBIENTE" ] && $SUDO grep -q '^HOST=0.0.0.0' "$AMBIENTE"; then
    diz "atenção: este servidor estava aberto na internet e agora passa a escutar só em 127.0.0.1. Para manter aberto, rode com --inseguro; para o time, use --dominio ou --tailscale."
  fi
fi

# ---- ambiente e serviço (o segredo-mestre nasce uma vez e fica)

SEGREDO=""
[ -f "$AMBIENTE" ] && SEGREDO="$($SUDO sed -n 's/^BROTO_SECRET=//p' "$AMBIENTE")"
[ -n "$SEGREDO" ] || SEGREDO="$(head -c 32 /dev/urandom | base64 | tr -d '/+=\n' | head -c 43)"
# token das métricas (#458): nasce uma vez e fica, como o segredo-mestre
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

# ---- proteção do servidor (#458): nunca tranca a pessoa fora. O SSH entra primeiro, nenhuma regra
# existente é apagada e, havendo regras, só mexe se a pessoa disser que sim.

# portas do SSH: a do sshd (config), as que o sshd escuta de verdade (ssh.socket pode diferir do
# config) e a da sessão atual. Cai para 22 se nada der para ler.
portas_ssh() {
  P="$($SUDO sshd -T 2>/dev/null | sed -n 's/^port //p' | sort -u | tr '\n' ' ')"
  P="$P $(ss -tlnpH 2>/dev/null | grep sshd | awk '{print $4}' | sed 's/.*://' | sort -u | tr '\n' ' ')"
  [ -n "${SSH_CONNECTION:-}" ] && P="$P ${SSH_CONNECTION##* }"
  P="$(echo "$P" | tr ' ' '\n' | grep -E '^[0-9]+$' | sort -un | tr '\n' ' ')"
  [ -n "$P" ] || P=22
  echo "$P"
}

# portas que escutam fora do próprio computador (e da rede do Tailscale), além do SSH e das que o
# instalador abre. $1 = portas abertas pelo instalador
escutas_publicas() {
  EXCETO=" $(portas_ssh) $1 "
  ss -tlnH 2>/dev/null | awk '{print $4}' | grep -Ev '^(127\.|\[::1\]|100\.|\[fd7a:)' | sed 's/.*://' | sort -un |
    while read -r p; do
      case "$EXCETO" in *" $p "*) ;; *) printf '%s ' "$p" ;; esac
    done
}

# pergunta s/N no terminal (o script vem por pipe, então lê de /dev/tty); sem terminal, a resposta é não.
# O teste do terminal roda num subshell: no dash, um redirecionamento que falha num builtin
# especial (:) encerra o shell inteiro.
confirma() {
  if (exec </dev/tty) 2>/dev/null; then
    printf '%s [s/N] ' "$1" >/dev/tty
    read -r R </dev/tty 2>/dev/null || R=n
    case "$R" in s | S | sim | Sim) return 0 ;; esac
  fi
  return 1
}

# $1 = portas abertas além do SSH, separadas por espaço (vazio = só o SSH)
protege_servidor() {
  if ! command -v ufw >/dev/null 2>&1; then
    diz "este servidor não tem o ufw: não mexi nas portas. Se usa outro firewall, deixe aberto só o SSH${1:+ e as portas $1}."
    return 0
  fi
  # regras já cadastradas, mesmo com o ufw desligado
  REGRAS="$($SUDO ufw show added 2>/dev/null | grep -c '^ufw ' || true)"
  ESCUTAS="$(escutas_publicas "$1")"
  JA_ATIVO=0
  if [ "$REGRAS" -gt 0 ]; then
    confirma "o ufw já tem regras. Posso só acrescentar SSH${1:+ e as portas $1} (nenhuma regra sua é apagada)?" || {
      diz "não mexi nas suas regras do ufw. Confira que só o SSH${1:+ e as portas $1} ficam abertos."
      return 0
    }
    JA_ATIVO=1
  elif [ -n "$ESCUTAS" ]; then
    confirma "há outros serviços escutando na rede (portas: ${ESCUTAS% }). Ligar o firewall vai bloqueá-los. Ligar mesmo assim?" || {
      diz "não liguei o ufw: há serviços na rede (portas: ${ESCUTAS% }). Libere o que precisa e rode de novo, ou ligue o firewall você mesmo."
      return 0
    }
  fi
  for p in $(portas_ssh) $1; do
    $SUDO ufw allow "$p/tcp" >/dev/null
  done
  # Tailscale: o tráfego do time entra pela interface tailscale0
  [ "${TAILSCALE:-0}" = 1 ] && $SUDO ufw allow in on tailscale0 >/dev/null
  if [ "$JA_ATIVO" = 0 ]; then
    $SUDO ufw default deny incoming >/dev/null
    $SUDO ufw default allow outgoing >/dev/null
  fi
  $SUDO ufw --force enable >/dev/null
  diz "ufw ligado: abertos só o SSH${1:+ e as portas $1}"
  if command -v docker >/dev/null 2>&1; then
    diz "atenção: o Docker publica portas por fora do ufw. Confira com 'docker ps' o que está exposto."
  fi
}

# correções de segurança instaladas sozinhas (Debian e Ubuntu), sem reinício automático.
# Opcional: se falhar (apt ocupado), o instalador segue.
atualizacoes_automaticas() {
  command -v apt-get >/dev/null 2>&1 || return 0
  diz "ligando as atualizações automáticas de segurança"
  if {
    $SUDO apt-get update -qq >/dev/null &&
      DEBIAN_FRONTEND=noninteractive $SUDO apt-get install -y -qq unattended-upgrades >/dev/null &&
      printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' | $SUDO tee /etc/apt/apt.conf.d/20auto-upgrades >/dev/null &&
      printf 'Unattended-Upgrade::Automatic-Reboot "false";\n' | $SUDO tee /etc/apt/apt.conf.d/52broto-sem-reinicio >/dev/null
  }; then :; else
    diz "não consegui ligar as atualizações automáticas (o apt pode estar ocupado). O resto está pronto; tente depois: apt-get install unattended-upgrades"
  fi
}

# só recomenda: trocar o login do SSH por chave é decisão da pessoa
recomenda_ssh() {
  echo "  SSH: entre por chave e desligue a senha (PasswordAuthentication no, em /etc/ssh/sshd_config)."
  echo "  Só faça isso depois de testar o login por chave em outra janela. O instalador não mexe no SSH."
}

# ---- cópia noturna (#456): VACUUM INTO toda noite, as 14 mais novas ficam em $DADOS/copias

$SUDO mkdir -p "$DADOS/copias"
$SUDO chown broto:broto "$DADOS/copias"
$SUDO chmod 700 "$DADOS/copias"
$SUDO tee /usr/local/sbin/broto-copia >/dev/null <<'COPIA_SH'
#!/bin/sh
# Cópia noturna do broto.chat. Ajustes opcionais em /etc/broto-chat-copia.env (docs/copia-na-vps.md).
set -eu
DADOS="${DATA_DIR:-/var/lib/broto-chat}"
BIN="${BROTO_BIN:-/opt/broto-chat/broto-servidor}"
PASTA="${COPIAS_DIR:-$DADOS/copias}"
MANTER="${COPIAS_MANTER:-14}"
umask 077
mkdir -p "$PASTA"
NOME="broto-$(date -u +%Y-%m-%d_%H-%M-%S).db"
CIFRADA="$PASTA/$NOME.cifrada.tmp"
# limpa antes de começar: se a cópia ou a cifra falhar, não sobra .parcial nem .tmp
trap 'rm -f "$PASTA/$NOME.parcial" "$CIFRADA"' EXIT
"$BIN" copia "$PASTA/$NOME.parcial"
mv "$PASTA/$NOME.parcial" "$PASTA/$NOME"
# fica só com as mais novas (a data está no nome, então a ordem do nome é a ordem do tempo)
ls -1 "$PASTA" | grep '^broto-.*\.db$' | sort -r | tail -n +"$((MANTER + 1))" | while read -r velha; do
  rm -f "$PASTA/$velha"
done
echo "cópia pronta: $PASTA/$NOME"

# envio opcional para fora, sempre cifrado (AES-256, senha em COPIA_FORA_SENHA_ARQUIVO)
[ -n "${COPIA_FORA_PASTA:-}${COPIA_FORA_S3:-}" ] || exit 0
[ -r "${COPIA_FORA_SENHA_ARQUIVO:-}" ] || { echo "COPIA_FORA_SENHA_ARQUIVO não existe ou não dá para ler: não envio sem cifrar" >&2; exit 1; }
command -v openssl >/dev/null 2>&1 || { echo "precisa do openssl para cifrar" >&2; exit 1; }
openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -in "$PASTA/$NOME" -out "$CIFRADA" -pass "file:$COPIA_FORA_SENHA_ARQUIVO"
if [ -n "${COPIA_FORA_PASTA:-}" ]; then
  mkdir -p "$COPIA_FORA_PASTA"
  cp "$CIFRADA" "$COPIA_FORA_PASTA/$NOME.enc"
  ls -1 "$COPIA_FORA_PASTA" | grep '^broto-.*\.db\.enc$' | sort -r | tail -n +"$((MANTER + 1))" | while read -r velha; do
    rm -f "$COPIA_FORA_PASTA/$velha"
  done
fi
if [ -n "${COPIA_FORA_S3:-}" ]; then
  command -v aws >/dev/null 2>&1 || { echo "COPIA_FORA_S3 precisa do aws cli (serve qualquer S3 compatível, com COPIA_FORA_ENDPOINT)" >&2; exit 1; }
  aws s3 cp --only-show-errors ${COPIA_FORA_ENDPOINT:+--endpoint-url "$COPIA_FORA_ENDPOINT"} "$CIFRADA" "${COPIA_FORA_S3%/}/$NOME.enc"
fi
echo "cópia cifrada enviada para fora"
COPIA_SH
$SUDO chmod 755 /usr/local/sbin/broto-copia

$SUDO tee /etc/systemd/system/broto-chat-copia.service >/dev/null <<EOF
[Unit]
Description=broto.chat, cópia noturna do banco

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
Description=broto.chat, cópia do banco toda noite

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

# portas além do SSH: 80 e 443 com domínio, a do servidor só com --inseguro, nenhuma com Tailscale
ABRIR=""
[ -n "$DOMINIO" ] && [ "$TAILSCALE" = 0 ] && ABRIR="80 443"
[ "$INSEGURO" = 1 ] && [ "$TAILSCALE" = 0 ] && [ -z "$DOMINIO" ] && ABRIR="$PORTA"
protege_servidor "$ABRIR"
atualizacoes_automaticas

diz "esperando ligar"
espera_saude "$PORTA" 60 || falha "não ligou. Veja: journalctl -u broto-chat -n 50"

printf '\n\033[1;32m✓ broto.chat pronto em\033[0m  %s\n\n' "$PUBLICO"
if [ "$HOST" = 127.0.0.1 ] && [ -z "$DOMINIO" ] && [ "$TAILSCALE" = 0 ]; then
  SSH_HOST="$(hostname -I 2>/dev/null | cut -d' ' -f1)"
  echo "  Nenhuma porta foi aberta. Para o primeiro acesso, no SEU computador, rode:"
  echo ""
  echo "    ssh -L $PORTA:127.0.0.1:$PORTA seu-usuario@${SSH_HOST:-IP-DO-SERVIDOR}"
  echo ""
  echo "  e abra http://127.0.0.1:$PORTA no navegador (ou no app, em \"Num servidor\")."
  echo "  Para o time acessar sem túnel, rode de novo com --dominio seu.dominio.com ou --tailscale."
else
  echo "  Abra esse endereço no app do broto.chat (em \"Num servidor\") ou no navegador."
fi
echo "  Cópia do banco toda noite em $DADOS/copias (as 14 mais novas). Restaurar: docs/copia-na-vps.md."
echo "  Os dados ficam em $DADOS. Versão nova aparece na tela com o botão Atualizar e entra sozinha de madrugada."
echo "  Logs em JSON (LOG_FORMATO=json) e o METRICAS_TOKEN das métricas estão em $AMBIENTE."
recomenda_ssh
aviso_segredo
[ "$HOST" = 0.0.0.0 ] && echo "  Sem HTTPS (--inseguro). Para o time, use --dominio seu.dominio.com ou --tailscale."
exit 0
