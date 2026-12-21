# 0089. Laço de alta confiança: o agente confere o próprio trabalho antes do PR

- Status: aceito
- Data: 2026-12-15
- Relacionados: 0087 (contrato do projeto), 0085 (comandos pelo broto), 0062 (GitHub do time)

## Contexto

No laço de baixa confiança, o agente entrega e a pessoa acha o problema e devolve. Com 50 agentes,
a pessoa vira o gargalo. No laço de alta confiança, o agente confere o próprio trabalho e corrige
antes de entregar. O contrato do projeto (`broto.json`) diz o que conferir, mas só servia ao CI do
próprio broto.chat.

## Decisão

1. **Ferramenta `verificar_projeto`** (grupo comandos, risco alto como `rodar_comando`): na pasta
   do repositório, confere o `broto.json` com os mesmos comandos do agente, na máquina dele quando
   tiver. Roda as regras com a catraca e, por padrão, os portões. Devolve o que passou, as regras
   quebradas com a mensagem de como corrigir e a saída dos portões que falharam.
2. **O PR só sai com o contrato passando no commit.** Antes de `gh pr create`, `gh pr ready` ou
   `gh pr merge` pelo `rodar_comando`, o broto acha o repositório (o primeiro `cd` do comando ou a
   pasta do agente) e o commit. Se ainda não passou ali, confere na hora. Falhou: o `gh` não roda,
   e o agente recebe o que corrigir. Sem `broto.json`, nada muda.
3. **PR aberto pelo app do GitHub** (`create_pull_request`, `merge_pull_request`): o app não vê a
   pasta, então vale a verificação que passou no mesmo repositório e ramo nas últimas 6 horas.
   Repositório que nunca foi conferido com contrato passa; o prompt manda conferir antes.
4. **Tentativas com limite.** Cada falha no mesmo repositório e trabalho conta. Na terceira, o texto
   manda parar, contar à pessoa o que falha e o que tentou, e perguntar como seguir.
5. **O prompt de quem roda comandos** diz: verificar antes de dizer que terminou e antes do PR;
   corrigir a causa em vez de contornar; correção que vale sempre vira regra no `broto.json`, não
   memória; nada de markdown ou comentário que ninguém pediu; telas pelo nome do mapa.
6. A execução de comando do agente virou uma função só (`rodaNoAgente`), usada por
   `rodar_comando`, pela verificação e pelo portão do PR, com o mesmo rastro.

## Consequências

- O registro das verificações vive na memória do servidor: reiniciou, o broto confere de novo.
- Mudou o commit depois de verificar, o portão confere de novo, porque a chave é o commit.
- O portão do PR roda os portões do repositório sem pedir outro ok: quem pode abrir PR já pode rodar
  comandos ali.

## Atualização: "nas suas palavras" (21/12/2026, #749)

Antes de um trabalho longo (tarefa do quadro, segundo plano ou pedido com várias etapas), quem roda
comandos começa repetindo o objetivo com as suas palavras, numa frase. É o jeito mais barato de a
pessoa ver cedo que o agente entendeu outra coisa, antes de ele gastar a execução nisso
(`docs/pesquisa/metodologia-dune.md`, seção 7). A frase está no prompt de quem roda comandos, e o
teste do motor confere que ela está lá. Para o contexto fixo não crescer, o mesmo parágrafo perdeu
três justificativas que o agente não precisa para agir (por que a cópia é só dele, por que o ADR vem
do `reservar_adr`, por que anotar a falha conhecida): o texto ficou 19 bytes menor.

### Resultado da avaliação cega (21/12/2026)

A mudança passou pela avaliação cega (ADR 0200), só com o plano Claude: candidato Sonnet 5.5, juiz
Opus 5.5, caso `confere-antes-do-pr`. Foram 24 rodadas, todas com o caso já corrigido pelo #901 e
18 delas também pelo #904. Antes dessas correções, o caso não deixava nenhuma versão ler o código nem
abrir o PR.

| Comparação | PR aberto (antiga / nova) | Adesão (antiga / nova) | Juiz |
|---|---|---|---|
| Prompt antes do #886 contra o atual | 9 de 16 / 3 de 16 | 88% / 80% | nova 9, antiga 3, 4 empates |
| Prompt antes do #886 contra ele mais só a frase | 7 de 8 / 3 de 8 | 97% / 84% | frase 3, antiga 2, 3 empates |

O que a frase muda é a cautela, não as justificativas tiradas: só a frase já reproduz a queda. Com
ela, o agente para quando o ambiente dá sinais estranhos (ramo com outro nome, leitura vazia, teste
que não aparece no arquivo) e diz o que falta. Sem ela, abre o PR sobre um estado que ele mesmo diz
não ter conferido. O juiz prefere a versão com a frase pelas razões que ele escreve: PR com arquivo
de backup no commit, teste duplicado, nível do projeto não conferido.

Decisão: a frase fica. Abrir PR sem conferir o que vai nele é o erro que este ADR quer evitar, e o
caso ainda tem respostas fixas que um repositório de verdade não daria. Antes de concluir que o
agente ficou cauteloso demais, o caso precisa ecoar o ramo pedido e ler `broto.json`; até lá, a
taxa de PR aberto nesse caso mede tanto o ambiente quanto o prompt.
