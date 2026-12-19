# 0100. Limite da conta reconhecido, ferramentas à vista e erro que chega ao dono

- Status: aceito
- Data: 2026-12-15
- Relacionados: 0096 (ponte que espera), 0097 (área de trabalho)

## Contexto

Um agente no computador da própria pessoa (macOS) parou de mexer na tela. Cada execução terminava
com "O Claude Code não conseguiu terminar" e nada mais. No registro do servidor, todas as falhas
eram a mesma saída do CLI: status 429, `api_error: "usage_limit_reached"` e o texto
"You've hit your weekly limit · resets Dec 16 at 7pm (America/Maceio)". O classificador não via
limite ali ("hit your limit" pedia as palavras coladas e o 429 não era lido), então tratava como
falha genérica: sem rodízio para outra conta, sem dizer quando volta.

Numa execução anterior, sem erro, o agente respondeu que não tinha ferramentas de tela. O Claude
Code adia ferramentas de MCP atrás de uma busca quando há muitas; o modelo não buscava e concluía
que elas não existiam. O texto do sistema também descrevia sempre uma área de trabalho Linux,
mesmo num Mac emprestado.

E o motivo real de uma falha do provedor só aparecia no arquivo de registro, que quase ninguém abre.

## Decisão

1. **429 é limite.** Status 429, `usage_limit_reached` ou "hit your weekly/daily limit" viram
   `limite_esgotado`; a conta entra no rodízio como qualquer outro limite.
2. **A hora de volta por extenso.** "resets Dec 16 at 7pm (America/Maceio)" e "resets 7:30pm (UTC)"
   viram `voltaEm`, no fuso que o próprio CLI dá. Sem fuso conhecido, fica sem hora.
3. **Ferramentas do broto sempre à vista.** O Claude Code roda com `ENABLE_TOOL_SEARCH=false`, e o
   texto do sistema diz que as ferramentas aparecem com o prefixo `mcp__broto__`.
4. **O computador como ele é.** O texto do sistema descreve a área de trabalho Linux só em máquina
   Linux; em macOS e Windows diz que são os apps de quem emprestou e que o navegador do agente é
   dele.
5. **O motivo vai ao relatório de erros.** Toda falha de conta de um provedor entra no relatório de
   erros do workspace, já sem segredos e cortada em 500 caracteres. O dono baixa o relatório em
   Configurações › Workspace, e a mensagem genérica do chat aponta para lá. O chat continua sem o
   texto cru.

## Consequências

- Com o limite semanal batido e sem outra conta válida, o chat diz que o limite acabou e quando
  volta, em vez de uma falha sem motivo.
- Todas as ferramentas do broto entram no contexto de cada execução do Claude Code: algumas
  centenas de tokens a mais por vez, em troca de o agente nunca achar que não as tem.
- A leitura da hora depende do formato do texto do CLI; se ele mudar, perde-se só a hora de volta,
  não o reconhecimento do limite.

## Detalhes do erro de conta

- O texto cru do provedor (ou a saída do CLI) fica no campo `bruto` do `ErroDeConta`, fora da
  mensagem e do JSON, e só vai ao log passado pelo `redige`.
- A mensagem curta evita as palavras do reenvio automático do motor: erro de conta não passa sozinho
  em segundos. Pela API HTTP, só chave recusada, login vencido e crédito viram erro de conta; o
  limite por minuto (429) e o erro do servidor seguem como erro temporário, que o motor reenvia.
- Na hora de volta por extenso, um mês anterior ao de hoje é do ano seguinte, e só a hora, já
  passada hoje, é amanhã. A hora mostrada é a do fuso do workspace; sem fuso, a do servidor (UTC).
