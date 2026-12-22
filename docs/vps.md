# broto.chat numa VPS: instalar e atualizar

Um comando instala o servidor já compilado num Linux com systemd (Ubuntu, Debian, Fedora…), sem
Bun nem git na VPS, e deixa ligado sempre. Depois disso, versão nova aparece na tela e entra com um
clique, ou sozinha de madrugada.

## Instalar

```bash
curl -fsSL https://raw.githubusercontent.com/broto-chat/broto-chat/main/instalar.sh | sh
```

Sem opção nenhuma, o servidor escuta só em `127.0.0.1` e nenhuma porta é aberta. No fim o instalador
mostra o túnel SSH para o primeiro acesso. Para o time entrar, escolha um dos dois:

| Opção | O que faz |
|---|---|
| `--dominio broto.suaempresa.com` | um domínio seu que aponta para a VPS; o Caddy cuida do HTTPS e abre só as portas 80 e 443 |
| `--tailscale` | só quem está na sua rede do Tailscale abre, com HTTPS e sem abrir porta nenhuma |

As opções vão depois de `sh -s --`, por exemplo `… | sh -s -- --dominio broto.suaempresa.com`.

Outras opções:

| Opção | O que faz |
|---|---|
| `--porta N` | porta do servidor (padrão 47821) |
| `--versao V` | uma versão específica, em vez da mais nova |
| `--sem-tela` | não instala a tela e o navegador dos agentes (só terminal e arquivos) |
| `--inseguro` | abre `http://IP:porta` para a internet, sem HTTPS. Só para teste: senha e sessão passam abertas |
| `--atualizar` | só troca o programa pela versão nova, mantendo os dados (ver Atualizar) |
| `--canal C` | `estavel` (padrão) ou `beta`. O beta também recebe os pré-lançamentos (`v0.3.0-beta.1`). O canal fica guardado e o atualizador segue nele; para trocar depois, rode `--atualizar --canal C` |
| `--sem-atualizar` | não instala o atualizador (sem botão nem madrugada); atualiza só com `--atualizar` à mão |

### O que o instalador faz

- Baixa o servidor da release e confere o SHA-256. Sem a soma, ou com soma diferente, não instala.
- Cria o usuário `broto`, sem login, dono só dos dados. O serviço `broto-chat` roda como ele.
- Instala a tela e o navegador dos agentes (com apt), a menos que use `--sem-tela`.
- Liga o firewall (ufw) deixando só o SSH e as portas da opção escolhida. Ele nunca apaga regras que já
  existem e não mexe se houver outros serviços na rede.
- Liga as atualizações automáticas de segurança do sistema (unattended-upgrades).
- Liga a cópia do banco toda noite às 03:30 ([cópia na VPS](copia-na-vps.md)).
- Instala o atualizador do broto.chat (ver Atualizar).

### Onde fica cada coisa

| O quê | Onde |
|---|---|
| Programa | `/opt/broto-chat` (a versão de antes fica em `/opt/broto-chat.anterior`) |
| Dados (banco, pastas dos agentes, cópias) | `/var/lib/broto-chat` |
| Ambiente e segredo-mestre | `/etc/broto-chat.env` (só o root lê) |
| Logs | `journalctl -u broto-chat` |

Guarde o `BROTO_SECRET` de `/etc/broto-chat.env` fora do servidor. Sem ele, uma cópia do banco não
abre o cofre.

## Atualizar

### Pela tela

Quem é dono do servidor (o dono do primeiro workspace) vê uma faixa no alto quando há versão nova:
"O servidor do broto.chat tem a versão X", com **Atualizar agora** e **Depois**. O servidor procura
de 6 em 6 horas.

Em **Configurações › Servidor** ficam:

- a versão atual e a nova, com o que muda;
- **Atualizar agora** e **Procurar agora**;
- **Atualizar sozinho de madrugada**, ligado por padrão.

Depois do clique, a página mostra "Atualizando…" e recarrega sozinha quando a versão nova sobe,
em um minuto ou dois. Se a nova não ligar, a anterior volta sozinha e a tela diz o motivo.

### Sozinho, de madrugada

Entre 4h e 5h no relógio do servidor, se nenhum agente estiver trabalhando, a versão nova entra
sozinha. VPS costuma estar em UTC: 4h UTC é 1h em Brasília. Uma versão que falhou não é tentada de
novo de madrugada; pelo botão, sim.

Para desligar, use o interruptor em Configurações › Servidor.

### Pelo terminal

```bash
curl -fsSL https://raw.githubusercontent.com/broto-chat/broto-chat/main/instalar.sh | sudo sh -s -- --atualizar
```

É o mesmo que o botão faz. Para voltar a uma versão específica, some `--versao 0.2.0`.

### Servidor instalado antes do botão

Servidores instalados antes do atualizador mostram esse comando na tela, no lugar do botão. Rode
uma vez pelo terminal: a partir daí o botão e a madrugada passam a funcionar.

### Como funciona, e por que é seguro

O servidor roda como `broto` e não tem permissão para trocar o próprio programa. O botão só deixa um
arquivo, `atualizar.pedido`, na pasta de dados. Uma unidade do systemd
(`broto-chat-atualiza.path`) vê o arquivo e roda `/usr/local/sbin/broto-chat-atualiza` como root.

Esse atualizador não lê nada de dentro do pedido: ele confere que o arquivo existe, apaga e roda o
`--atualizar` de sempre, com a versão mais nova e o SHA-256 conferido. Mesmo que alguém invadisse o
servidor, não escolheria versão nem passaria comando para o root. Detalhes no
[ADR 0058](adr/0058-versao-nova-do-servidor.md).

### Quando algo não dá certo

- O que a última atualização disse: `sudo cat /var/lib/broto-chat/atualizar.log`.
- Se o atualizador rodou: `journalctl -u broto-chat-atualiza -n 30`.
- Se o atualizador está esperando o pedido: `systemctl status broto-chat-atualiza.path`.
- Se o servidor ligou: `journalctl -u broto-chat -n 50` e `curl -s http://127.0.0.1:47821/api/health`.
- Uma versão nova que não ligou fica em `/opt/broto-chat.quebrada`, para análise.
- "não deu para baixar …/releases/latest/download/…" na instalação: o GitHub ainda não tem um
  lançamento publicado com o servidor. Veja a página de releases do repositório.

## Docker

```bash
docker compose up -d          # http://localhost:3000; os dados ficam no volume "dados"
```

Para atualizar, na pasta do broto.chat:

```bash
git pull && docker compose up -d --build
```

O `docker-compose.yml` já marca `BROTO_INSTALACAO=docker`: a tela avisa da versão nova e mostra esse
comando, sem botão.

## App de computador

O app para Mac, Windows e Linux se atualiza sozinho. Ele procura versão nova de 6 em 6 horas, avisa
uma vez por versão e mostra a mesma faixa no alto, com **Atualizar agora**. De madrugada, com
"Atualizar sozinho" ligado em Configurações › Este computador, a versão entra sozinha. No Mac e no
Linux, se a nova não abrir duas vezes seguidas, o app volta para a de antes.
