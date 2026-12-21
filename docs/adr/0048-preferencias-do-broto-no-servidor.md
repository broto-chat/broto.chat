# 0048. Preferências do Broto ficam no servidor, por pessoa

- Status: substituído pelo 0052
- Data: 2026-12-12
- Tarefa: #788 (plano na #786)

## Contexto

O Broto aparece em três lugares: no app web, no Electron e no notch do Mac. A pessoa escolhe tamanho,
se os olhos seguem o mouse, o quanto ele reage, chapéu, rosto e cor. Guardar isso em cada lugar faria
os três se desencontrarem.

## Decisão

- O servidor é a fonte única. Uma linha por pessoa (tabela `broto_prefs`), valendo em todos os
  workspaces dela, não por workspace.
- `GET /api/broto/prefs` e `PUT /api/broto/prefs` (login obrigatório). Formato `broto:prefs:v1`:
  `{ tamanho, olhosSeguem, reacoes, chapeu, rosto, cor }`. O PUT troca tudo e recusa campo desconhecido
  ou fora do formato (400).
- Valores fechados: `tamanho` pequeno|medio|grande, `reacoes` todas|poucas|nenhuma. `chapeu`, `rosto` e
  `cor` são ids do catálogo (`[a-z0-9-]`, até 32) e `cor` aceita também `#rrggbb`. O servidor não
  guarda o catálogo (`reacoes.js`, ESM sem DOM, compartilhado entre app e notch); só confere o formato,
  para o catálogo crescer sem mudar o servidor. Id que o cliente não conhece cai no padrão do cliente.
- Ao gravar, o servidor avisa pelo SSE (`broto-prefs`, com a pessoa e as preferências) em todos os
  workspaces dela. O filtro entrega o aviso só à própria pessoa.
- Sem rede, cada cliente usa a última cópia local e o padrão.

## Consequências

- Mudar na prévia do app muda o notch na hora.
- Uma pessoa só vê as preferências dela; nenhum dado de outra pessoa passa pelo aviso.
- Campo novo vira `v2` e migração no servidor.

## Atualização (#917): aparência só por agente

Chapéu, cor do chapéu, rosto e cor deixam de ser preferência da pessoa e passam a ser do agente. A migração leva o que a pessoa tinha em `broto_prefs` para os agentes ainda no padrão dos workspaces em que ela é dona (um chapéu global migrado vai para todos esses agentes); quem não é dona perde a escolha antiga; cor de paleta, `automatico` e rosto fora dos ids do mascote (`EXPRESSOES_BROTO`) não migram.

### Chapéus oferecidos (#917, 13/12)

O app oferece só `nenhum`, `natal` e `bruxa`. `bone`, `gorro`, `cartola`, `palha` e `festa` existem no código do mascote, mas não de verdade: saem da lista (`CHAPEUS_BROTO_FORA` em `packages/tipos`, só para o `scripts/confere-mascote.ts` comparar). Uma migração leva qualquer agente com um desses chapéus para `nenhum`, com a cor do chapéu em `natural` (a coluna `chapeu_cor` saiu depois, no #494). A estação 31/12 deixa de dar `festa`.

## Atualização: o que sobrou desta decisão (21/12/2026)

Nada da decisão acima está mais no código. O ADR 0052 (#494) tirou `GET` e `PUT /api/broto/prefs`, o aviso `broto-prefs`, o `reacoes.js` e a tabela `broto_prefs` (a migração faz `DROP TABLE broto_prefs`, junto com as colunas `cor_livre` e `chapeu_cor` dos agentes). A aparência é só do agente: cor (as 13 do mascote) e chapéu, e o rosto é automático.

Na seção dos chapéus acima, `CHAPEUS_BROTO_FORA` nunca existiu no código. O que vale é `CHAPEUS_BROTO` (`nenhum`, `natal`, `bruxa`, em `packages/tipos/src/aparencia.ts`), e o `scripts/confere-mascote.ts` confere que ele é um subconjunto dos chapéus do mascote. A migração para `nenhum` e o fim do `festa` em 31/12 continuam valendo.
