# 0087. Contrato do projeto: a confiança para muitos agentes vem do ambiente

- Status: aceito
- Data: 2026-12-15

## Contexto

Queremos gerenciar 50 agentes ao mesmo tempo, no desenvolvimento do próprio broto.chat e nos
projetos de quem usa o broto. Revisar mais não escala: com dezenas de PRs por dia, a pessoa vira o
gargalo e a qualidade cai. Times que já rodam milhares de PRs de agentes por mês chegaram à mesma
ordem de investimento, do mais barato e confiável para o mais caro:

1. **O código e as checagens automáticas.** Boa API, estrutura de pastas e regras que rodam sempre.
   O agente copia o que encontra no código: padrão ruim se espalha como erva daninha.
2. **Verificação.** O app rodando com prova (print, vídeo, diagrama de estados), testes de
   propriedade, checagem de invariantes.
3. **Um pouco de texto.** Regras, habilidades e AGENTS.md, só para o que pede julgamento.
4. **Revisão humana**, a mais cara, por último.

Duas consequências práticas:

- **Toda correção feita a um agente vira uma checagem determinística**, ou some de vez por uma API
  melhor. Uma linha a mais no AGENTS.md não é reproduzível; o agente a esquece ou a usa para se
  justificar. Com o tempo sobra menos para revisar.
- **Não se automatiza um laço ruim.** Primeiro a regra que impede casos novos, depois a limpeza dos
  antigos, depois a verificação. Só então gatilhos automáticos e junção sem revisão.

No broto.chat, várias regras do AGENTS.md eram só texto: variável de ambiente só no config, cor só
por token, componentes próprios, sem travessão. Já havia casos quebrando cada uma.

## Decisão

1. **Contrato do projeto.** Todo repositório pode ter um `broto.json` na raiz que diz o que é
   "pronto" ali. O broto.chat tem o seu, e projetos de clientes ganham o mesmo formato. Campos:
   - `portoes`: comandos que precisam passar (lint, tipos, testes...), cada um com limite de tempo.
   - `regras`: padrões proibidos, conferidos com `git grep -E` (arquivos ainda fora do git entram),
     cada uma com a mensagem de **como corrigir**. `tipo: "arquivo"` confere o caminho, para barrar
     por exemplo markdown solto fora de `docs/`.
   - `catraca` (padrão `broto.catraca.json`, ao lado do contrato e versionado): quantas ocorrências
     cada arquivo já tinha. O número só cai. Arquivo novo começa do
     zero. Adotar uma regra num código que já tem casos é explícito (`--adotar`) e aparece no diff.
   - `mapa`, `provas` e `confianca`: o mapa de funções, como tirar provas e o nível de autonomia
     (0 a 3). Os próximos PRs usam esses campos.
2. **Lógica pura em `packages/tipos/src/contrato.ts`.** Validar, montar o comando, ler a saída,
   contar, comparar e descer a catraca. Quem roda é o `scripts/verificar.ts` aqui, e o motor na
   pasta do agente nos projetos de clientes.
3. **No broto.chat:** `bun run verificar` confere regras e catraca; `--portoes` roda os portões;
   `--descer` grava a catraca mais baixa depois de uma limpeza; `--adotar <id>` grava na catraca o
   que uma regra nova acha hoje; `--json` dá o resultado em JSON, para agentes. Sai com 1 se piorou,
   se a catraca ficou acima do código ou se um portão falhou, e com 2 se o contrato é inválido. O CI
   tem o passo "contrato do projeto", e o `bun test` confere o mesmo. A verificação falha quando piora **e** quando a catraca
   ficou acima do código: a melhora fica travada no mesmo PR.
4. **As regras de hoje**, cada uma com a catraca do que já existia: `env-so-no-config`,
   `cor-so-por-token`, `controle-nativo`, `sem-travessao`, `timer-zero`, `console-solto`,
   `checagem-desligada`, `sem-any`, `markdown-fora-de-docs`, `adr-citado-no-codigo` e
   `todo-sem-dono`. O porquê de uma decisão fica no ADR, que aponta para o código. O código não
   cita ADR para se justificar.

## O que vem depois, um PR por vez

1. Mapa de funções do app e `bun run prova`: abre a demonstração num Chrome sem tela, tira prints
   (claro e escuro, computador e celular) e acusa erro no console. Um explorador noturno passa por
   todas as telas.
2. Laço de alta confiança no motor: em repositório com `broto.json`, o agente roda os portões antes
   de abrir PR e, se falhar, corrige sozinho, com limite de tentativas; depois chama a pessoa.
3. Provas na entrega: a revisão mostra prints, vídeo e diagrama antes do diff.
4. Correção vira regra: quando a pessoa corrige um agente, ele propõe a checagem, e não uma nota.
5. Níveis de confiança por projeto com métricas (PRs, taxa de revert, falhas de portão). Junção
   sem revisão só depois de portões e provas no lugar.
6. Escala para 50 agentes: fila com teto global e prioridade, uma cópia do repositório por trabalho
   e um painel de operação.
7. Explorador de versão: a cada versão, um agente usa o app como uma pessoa usaria e abre PR de
   correção para cada problema.

## Consequências

- Corrigir um caso antigo exige descer a catraca no mesmo PR (`bun run verificar --descer`).
- Uma regra nova com casos existentes entra com `--adotar`, e a catraca dela aparece na revisão.
- `git grep -E` usa a regex do sistema: as regras evitam `\b` e classes que variam entre Linux e Mac.
- O AGENTS.md encolhe: o que virou regra sai do texto e aponta para o `broto.json`.

## Detalhes do formato (dezembro de 2026)

- Portão sem `segundos` tem limite de 600.
- Em `arquivos`, `':!caminho'` tira o caminho da conta. A regra de arquivo confere os versionados e os
  ainda fora do git que não estão ignorados.
- Na contagem, toda regra aparece, mesmo sem ocorrência, e regra sem catraca conta como zero. Descer
  a catraca nunca sobe um número e solta a regra que saiu do contrato.
- No motor, a verificação fica na memória do servidor, por agente: por commit, por ramo e por
  patch, e vale 6 horas. O PR aberto pelo app do GitHub, que não vê a pasta, vale pela verificação
  do mesmo ramo. Depois de 3 verificações que falharam na mesma execução e pasta, o agente chama a
  pessoa.
