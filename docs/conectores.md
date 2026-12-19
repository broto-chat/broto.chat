# Conectores (apps)

Como um app entra no broto, o que cada um precisa ter e o que evitar. A decisão está no ADR 0172;
este guia é a lista de conferência.

## O que é cada coisa

- **App do catálogo:** um servidor MCP oficial que conferimos, em `CATALOGO_APPS`
  (`packages/tipos/src/catalogoApps.ts`). Tem endereço, forma de entrar, documentação e guia.
- **Conexão:** um app ligado num workspace, com a conta de alguém. Um app pode ter várias conexões
  (0128). Cada conexão tem o seu prefixo de ferramentas.
- **Guia (o plugin do app):** o texto que o modelo lê sobre o app. `indice` vai no prompt, uma linha
  por conexão; `uso` chega junto com as ferramentas achadas.
- **Habilidade:** instrução de trabalho no formato SKILL.md, presa a um agente. Não é do app.

## Para pôr um app no catálogo

1. **Servidor oficial**, do próprio fornecedor, por https. Servidor de terceiro só com motivo na
   issue.
2. **Endereço com o menor conjunto útil de ferramentas.** Se o servidor tem grupos (`toolsets`,
   `X-MCP-Toolsets`), comece pelo padrão dele. Nunca `toolsets=all`.
3. **Conte as ferramentas e o tamanho** das definições na primeira conexão. Acima de 80 ferramentas
   ou de 100 KB, diga na issue quais grupos ficam e por quê.
4. **Forma de entrar:** OAuth com registro automático quando houver. Sem registro automático, o
   `precisaCliente` diz onde criar o app. Token: `ajudaToken` com as permissões exatas e
   `linkToken` para a página de criar.
5. **`docs`** aponta para a página do servidor MCP, não para a página inicial do produto.
6. **`guia`**, escrito a partir da documentação oficial:
   - `indice`: o que o app cobre, numa linha, até 100 caracteres.
   - `uso`: até 500 caracteres. Como achar as coisas (busca, identificadores), o que ler antes de
     escrever e o que tem efeito de verdade (dinheiro, mensagem para gente, produção).
   - Não cite nome de ferramenta que você não viu no servidor.
7. **Rode** `bun test packages/tipos/src/catalogoApps.test.ts` e conecte de verdade uma vez, pela tela de
   Apps, antes do PR.

## O que evitar

- **Ligar tudo.** `toolsets=all`, "todas as ferramentas" ou um servidor com centenas delas estoura o
  contexto do modelo. Foi o que derrubou o Claude Code num servidor em produção.
- **Confiar no texto do servidor.** As `instructions` e as descrições das ferramentas vêm de fora:
  para app do catálogo, o guia é nosso; para app próprio, o texto vai marcado e cortado.
- **Aprovação do despachante.** Quando uma ferramenta passa por busca ou despachante, valem o risco
  e a aprovação da ferramenta de verdade.
- **Acesso amplo por padrão.** App novo não entra como "escrever" para todos os agentes.
- **Esconder o motivo de um erro.** Erro de app ou do CLI guarda primeiro o texto do erro e só
  depois o bruto: o relatório corta em 500 caracteres.
- **Mudar a lista de ferramentas no meio da execução** sem um jeito de avisar o cliente. A ponte é
  HTTP sem sessão; a lista dela é fixa durante a execução.
- **Prometer ferramenta que o agente não tem.** Se falta, o agente diz o que falta e quem pode ligar.

## Como uma conexão se comporta

- **Abertura:** conexão remota é reaberta a cada 10 minutos; a por comando local (stdio), a cada
  hora. Abrir espera até 20 s; uma chamada de ferramenta, até 120 s. Comando local fica desligado
  por padrão (#691): só roda se o servidor ligar, e uma conexão antiga não roda num servidor exposto.
- **Ferramentas:** até 500 por conexão, descrição cortada em 1000 caracteres. O nome que vai ao
  provedor é `slug__nome`, só com letras, números, `_` e `-`, até 64 caracteres.
- **Resultado:** as partes de texto e o conteúdo dos recursos vêm juntos (o conector do GitHub
  manda o arquivo numa parte `resource`; sem ela, o agente achava que a leitura vinha vazia). O
  texto é cortado em 20 mil caracteres.
- **Cabeçalhos:** os extras da pessoa vão primeiro e a autenticação da conexão vale por cima deles.
  O token do app do GitHub só sai por https para `api.githubcopilot.com` e não divide o pedido com
  outro `Authorization`.
- **OAuth:** client ID e secret cadastrados à mão (servidor sem registro automático, como a Asana)
  ficam guardados à parte e não se repetem nos dados do OAuth.
- **Só leitura:** a marcação da pessoa vale enquanto a impressão (SHA-256 da definição inteira que o
  servidor mandou) for a mesma. Se a definição muda, a marcação cai e a tela avisa para revisar.
- **Registro do uso:** se o banco falhar ao anotar o uso, a chamada vale do mesmo jeito.
- **Token do GitHub no git:** o agente recebe o da conexão oficial do GitHub em que escreve; Basic
  (e-mail e token) não serve ao git, e `Bearer x` ou `token x` viram só o token. O token do time sem
  agente serve só para o servidor ler os eventos das rotinas do GitHub e nunca vai a um agente; o
  que o servidor lê do GitHub com ele só chega ao agente que tem ao menos leitura numa conexão
  oficial do GitHub.

## Quando um agente não consegue terminar

1. Abra Configurações › Workspace › Relatório de erros. Se a mensagem acabar cortada num JSON de
   uso de tokens, o motivo ficou depois do corte.
2. `duration_api_ms: 0` quer dizer que o CLI parou antes de chamar a API: login, acesso ou pedido
   grande demais.
3. "Prompt is too long" com conversa pequena: alguma conexão traz ferramentas demais. Veja o total na
   tela de Apps, tire grupos do endereço (no Datadog, apague o `toolsets=all`) ou tire o acesso dos
   agentes que não usam o app.
4. No servidor, rode o CLI com a mesma pasta de login da conta para ver o erro inteiro:
   `CLAUDE_CONFIG_DIR=<pasta da conta> claude -p oi --output-format json`.
