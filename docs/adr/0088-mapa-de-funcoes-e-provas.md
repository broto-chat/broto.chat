# 0088. Mapa de funções e provas: a revisão olha a tela rodando

- Status: aceito
- Data: 2026-12-15
- Relacionados: 0087 (contrato do projeto)

## Contexto

Com muitos agentes, ninguém revisa cada diff de tela. O agente também precisa de um vocabulário
comum com as pessoas: "a coisa da barra da esquerda" não ajuda ninguém. E só se sabe que uma tela
funciona abrindo a tela.

Na primeira rodada das provas, a conversa direta entrava em laço infinito de renderização sempre
que a caixa ainda não tinha carregado. A causa era um seletor do estado que devolvia uma lista nova
a cada leitura. Nenhum teste nem revisão tinha pegado.

## Decisão

1. **Mapa de funções** em `docs/mapa-de-funcoes.json`: cada função com id, nome, rota concreta e o
   que a pessoa faz ali. O `broto.json` aponta para ele (`mapa`). Um teste confere que toda rota do
   mapa abre uma tela da casca e que toda seção dos ajustes e toda aba do agente estão no mapa.
2. **`bun run prova`** abre as telas num Chrome sem tela, pelo protocolo de depuração do próprio
   Chrome, sem dependência nova. Para cada função tira quatro prints: claro e escuro, computador
   (1440) e celular (400). Junta exceções, `console.error` e recursos do próprio app que não
   carregaram; recurso de outro endereço (uma fonte da web) não conta. Sai com 1 se alguma tela
   teve erro ou não abriu. Prints e `relatorio.json` ficam em `prova/`. Sem opção, prova as funções
   de `provas.funcoes` do `broto.json`; `--todas` prova o mapa inteiro, `--funcao <id>` só uma
   (repita para mais), `--sem-construir` usa o build que já existe e `--cliques <n>` também clica em
   até n coisas por tela, como uma pessoa. O Chrome escuta em 127.0.0.1, então o script põe esse
   endereço no `NO_PROXY`: nada de proxy no meio.
3. **O contrato diz como abrir o app** (`provas`): `construir` (um build que termina), `iniciar`
   (um servidor que fica rodando), `endereco` com `{rota}`, `funcoes` da prova de todo PR e
   `antesDeAbrir`, um JavaScript que roda antes de cada tela. O mesmo formato serve ao projeto de
   um cliente com `http://localhost:3000{rota}`.
4. **Na demonstração**, `demo.html#/caixa` abre a tela do workspace, e os agentes e canais de
   exemplo têm ids fixos (`ag-seiva`, `cv-produto`, `cv-dm-ag-seiva`).
5. **No GitHub:** o fluxo `provas` roda nos PRs que mexem na web e guarda os prints como artefato.
   Toda noite o explorador passa por todas as funções e, se achar erro, abre ou comenta a issue
   "Explorador da noite achou erro nas telas".
6. **O laço infinito virou regra**, `seletor-instavel`: `useEstado((e) => e.x ?? [])` é proibido.
   O `?? []` vai fora do seletor.

## Consequências

- Tela nova entra no mapa no mesmo PR, ou o teste do mapa falha.
- O PR de tela leva as provas: o artefato do fluxo, ou os prints de `bun run prova` anexados.
- Na demonstração o chapéu 3D não carrega (o arquivo do modelo não vai junto). O explorador acusa
  isso no Novo agente até a demonstração levar os modelos.

## O endereço das provas (dezembro de 2026)

`provas.endereco` só pode ser a própria máquina (`localhost`, `127.x` ou `::1`, em http ou https,
sem usuário nem senha) ou um arquivo dentro do repositório (caminho relativo, sem `..`). Nada de
produção, de outro site, de caminho absoluto, de espaço nem de caractere de controle. `funcoes`
vazio quer dizer todas, e o que `iniciar` sobe é parado no fim.
