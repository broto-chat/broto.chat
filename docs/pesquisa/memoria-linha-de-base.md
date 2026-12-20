# Memória: linha de base de avaliação (12/12/2026, #676)

Conjunto fixo em `packages/motor/src/avaliacao/memoria` (33 lembranças, 36 perguntas: 28 com resposta, 5 de fato trocado, 8 sem resposta). Roda no `bun test`, sem rede. A busca híbrida usa vetores falsos (saco de palavras). As lembranças estão em ordem de gravação, a mais nova por último; num fato trocado, a versão nova vem depois da velha. Pergunta sem resposta espera nenhum id: nada deve passar do corte.

| busca | acerto no topo | entre os 5 primeiros | novo acima do velho (fato trocado) |
| --- | --- | --- | --- |
| texto (FTS5) | 22/28 | 26/28 | 1/5 |
| híbrida | 20/28 | 26/28 | 2/5 |

Achados que a #540 e a #298 devem melhorar:

- Fato trocado: a lembrança nova aparece, mas quase nunca acima da velha. A busca não conhece a idade.
- Sem resposta: a busca de texto sempre devolve algo (palavras de ligação casam). Pontos do topo: 6,77 com resposta contra 2,11 sem. Falta um corte.
- A curadoria só protege o que ela mesma juntou. Proteger o que a pessoa escreveu depende da origem da mensagem (#530 e #531).

Ainda falta o script com modelo (lembrar, dizer "não sei", não inventar), fora do CI.
