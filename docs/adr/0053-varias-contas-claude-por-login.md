# 0053. Várias contas Claude por login, cada uma na sua pasta, e o motor alternando entre elas

- Status: aceito
- Data: 2026-12-14
- Relacionados: 0028 e 0029 (contas de IA), 0052 (o PR do mascote, que também traz migração)

## Contexto

As contas de IA (0028, 0029) existiam na tela e no banco, mas o motor não as usava: ele só lia as
chaves antigas do cofre (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) e o login do Claude Code da máquina.
Quem instala o broto.chat num servidor próprio quer entrar com a própria conta Claude (Pro ou Max),
às vezes mais de uma, e não quer que o trabalho pare quando uma delas chega no limite.

Cada pessoa roda o seu broto.chat e entra com a sua conta. A Anthropic não permite que um produto de
terceiros ofereça login do Claude.ai, guarde ou repasse o token dessa assinatura. Por isso o login é o
do próprio Claude Code, e o broto fica fora do caminho do token.

## Decisão

1. **O login é o do `claude`.** "Adicionar conta › Conta Claude" roda `claude auth login --claudeai`
   numa pasta nova e mostra o endereço da Anthropic que o `claude` imprime. A pessoa entra na página
   da Anthropic e cola o código; o servidor repassa o código ao `claude` pela entrada padrão e não o
   guarda nem registra em lugar nenhum. Só vale endereço `https://` de claude.ai, claude.com ou
   console.anthropic.com; qualquer outro é ignorado, e sem endereço da Anthropic a entrada falha.
2. **Uma pasta por conta.** `<DATA_DIR>/contas-ia/<id>`, modo 700, usada como `CLAUDE_CONFIG_DIR`.
   O `claude` guarda o login dele lá. O broto nunca lê essa pasta. Conta nova entra numa pasta
   temporária (`entrando-<id>`), que só vira a da conta quando o login dá certo.
3. **Ambiente limpo.** Ao rodar o `claude` de uma conta, saem do ambiente toda chave, token, endereço
   ou nuvem que faria o `claude` pensar com outro login (`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`,
   `ANTHROPIC_BASE_URL`, `CLAUDE_CODE_OAUTH_*`, `CLAUDE_CODE_USE_*`, `CLAUDE_CONFIG_DIR` e afins).
   `BROWSER=none`, porque no servidor não há navegador: o `claude` só imprime o endereço.
4. **Quem confirma é o `claude auth status --json`.** A conta só existe com `loggedIn: true`, saída 0
   e `authMethod: claude.ai`. E-mail e plano vêm daí, validados. Qualquer outra coisa é falha, e a
   pasta da tentativa é apagada.
5. **Travas da entrada.** No máximo 4 entradas ao mesmo tempo no servidor; cada uma vale 15 minutos;
   o código tem até 2000 caracteres, uma linha, sem espaço ou caractere de controle; status e saída
   morrem em 10 segundos. Só quem começou a entrada a vê e continua. A mesma conta Claude (mesmo
   e-mail) não entra duas vezes no workspace. Uma entrada que falhou fica 5 minutos em memória, para
   a tela que pergunta depois saber o motivo.
6. **Entrar de novo** usa a mesma pasta. A tela confere o login das contas Claude no máximo a cada
   10 minutos: sem login vira "acesso recusado"; com login de volta, volta a "pronto".
7. **Remover** roda `claude auth logout` (o melhor possível) e apaga a pasta quando o prazo de
   Desfazer acaba.
8. **O motor alterna.** Cada chamada pede ao servidor a conta: a fixa do agente, se houver, ou a
   primeira da ordem que está pronta (ou cujo limite já passou). Limite, crédito, login expirado ou
   conta desconectada marcam a conta e a chamada segue na próxima, com um passo "Trocou para a conta
   X". Conta fixa indisponível não cai para outra. Sem conta do provedor (ou todas pausadas), vale o
   caminho antigo: chave do cofre ou login da máquina.
9. **Chaves de API continuam.** "Chave da Anthropic" e "Chave da OpenAI" entram no mesmo rodízio,
   com a chave no cofre como antes.
10. **Esforço** do agente vai para o Claude Code como `--effort` (baixo, médio, alto).

## Consequências

- Um servidor serve várias contas sem misturar logins; cada pasta é isolada pelo modo 700 e pelo
  ambiente limpo.
- O uso pela assinatura segue as regras da conta de cada pessoa. Desde 15/06/2026, o uso do Claude
  Code por programas conta no crédito de Agent SDK dessa assinatura.
- Reiniciar o servidor cancela entradas em andamento (estão só em memória); as contas prontas não
  mudam.
- A migração `agentes.conta_ia_id` e a do PR do mascote (0052) mexem na mesma lista: quem entrar
  depois ajusta os índices relativos do teste de migrações.
