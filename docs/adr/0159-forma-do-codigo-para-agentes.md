# 0159. Forma do código para agentes: sem comentário, sem remendo de ordem, arquivo que não cresce e regra que prova o que diz

- Status: aceito
- Data: 2026-12-17
- Relacionados: 0087 (contrato do projeto), 0091 (correção vira regra)

## Contexto

O ADR 0087 pôs a metade "processo" do contrato no lugar: portões, regras com catraca, fronteiras,
provas. Times que rodam milhares de PRs de agentes por mês mostram que falta a metade "forma do
código" (a pesquisa está em `docs/pesquisa/metodologia-dune.md`). O agente vê só os arquivos que
abriu, copia o exemplo mais perto e pega o caminho mais curto que compila. Então:

- **Comentário** envelhece e vira justificativa para remendo. O agente seguinte lê o comentário, não
  o código, e repete o remendo com a mesma desculpa.
- **`requestAnimationFrame` e `requestIdleCallback`** fora de animação são o mesmo remendo de ordem
  que o `timer-zero` já barra: adiam o código para o próximo quadro em vez de resolver a causa.
- **Arquivo enorme** é colisão entre agentes em paralelo e contexto desperdiçado. `apps/server/src/app.ts`
  tem 9.178 linhas.
- **Regra que nunca dispara** passa despercebida. O ADR 0087 já avisava que `git grep -E` usa a regex
  do sistema, com classes POSIX como `[[:space:]]`: um padrão escrito pensando em JavaScript pode não
  pegar nada, e a catraca fica zerada para sempre sem ninguém notar.
- **Exceção sem prazo** vira permanente. As `EXCECOES` de `scripts/fronteiras.ts` tinham motivo, mas
  nada obrigava a revisitar.
- **Os preloads do app de computador** rodam na janela com acesso ao Electron. Hoje só importam
  `electron`, mas nada garantia.

## Decisão

1. **Regra `sem-comentario`** no `broto.json`: comentário de linha, de bloco, JSDoc, de fim de linha e
   de JSX em `apps/`, `packages/` (ts, tsx e css) e `scripts/`, fora de testes. O que o nome não diz vai
   para um nome melhor; a regra de negócio, para `docs/`; a decisão, para um ADR; o que não pode
   quebrar, para um teste ou uma regra. Adotada com 5.305 casos em 437 arquivos na catraca. Na limpeza
   do legado, comentário que guarda uma razão de segurança vira teste antes de sair. O AGENTS.md aponta
   para a regra em vez de repetir o texto.
2. **Regra `remendo-de-ordem`**: `requestAnimationFrame(` e `requestIdleCallback(` no código de produto
   (ts e tsx de `apps/` e `packages/`, fora de testes). Ficam de fora o que é animação de verdade: o
   `packages/mascote`, o mascote da web (`apps/web/src/ui/Broto.tsx`) e o do celular
   (`apps/mobile/src/ui/Broto.tsx`, o laço de quadros do Broto). Adotada com 9 casos em 7 arquivos. O
   laço do `BotaoAprovar` fica na catraca: ele não desenha nada, só mede o tempo segurado, e um
   temporizador com esse tempo faz o mesmo.
3. **Toda regra prova que funciona.** Cada regra ganha `exemplos: { "casa": [...], "naoCasa": [...] }`,
   com ao menos um de cada lado. A prova roda no mesmo motor que roda a regra, nunca na regex do
   JavaScript:
   - regra de conteúdo: cada exemplo vira um arquivo temporário de uma linha, e o `git grep --no-index
     -nIE` com o padrão da regra diz quais pegou;
   - regra de arquivo (`tipo: "arquivo"`): os exemplos são caminhos; eles viram arquivos num repositório
     git temporário, e o mesmo `git ls-files` com os pathspecs da regra, seguido do mesmo filtro de
     caminho, diz quais pegou. Assim a prova cobre também os `:(exclude)` da regra;
   - regra de tamanho (`tipo: "linhas"`): os exemplos são números de linhas; cada um vira um arquivo com
     essas linhas, contadas pelo mesmo `git grep -c`.

   A lógica é pura, em `packages/tipos/src/contrato.ts` (`comandoDaProva` monta o comando de shell e
   `falhasDaProva` lê a saída). O `bun run verificar` roda a prova de todas as regras em paralelo antes
   de contar a catraca e sai com 2 se um exemplo não se comporta como dito ou se o padrão é recusado
   pelo git. No motor, `verificar_projeto` roda a mesma prova na pasta do agente.
4. **Obrigatoriedade dos exemplos.** No broto.chat, regra sem exemplo invalida o contrato
   (`validaContrato` com `exigeExemplos`). Nos projetos de clientes há transição: regra antiga sem
   exemplo continua valendo, e `verificar_projeto` lista as que faltam como aviso, com o formato a
   seguir. Regra com exemplo que não se comporta falha em qualquer projeto. A `adicionar_regra` passa a
   exigir os exemplos e roda a prova antes de gravar, então toda regra nova já nasce provada e os
   contratos convergem. Tornar obrigatório para todos fica para um ADR próprio, quando os contratos
   dos clientes tiverem exemplos.
5. **Exceção com validade.** Cada item de `EXCECOES` em `scripts/fronteiras.ts` ganha `ate`, uma data
   ISO (AAAA-MM-DD), válida até o fim desse dia. Vencida ou com data inválida, o script falha dizendo
   qual exceção, o motivo e o que fazer: resolver o import ou renovar a data com motivo na issue. A
   exceção que existe vale até 2027-06-30. Exceções futuras de regra seguem o mesmo formato.
6. **Fronteira dos preloads.** Em `scripts/fronteiras.ts`, `SO_IMPORTA` restringe por arquivo, além da
   tabela por pacote: `apps/desktop/src/preload*.ts` (fora de testes) só importa `electron` e
   `@broto/tipos` (com subcaminhos). Import relativo, `node:` ou outro pacote do repositório é
   violação, mesmo o que o resto do app de computador pode importar.
7. **Regra `arquivo-grande`, com um tipo novo de regra.** `tipo: "linhas"` com `limite` (sem `padrao`):
   o `git grep --untracked -cI -e ''` conta as linhas dos arquivos dos pathspecs, e cada arquivo acima
   do limite conta o seu número de linhas como ocorrências. Com a catraca, o arquivo grande antigo não
   cresce (uma linha a mais já piora), quem o diminui desce a catraca no mesmo PR, e arquivo novo acima
   do limite falha porque começa do zero. Limite de 800 linhas no código de produto ts e tsx de `apps/`
   e `packages/`, fora de testes. Adotada com 23 arquivos, 48.403 linhas na catraca. A regra está no
   contrato puro, no `scripts/verificar.ts` e no motor, que usam o mesmo comando.

## Consequências

- `bun run verificar` fica um pouco mais lento: uma prova por regra, em paralelo.
- O total de "ocorrências antigas" que o `verificar` imprime passa a somar linhas da `arquivo-grande`.
- Mexer num arquivo grande antigo pede cuidado: crescer barra o PR; diminuir pede `--descer`. Trabalho
  novo vai para um arquivo próprio, do domínio dele.
- Regra nova no broto.chat entra com padrão, arquivos, mensagem e exemplos, e o diff mostra o que ela
  pega e o que deixa passar.
- Ficam para depois: `sem-useEffect` (com a pasta de ganchos), quebrar os arquivos grandes por domínio
  (ADR próprio, com a convenção de pastas e do registro) e o verificador independente no nível 2.

## Os que ficam na catraca (#744)

A #744 encolheu os arquivos grandes até a catraca `arquivo-grande` ficar só com três, que ficam de
propósito:

- `packages/db/src/migracoes.ts`: a lista histórica das migrações, em ordem, aplicada pela posição
  (`PRAGMA user_version`). Migração que já saiu nunca é editada; a nova entra no fim. Quebrar a lista
  em arquivos só mudaria onde se lê o histórico, sem tirar ninguém do mesmo lugar: duas migrações
  novas sempre disputam a próxima posição, num arquivo ou em vários. A catraca segue impedindo que
  ela cresça sem que se note, e migração nova grande vai num arquivo próprio, como já fazem
  `MIGRACAO_ANEXOS`, `MIGRACAO_PASTAS` e `MIGRACAO_ZELADORIA`.
- `packages/mascote/src/motor/reacoes.ts`: cópia do motor do repositório do mascote, conferida byte a
  byte por `bun run confere:mascote` e trazida por `scripts/traz-mascote.ts`. Quebrá-la aqui faria a
  cópia divergir do original; se for quebrar, é no repositório do mascote.
- `apps/desktop/src/principal/inicio/main.ts`: o processo principal do app de computador. A janela,
  a bandeja, o início e o notch vivem em variáveis do módulo que vários registros (`ipcMain`, `app.on`,
  o menu) leem e trocam. Tirar partes dele para outros arquivos pede trocar esse estado por um objeto
  passado adiante, o que muda o código e não só o lugar, e o app empacotado (Mac, Windows e Linux)
  não tem prova automática que confira o resultado. Fica para um PR próprio, com o app aberto nas três
  plataformas.

## Os que ficam na catraca da sem-comentario (#743)

A #743 limpou os comentários antigos: o que o nome não dizia virou nome, a regra de negócio foi para
`docs/`, a decisão para o ADR da área, e o que guardava razão de segurança virou teste antes de sair.
Ficam na catraca, de propósito, três grupos:

- **O motor do mascote copiado** (`packages/mascote/src/motor/`): cópia byte a byte do repositório do
  mascote, conferida por `bun run confere:mascote` e trazida por `scripts/traz-mascote.ts`. Tirar os
  comentários aqui faria a cópia divergir do original. Eles saem quando a limpeza vier do repositório
  de origem, junto com a correção da #746, e a catraca desce no PR que trouxer o motor de novo.
- **Diretivas `biome-ignore`** (nos componentes da web, no `molde.css`, no `loginClaude.ts` do servidor
  e no `conteudoDeFora.ts` do motor): não são comentário, são instrução ao lint. Nos `.ts` e `.tsx`
  a regra `checagem-desligada` já as acompanha com catraca própria; a do `molde.css` fica só nesta.
  Saem quando a causa de cada uma for
  corrigida (o componente ganha o elemento semântico, a regex muda), não por esta regra.
- **A diretiva `/// <reference types="expo/types" />`** do `apps/mobile/expo-env.d.ts`: é como o Expo
  liga os tipos dele ao app, e o arquivo é gerado pelo Expo.

Shebangs (`#!/usr/bin/env bun`) não casam com a regra e ficam. Arquivo novo segue começando do zero:
diretiva nova também conta, e quem precisar de uma responde por ela no PR.

## Atualização: `adicionar_regra` também cria a regra de linhas (21/12/2026, #749)

A `adicionar_regra` aceita `tipo: "linhas"` com `limite` (sem `padrao`), como a `arquivo-grande`.
Os exemplos são números de linhas (`casa` acima do limite, `naoCasa` até ele; texto com número
também vale, porque o esquema da ferramenta tem uma lista de textos só) e passam pela mesma prova
antes de gravar. Os arquivos que já passam do limite entram na catraca com o número de linhas de
cada um: não crescem, e quem os diminui desce a catraca. O agente recebe quantos arquivos passam do
limite e quantas linhas foram para a catraca.
