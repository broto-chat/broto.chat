# 0197. Exemplos obrigatórios também nos projetos de clientes, a partir de 1º de abril de 2027

- Status: aceito
- Data: 2026-12-21
- Relacionados: 0159 (forma do código, item 4), 0196 (contrato que nasce no cliente)

## Contexto

O ADR 0159 tornou os exemplos (`casa` e `naoCasa`) obrigatórios no broto.chat e deixou uma
transição nos projetos de clientes: regra antiga sem exemplo continua valendo, e `verificar_projeto`
só avisa. Ficou para um ADR próprio o prazo para acabar a transição. Desde o 0159, toda regra nova
já nasce com exemplos (`adicionar_regra` exige e roda a prova), e desde o 0196 o contrato que nasce
num cliente também. Sobram as regras escritas à mão antes disso.

## Decisão

1. **Prazo: 31 de março de 2027, no horário de Brasília.** Até o fim desse dia, regra sem exemplos é
   aviso. A partir de 1º de abril de 2027, `verificar_projeto` (e o `verificar_pr`, que usa a mesma
   conferência) valida o contrato com `exigeExemplos`: regra sem exemplos deixa o contrato inválido,
   a verificação falha e o PR não sai.
2. **O caminho até lá.**
   - `adicionar_regra` já exige os exemplos e roda a prova antes de gravar (0159).
   - O contrato que nasce já vem com as regras de base, todas com exemplos (0196).
   - Cada `verificar_projeto` que encontra regra sem exemplo lista quais são, mostra o formato e diz
     a data em que o aviso vira falha. O agente que mexe no projeto acrescenta os exemplos no mesmo
     PR; como o `broto.json` é arquivo de confiança (0092), quem aprova é a pessoa.
3. **Uma data só, no código.** `PRAZO_DOS_EXEMPLOS` e `exemplosObrigatorios(agora)` ficam em
   `packages/tipos/src/contrato.ts`. O motor recebe a hora de agora como parâmetro da verificação, e
   os testes conferem os dois lados do prazo sem depender do relógio.

Por que três meses: dá a cada projeto ativo várias rodadas de `verificar_projeto` com o aviso, e a
correção é pequena (duas listas por regra). Mais tempo só adia a mesma correção; menos pegaria
projeto parado sem aviso nenhum.

## Consequências

- Projeto de cliente que ficar parado até depois do prazo volta com o contrato falhando. A mensagem
  diz qual regra e o que falta, e a correção é no `broto.json`.
- `adicionar_regra` continua lendo um contrato antigo sem exemplos, para não travar quem quer
  acrescentar regra; a falha aparece na verificação.
- Depois do prazo, a regra vale igual no broto.chat e nos clientes, e a opção `exigeExemplos` pode
  virar o padrão num PR próprio.
