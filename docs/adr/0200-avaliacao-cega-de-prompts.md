# 0200. Avaliação cega de prompts e habilidades dos agentes

- Status: aceito
- Data: 2026-12-21
- Relacionados: 0091 (correção vira regra), 0156 (verificador independente)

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
   - **Outro fornecedor.** `avalia` recusa juiz do mesmo fornecedor que o candidato.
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
   chaves do `packages/config`) e grava o resultado em JSON (padrão `prova/avaliacao.json`, fora do
   git): quando, caso, versões, candidato, juiz, cada rodada com a adesão de cada lado e os dois
   julgamentos com o motivo, o placar e a adesão em porcentagem.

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
