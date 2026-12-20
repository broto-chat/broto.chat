# broto.chat para Mac, Windows e Linux

Na primeira vez, as boas-vindas perguntam onde o broto roda:

- **Neste computador**: o app liga o servidor aqui (grátis, sem conta na nuvem; os dados ficam
  neste computador).
- **Num servidor**: um que você ou o time já roda, pelo endereço. O app acha sozinho um broto.chat
  rodando neste computador ou na sua rede do Tailscale.
- **Na nuvem do broto.chat**: ainda não abriu; a opção avisa e oferece as outras.
- **Instalar num servidor ou VPS**: mostra o comando (`instalar.sh`) para colar no servidor.

Fechar a janela não para os agentes: o broto fica na barra de menu (Mac) ou na bandeja (Windows e
Linux). Para sair de verdade, use "Sair do broto.chat".

## Este computador

Em Ajustes › Este computador (só no app):

- **Permissões do sistema** (Mac): Gravação de tela e Acessibilidade para os agentes verem a tela
  e mexerem no mouse e no teclado; Acesso total ao disco; Notificações; Microfone. No Linux, a
  sessão X11 com xdotool e ImageMagick. No Windows não há permissão a pedir.
- **Quem usa este computador**: libera o computador para os agentes de um workspace (vira uma
  máquina "conectada" dele). Um agente de cada vez no mouse e no teclado; a barra de menu mostra
  quem está usando e tem "Parar os agentes neste computador".
- **Alcançar de qualquer lugar** (modo neste computador): só aqui, pelo Tailscale (HTTPS, sem abrir
  portas) ou por um endereço seu (um túnel que leva até a porta do servidor).
- **Cópias**: toda noite na hora escolhida, as 14 mais novas, uma cópia também numa outra pasta
  (iCloud Drive, OneDrive…), copiar agora e restaurar.
- **Sempre pronto**: abrir ao ligar o computador, não dormir enquanto os agentes trabalham,
  atualizar sozinho de madrugada (e voltar para a versão de antes se a nova não abrir). O app
  procura versão nova de 6 em 6 horas, avisa uma vez por versão e mostra uma faixa no alto com
  **Atualizar agora**.
- **Broto no notch** e **Telas do notch** (veja abaixo).
- **Pastas e ferramentas**, **Atividade** e **O app** (versão, atualização, trocar onde roda).

Os dados ficam na pasta do app (`~/Library/Application Support/broto.chat` no Mac,
`%APPDATA%\broto.chat` no Windows, `~/.config/broto.chat` no Linux). O segredo que cifra chaves
e senhas fica no cofre do sistema (Keychain, DPAPI, libsecret) quando o app tem assinatura da
Apple. No app ad-hoc de hoje (sem Team ID), o Keychain pediria liberação a cada rebuild e o
servidor travaria esperando; por isso o segredo fica no arquivo `segredo` (0600) da pasta de
dados. Na primeira abertura depois da troca, o segredo antigo do Keychain é migrado (um último
pedido de liberação) e o arquivo `segredo.keychain` vira `segredo.keychain.migrado`.

## Notch

O Broto do agente principal (o braço direito) fica no topo da tela: no notch do Mac, numa pílula
no Mac sem notch e numa ilha flutuante no Windows (ADRs 0123, 0124 e 0126).

- **Fechado:** o Broto e quantos agentes trabalham. Uma novidade vira um aviso curto dele, no
  máximo um a cada 45 segundos, com o mais importante na frente.
- **Abre** com o mouse parado em cima por um instante (passar por cima não abre) ou com um clique.
  Recolhe quando o mouse sai; só segura aberto com texto escrito no campo.
- **Pede você:** aprovações, perguntas com opções e o resto da caixa, respondidos ali mesmo.
- **Conversa:** escreve para o braço direito; a resposta volta no notch. Se a IA falhar (limite de
  uso, conta sem crédito), o motivo aparece na hora.
- **Segue o workspace** aberto na janela do app.
- **Ajustes › Este computador:** "Broto no notch" liga e desliga (vem ligado no Mac e no
  Windows); "Telas do notch" escolhe entre todas as telas (padrão) ou só algumas. Só a tela do
  mouse abre; as outras mostram o Broto fechado.

No Mac, o notch é um ajudante em Swift (`notch/`, ADR 0039) que desenha a página
`notch/web`; no Windows, uma janela do próprio app com a mesma página. Os dois falam a mesma
ponte (`packages/tipos/src/notch.ts`, exemplos em `notch/protocolo/v1.json`).

## Instalar

Cada lançamento tem um instalador por sistema, e as notas do lançamento trazem os passos. O app
ainda não tem assinatura da Apple nem da Microsoft, então a primeira abertura pede uma confirmação.
Depois disso, ele abre direto e se atualiza sozinho.

**Mac**: `broto.chat-<versão>-mac-arm64.dmg` (Apple Silicon) ou `-mac-x64.dmg` (Intel).

1. Abra o `.dmg` e arraste o broto.chat para Aplicativos.
2. Abra o app. O macOS avisa que não pôde verificar o app: clique em **Concluído**.
3. Logo depois, em **Ajustes do Sistema › Privacidade e Segurança**, clique em **Abrir Mesmo
   Assim** e confirme com o Touch ID ou a senha.

Se o botão não aparecer, ou se o macOS disser que o app está danificado:

```sh
xattr -dr com.apple.quarantine /Applications/broto.chat.app
```

Sem a assinatura da Apple, o macOS pode pedir de novo as permissões (Gravação de tela,
Acessibilidade) depois de cada atualização.

**Windows**: `broto.chat-<versão>-windows-x64-setup.exe`. Se o navegador perguntar, escolha
**Manter**; no aviso "O Windows protegeu o computador", **Mais informações › Executar assim
mesmo**. Instala só para você, sem pedir administrador, em `%LOCALAPPDATA%\Programs\broto.chat`,
com atalho no menu Iniciar e na área de trabalho. Para tirar: Configurações › Aplicativos ›
broto.chat › Desinstalar (os dados em `%APPDATA%\broto.chat` ficam).

**Linux** (Debian, Ubuntu e derivados): `sudo apt install ./broto.chat-<versão>-linux-amd64.deb`.
Instalado pelo `.deb`, o app avisa da versão nova e a atualização é instalar o `.deb` novo. Para
os agentes usarem a tela: sessão X11 e `sudo apt install xdotool imagemagick`.

Os `.zip` de cada sistema são os que o app baixa para se atualizar. Para conferir qualquer
download, use o `SHA256SUMS` da release ([como conferir](../../docs/verificar-lancamento.md)).

Na tela de boas-vindas, escolha "Neste computador" e o servidor sobe sozinho. Conferência
opcional: `curl -s http://127.0.0.1:47821/api/health` traz o campo `publico`.

## Empacotar

De qualquer sistema, na raiz do repositório:

```sh
bun run app:mac            # build/broto.chat-<versão>-mac-arm64.zip  (ARCH=x64 para Intel)
bun run app:windows        # build/broto.chat-<versão>-windows-x64.zip
bun run --cwd apps/desktop scripts/instaladores.ts windows   # o -setup.exe (precisa do makensis)
bun run --cwd apps/desktop scripts/instaladores.ts mac       # os .dmg (no Mac, depois dos dois zips)
bun run --cwd apps/desktop scripts/instaladores.ts linux     # o .deb
bun run app:linux          # build/broto.chat-<versão>-linux-x64.zip
bun run app:servidor       # build/broto-servidor-linux-x64.tar.gz (o que o instalar.sh baixa)
```

O servidor e a máquina vão compilados (`bun build --compile`): o computador não precisa de Bun.
No Mac, o ajudante do notch (`notch/`, ADR 0039) entra como binário universal (arm64 e x86_64) em
`Contents/Resources/broto-notch`, e o app é assinado de dentro para fora (`scripts/assinaturaMac.ts`):
cada peça antes de quem a contém, todas com o hardened runtime, e o app por último. Os
entitlements ficam em `recursos/entitlements.mac.plist`; o ajudante do notch não recebe nenhum.
`MAC_IDENTIDADE` troca a identidade (padrão `-`, ad-hoc). Fora do Mac o app sai sem o notch.
Outras variáveis do `scripts/empacota.ts`: `ELECTRON_ZIP_DIR` (pasta com o
`electron-v<versão>-<so>-<arch>.zip` já baixado, para empacotar sem internet) e `RCODESIGN`
(caminho do rcodesign, para assinar ad-hoc o app de Mac fora do Mac). `--so-js` gera só o main e
os preloads, para desenvolvimento. A página do notch (`notch-web`) se testa à mão com
`bun apps/desktop/scripts/notchWeb.ts <pasta>` e `broto-notch --web <pasta>`.
Uma tag `v<versão>` roda o workflow `lançamento`, que publica tudo isso com o `SHA256SUMS` que a
atualização do app e o `instalar.sh` conferem.

### Smoke test do binário

O `empacota.ts` já roda este teste sozinho quando o binário gerado roda na máquina do build (mesmo sistema e arquitetura); se falhar, o empacotamento para.

Antes de dar um zip ou binário como bom, suba o servidor compilado e confira:

```sh
bun run smoke:release build/servidor/broto-servidor   # caminho do binário do servidor
```

Ele usa dados temporários e falha se `/api/health` não responder, se faltar o campo `publico`, se a
versão for `dev`, se `/api/mcp/ponte` der 404 ou se a agente principal não se chamar Seiva.

## Desenvolver

```sh
bun run --filter @broto/web build
cd apps/desktop && bun run build:js && bunx electron .
```

Em desenvolvimento o app liga o servidor com `bun apps/server/src/main.ts` e a máquina com
`bun apps/maquina/src/main.ts`.
