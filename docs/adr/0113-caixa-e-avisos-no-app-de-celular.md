# 0113. Caixa e avisos no app de celular

Data: 16/12/2026 · Estado: aceito

## Contexto

O app de celular (ADR 0112) já entra e conversa. O motivo principal de levar o broto no bolso é decidir rápido o que um agente pede e saber quando algo precisa de você, mesmo com o app fechado. No navegador isso é Web Push (ADR 0073); no app nativo, o iPhone e o Android só entregam aviso pelos serviços deles (APNs e FCM).

## Decisão

- Aba Caixa no app: o que pede você em cima, com Recusar e Aprovar ali mesmo, e as novidades embaixo. Pedido que não volta atrás (o servidor marca `irreversivel`) se aprova segurando até a barra encher, com vibração; o tempo segurado vai ao servidor, que confere o mínimo. Pergunta e pedido de conversa alheia abrem a conversa em vez de decidir na lista. A decisão vai com `onde: 'celular'`.
- Avisos: o app pede licença, pega o token do aparelho no Expo e manda para `POST /api/push/app` (e `DELETE` ao sair). O token fica na mesma tabela das inscrições de Web Push, com o prefixo `expo:` no lugar do endereço, sem migração nova.
- O envio usa o serviço de push do Expo, que repassa ao APNs e ao FCM. Vai a mesma coisa que vai no Web Push: o título e a primeira linha do aviso, e o caminho a abrir. Token que o serviço diz não existir mais é apagado; sem rede, nenhum token é apagado e o próximo aviso tenta de novo.
- A regra de quem recebe é a mesma do e-mail e do Web Push (preferências, silêncio, quem vê o quê). O aviso de pedido de ok passa a levar à Caixa.
- Tocar no aviso abre a conversa ou a Caixa no app.

## Consequências

- O título e a primeira linha do aviso passam pelo serviço do Expo, como já passam pelo do Google ou da Apple no Web Push.
- Sem o projeto do EAS ligado ao app (`eas init`), o build de desenvolvimento não tem token e segue sem aviso.
- Resposta de agente numa conversa direta ainda não avisa (só menção, pedido, falha e entrega, como na web); fica para depois, com a preferência própria.
