# 0200. Avaliação cega de prompts e habilidades dos agentes

- Status: aceito
- Data: 2026-12-21
- Relacionados: 0091 (correção vira regra), 0156 (verificador independente), 0053 (contas Claude por
  login), 0085 (ponte do broto)

## Contexto

Mudar o prompt de quem roda comandos ou uma habilidade dos agentes do broto era decidido lendo o
texto. Não havia como dizer se a versão nova faz o agente trabalhar melhor. Times que avaliam
agentes em escala chegaram a cinco cuidados (`docs/pesquisa/metodologia-dune.md`, seção 7): o
candidato não sabe que é avaliado, o juiz é de outro fornecedor, a ordem A/B se inverte, há ao menos
duas rodadas, e a adesão é conferida no rastro, não no que o agente diz de si.

## Decisão

1. **Lógica pura em `packages/motor/src/avaliacao/cega/avaliacaoCega.ts`.** `avalia` recebe o caso,
   as duas versões, o candidato e o juiz como `Provedor` (a mesma interface do motor), e devolve o
   resultado. Sem rede nos testes: candidato e juiz são falsos injetados.
2. **Os cinco cuidados, no código e não na disciplina de quem roda:**
   - **Cego.** O candidato recebe só a versão como texto do sistema e o pedido. `avalia` recusa o
     caso se o pedido, uma ferramenta, uma resposta de ferramenta ou uma versão disser que há uma
     avaliação (`denunciaAvaliacao`). O juiz vê "Resposta 1" e "Resposta 2", nunca o nome da versão.
   - **Outro fornecedor.** O juiz é de outro fornecedor. No mesmo fornecedor, só com outro modelo,
     marcado no resultado (ver "Só com o plano Claude"). Mesmo fornecedor e mesmo modelo, `avalia`
     recusa.
   - **Ordem invertida.** Cada rodada é julgada duas vezes, A primeiro e B primeiro. A rodada só tem
     vencedor se os dois julgamentos concordam; um juiz que prefere a primeira posição dá empate.
     A ordem em que as versões rodam também alterna entre as rodadas.
   - **Ao menos duas rodadas.** Pedir menos roda duas.
   - **Adesão no rastro.** O caso diz o que o agente precisa fazer, em critérios sobre as chamadas de
     ferramenta: `usa` (com `antesDe`), `naoUsa` e `argumento` (uma regex sobre um campo). O texto do
     agente não conta: dizer que rodou não é rodar.
3. **O caso** é um JSON com `id`, `pedido`, `ferramentas` (nome, descrição e parâmetros, como o motor
   as manda), `respostas` (o que cada ferramenta devolve; padrão "ok") e `adesao`. As ferramentas não
   rodam de verdade: o candidato recebe a resposta do caso, até 8 passos.
4. **O script `scripts/avaliacao.ts`** liga os provedores de verdade (`anthropic` e `openai`, com as
   chaves do `packages/config`, e `claude-code`, com o login do plano) e grava o resultado em JSON (padrão `prova/avaliacao.json`, fora do
   git): quando, caso, versões, candidato, juiz, cada rodada com a adesão de cada lado e os dois
   julgamentos com o motivo, o placar e a adesão em porcentagem.

## Só com o plano Claude

O dono do projeto tem só a assinatura do Claude: nem chave de API, nem conta em outro fornecedor. Do
jeito que estava, a avaliação não rodava para ele. Por isso:

1. **Fornecedor `claude-code:<modelo>`**, para candidato e juiz. Usa o provedor de assinatura do motor
   (o Claude Code em `claude -p`, com o login do plano e sem as variáveis de chave), achado pelo
   `CLAUDE_BIN` do `packages/config`. O uso por programa conta no crédito de Agent SDK da assinatura
   (ADR 0053): uma avaliação gasta do plano.
2. **O rastro continua de verdade.** O Claude Code roda o próprio laço e não devolve as chamadas. As
   ferramentas do caso vão a ele por MCP: a avaliação sobe um servidor HTTP local (`ponteDoCaso.ts`,
   só em 127.0.0.1, com token), que lista as ferramentas do caso, responde com as `respostas` do caso
   e grava cada chamada. Esse registro é o rastro da adesão. As ferramentas próprias do Claude Code
   (terminal, arquivos, web, subagentes) ficam desligadas pelo mesmo caminho da ponte do broto: ele só
   alcança as ferramentas do caso. Candidato e juiz rodam numa pasta temporária vazia; o juiz recebe
   uma ponte sem ferramentas, só com as duas respostas. Os testes usam ponte e provedor falsos.
3. **Juiz do mesmo fornecedor, com outro modelo.** É a única forma de julgar com um só plano. O risco
   é o juiz gostar do estilo da casa. O que segura:
   - a adesão é objetiva e não passa pelo juiz: vem das chamadas que chegaram à ponte;
   - o juiz é outro modelo, nunca o mesmo do candidato (mesmo modelo é recusado; `claude-code` e
     `anthropic` contam como o mesmo fornecedor);
   - o juiz continua cego (vê "Resposta 1" e "Resposta 2") e a ordem continua invertida;
   - o resultado leva `juizDoMesmoFornecedor: true` e o resumo avisa que, nesse caso, a adesão pesa
     mais que o placar.

## Como usar

```sh
ANTHROPIC_API_KEY=... OPENAI_API_KEY=... bun scripts/avaliacao.ts \
  --caso packages/motor/src/avaliacao/cega/casos/confere-antes-do-pr.json \
  --a prompt-atual.md --b prompt-novo.md \
  --candidato anthropic:<modelo> --juiz openai:<modelo> --rodadas 2
```

- `--a` e `--b` são arquivos com o texto do sistema de cada versão (o prompt inteiro de quem roda
  comandos, ou o mesmo prompt com a habilidade trocada).
- `--candidato` e `--juiz` são obrigatórios, no formato `fornecedor:modelo` (`anthropic` ou `openai`): o
  script não escolhe modelo por quem roda.
- Só com o plano: `--candidato claude-code:<modelo> --juiz claude-code:<outro-modelo>`, sem chave.
  Se o `claude` não estiver no PATH, aponte `CLAUDE_BIN`. O limite de 8 passos não vale aqui: o
  laço é do Claude Code.
- `OPENAI_BASE_URL` aponta para outro endereço compatível com a API da OpenAI, se o juiz for outro.
- Custo: por rodada, até 8 chamadas do candidato por versão e 2 do juiz. Duas rodadas, uns 36 pedidos.
- Leia o placar junto com a adesão: uma versão que vence no juiz mas cai na adesão escreve melhor e
  trabalha pior.

## Consequências

- Mudança de prompt ou habilidade que se diz melhor pode trazer o resultado da avaliação no PR.
- Um caso cobre um comportamento. Casos novos entram em `casos/`, cada um com a adesão que prova o
  comportamento pedido.
- O juiz continua sendo um modelo: concordar nas duas ordens reduz o viés de posição, não o de gosto.
  A adesão é a parte determinística.
