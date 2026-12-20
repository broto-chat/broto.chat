# 0071. Conversas pelo Telegram

- Status: aceito
- Data: 2026-12-15
- Relacionados: 0057 (integrações), tokens pessoais

## Contexto

Longe do computador, as pessoas querem pedir algo a um agente e receber a resposta no app de
mensagens que já usam. O app web no celular funciona, mas precisa estar aberto, e um broto local
ou numa VPS sem domínio não manda notificação para o celular.

## Decisão

1. **Um bot por workspace, do próprio time.**
   - Quem cuida do workspace (`workspace.ajustes`) cria o bot no @BotFather e cola o token em
     Configurações › Apps › Integrações.
   - O servidor confere o token com `getMe` e guarda cifrado entre os segredos do workspace. O
     token nunca volta para a tela.
   - Ligar e tirar o bot entra no rastro.
2. **Long polling, sem endereço público.** O servidor lê o bot com `getUpdates` (até 25 s por
   pedido), então funciona num broto local e numa VPS sem domínio. Só precisa sair para
   `api.telegram.org`. Na subida, os bots guardados voltam a ser lidos.
3. **Cada pessoa liga o próprio chat, por um link.**
   - "Ligar meu Telegram" gera um `t.me/<bot>?start=<código>`, de uso único e válido por 15
     minutos, para um agente com quem ela pode falar.
   - Ao tocar em Começar, o chat fica ligado à pessoa, ao agente e à conversa direta dela com
     ele.
   - Ligar o mesmo chat de novo troca a ligação.
   - Um chat que ninguém ligou recebe só o caminho para ligar.
   - Só chat privado conta. Mensagem e botão vindos de grupo ou canal são ignorados, sem
     resposta: lá qualquer pessoa pode escrever ou apertar em nome de quem ligou.
4. **Pelas mesmas rotas e permissões do app.**
   - Ligar cria um token pessoal chamado "Telegram" para a pessoa, guardado cifrado.
   - O que ela escreve no chat entra em `POST /conversas/:id/mensagens` com esse token. Valem as
     mesmas regras de quem escreve no app: falar com o agente, conversa arquivada e o resto.
   - O token aparece na conta dela e pode ser revogado. Revogar ou desligar o chat corta a
     ligação na hora.
5. **O que volta ao chat:**
   - as respostas do agente nessa conversa (fora de threads), em pedaços que cabem no Telegram;
   - os pedidos de ok das execuções dela, com Aprovar e Recusar, que decidem pela rota de
     aprovações com o mesmo token (`onde: telegram`);
   - pedidos irreversíveis, de chave ou senha (`cofre_pedir`), perguntas (`perguntar`) e ajuda
     na tela não têm botão: vão com o link para decidir no broto.chat. O Telegram só aceita
     botão de link com https; sem https, o endereço vai no texto.

## Consequências

- Tudo fica registrado na conversa direta no app. O Telegram é só mais uma porta para ela.
- O Telegram vê o texto das conversas que passam por ele.
- Grupos do Telegram, arquivos e voz ficam para depois.
- Um servidor sem saída para a internet não liga o bot: o token é recusado ao conferir.
