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
