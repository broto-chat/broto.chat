# 0061. Leituras de apps oficiais não pedem ok, e "aprovar sempre" resolve os pedidos iguais

- Status: aceito
- Data: 2026-12-14
- Muda: 0047 (confiança em ferramentas de apps MCP), item 1

## Contexto

Pela ADR 0047, toda ferramenta de app entra como escrita de risco médio, até a pessoa marcar quais
só leem. No modo Equilibrado, cada leitura de um app pedia ok.

Num uso real com o GitHub, a Seiva pediu ok para:
- ver o perfil;
- buscar repositórios;
- listar as branches de cinco repositórios, num pedido para cada.

A pessoa clicou em "aprovar sempre" e o próximo pedido veio mesmo assim. Havia dois motivos:
- cada ferramenta é um pedido novo;
- quando o agente pede várias de uma vez, os pedidos iguais já estavam esperando antes do primeiro "sempre".

Ninguém marca uma a uma as dezenas de ferramentas do GitHub como só leitura.

A ADR 0047 desconfia da anotação do servidor porque um servidor MCP qualquer pode dizer que uma
ferramenta só lê e mentir. O servidor oficial do GitHub ou da Atlassian não é um servidor qualquer:
é o fornecedor dos próprios dados, e a pessoa já confiou nele ao entrar com a conta.

## Decisão

1. **App oficial.**
   - É um app do catálogo, ligado por HTTPS no mesmo endereço (origem) que o catálogo usa para ele.
   - O GitHub pelo app do broto (ADR 0054) também conta.
   - Servidor próprio (`mcp`), comando local e endereço diferente do catálogo não contam.
2. **Num app oficial, a ferramenta que o servidor marca como só leitura, e não como destrutiva, vale
   como leitura sem a pessoa marcar.** Ela fica com risco baixo, entra no acesso "ler" e, no modo
   Equilibrado, roda sem pedir ok.
3. **A decisão da pessoa vence.**
   - Desmarcar (`leituraDaPessoa: false`) segura a ferramenta como escrita, mesmo num app oficial.
   - A escolha dela fica quando o app relista as ferramentas, enquanto a definição for a mesma.
   - Nos outros apps, tudo segue como na ADR 0047.
4. **"Aprovar sempre" também aprova os pedidos que já esperam.** Valem os do mesmo agente e da mesma
   ferramenta. Num app, a impressão da definição também precisa ser a mesma. Ação que não volta
   continua pedindo um a um.

## Consequências

- Ler GitHub, Jira e Confluence deixa de pedir ok no modo Equilibrado. Criar, comentar, mesclar e apagar
  continuam pedindo.
- Um agente que dispara várias chamadas iguais pede uma vez só.
- Se um fornecedor marcar errado uma ferramenta de escrita como leitura, ela roda sem ok. Quem cuida
  do app pode desmarcar essa ferramenta na tela do app.
- Os endereços regionais que o catálogo lista para o mesmo fornecedor (`enderecos`, como o Datadog
  EU) contam como o endereço do catálogo.
