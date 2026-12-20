# 0036. O Broto reage por temperamento, com agendador único e prioridade

- Status: proposto
- Data: 2026-12-11

## Contexto

O mascote tem 59 reações, `semente` por agente e chapéus 3D (PR #182). Mas na lista todos os
Brotos piscavam e olhavam juntos, e quase nenhum evento da plataforma virava reação. A decisão
de quando reagir é da plataforma, não do mascote. O briefing da #416 descreve o problema e o
mapa de eventos.

## Decisão

- **Temperamento calculado, não guardado.** `temperamento(agenteId, expressao)` é função pura e
  memorizada (`apps/web/src/ui/temperamento.ts`): perfil base da expressão, variado por um
  sorteio estável (hash FNV-1a do id): intervalo ±20%, pesos ±30%, até duas manias zeradas, no
  mínimo três gestos ociosos. Sem campo novo, sem migração.
- **Agendador único** (`ui/agendador.ts`) para a página: um `setTimeout` para o próximo prazo,
  nunca `requestAnimationFrame`. No máximo 2 Brotos em gesto ocioso ao mesmo tempo; primeiro
  prazo com atraso de 0 a 6 s. Não registra Broto menor que 24 px; não reage congelado, fora da
  tela, com a aba escondida ou com movimento reduzido. Só `parado` e `esperando` recebem gesto
  ocioso. De madrugada `boceja` e `cochila` pesam mais.
- **Um ponto de entrada, `reage`** (`ui/Broto.tsx`), com prioridade (`evento` > `ponteiro` >
  `ocioso`), intervalo mínimo (mesma reação no mesmo agente a cada 8 s; evento no mesmo agente a
  cada 1,5 s) e troca pelo temperamento. Evento vai a todos os Brotos do agente; gesto ocioso e de
  ponteiro, a um só (`so`).
- **Ponteiro** só com `(hover: hover)`, no card do agente, com pausa de 600 ms e chance do
  temperamento.
- **Eventos do SSE** passam por `uma(chave, valor, …)`, para o reenvio ao reconectar não repetir
  o gesto.
- **Privacidade.** O texto digitado só é lido no navegador para escolher o gesto (regex para riso
  e elogio). Nada vai ao servidor nem ao log.
- **Motor intocado.** Os ids do catálogo são contrato; id desconhecido é ignorado (`reage` do
  elemento devolve `false`). Reação nova se pede ao repositório do mascote.

## Consequências

- Agentes passam a parecer diferentes sem guardar nada; mudar um perfil base muda todos de uma vez.
- Um agendador só limita o custo e permite o teto de 2 gestos juntos; o preço é um módulo global
  a testar com relógio falso.
- Fora do escopo, a decidir depois: chapéu por agente (campo e migração), temperamento editável e
  o próprio modelo escolhendo o gesto.

## Nota: detalhes da aplicação

O comportamento mudou para `packages/mascote/src/comportamento` (ADR 0116). O que antes estava em
comentário no código:

- **Madrugada** é de 0h a 6h, hora local: `boceja` e `cochila` pesam 2,5 vezes e entram para todos,
  com peso 0,5, mesmo para quem não os tem na rotina.
- **Ocupado** (pensando ou trabalhando, o motor já anima a ação) só faz `confere-lista` ou
  `carregando`, a cada 20 a 40 s. **Dormindo**, só `cochila`, a cada 60 a 120 s. Com o teto de 2
  gestos juntos, o próximo espera de 1 a 3 s.
- **Rostos que entraram depois no mascote** (surpris, hilare, colere, triste, effraye, confus) usam o
  perfil do vizinho mais próximo. O sorteio estável é o hash FNV-1a de 32 bits do id e da expressão,
  semente de um gerador mulberry32. Duração de reação fora da tabela vale 2,5 s.
- **Reação da pessoa** (`daPessoa`, ao enviar uma mensagem) passa na frente da janela entre eventos e
  segura os eventos do servidor até terminar, para o riso e o elogio não se perderem. Ela nunca fica
  pendente; entre eventos pendentes, o último vence. Os intervalos contam entre chamadas, não entre os
  Brotos da mesma chamada, e a troca do temperamento vale por Broto. Com movimento reduzido só tocam
  os grupos `olhar` e `plataforma`, e nada de ocioso.
- **Envio:** o gesto do envio toca antes da resposta, para vencer os eventos do servidor; se o envio
  falha, o Broto faz `ops`, para não comemorar uma mensagem que não saiu.
- **Digitação:** `acompanha-digitacao` na primeira tecla e a cada 4 s, parando 1,5 s depois da
  última. Se a primeira tecla acorda o agente, o gesto espera 600 ms, o tempo do Broto abrir os olhos
  no `<broto-pet>`; `para` (campo desmontado ou mensagem enviada) cancela essa espera.
- **Eventos do servidor:** a execução vista pela primeira vez já adiante (página recarregada) não
  reage; a tarefa reaberta reage de novo quando for concluída; a espiadinha vai a até 2 Brotos
  visíveis de outros agentes.
