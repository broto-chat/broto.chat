# 0139. As Reuniões seguem o Google Agenda de cada pessoa e avisam na hora, com o gravar a um toque

Data: 16/12/2026 · Estado: aceito (amplia o ADR 0138)

## Contexto

Com as reuniões transcritas (ADR 0138), faltava o que faz a pessoa lembrar de gravar: saber que a reunião começou. Ferramentas como o Granola seguem a agenda e oferecem gravar na hora, já com o nome da reunião e quem foi convidado. A maioria dos times usa o Google Agenda.

## Decisão

1. **Cada pessoa liga a própria agenda**, nas Reuniões, pela conta Google: OAuth com PKCE, só leitura dos eventos (`calendar.events.readonly`) e o e-mail. O `state` vale uma vez, por 10 minutos, e só volta pelo navegador que pediu (cookie preso a ele). A chave de renovar fica cifrada no cofre do workspace, com um nome por pessoa (`agenda-google:<pessoa>`), lido só por esse nome: agente nenhum chega nela. Desligar revoga no Google e apaga a chave.
2. **O app do Google é do servidor**: `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`, com a volta em `PUBLIC_URL/api/agenda/google/volta`. Sem eles, a agenda simplesmente não aparece.
3. **A tela mostra as próximas 24 horas**, com "Entrar e gravar" (abre a chamada e grava) ou "Gravar", e "Abrir" no que já tem reunião gravada. Os eventos ficam guardados por 2 minutos no servidor.
4. **Na hora, um aviso.** A cada 30 s o servidor olha as agendas ligadas e, de 5 minutos antes até 5 minutos depois do começo (no começo era 1 minuto antes; ver a nota), avisa uma vez cada reunião de verdade: com hora, sem recusa e com link de chamada ou outra pessoa convidada. O aviso vai só para quem tem a agenda (SSE): no app, uma faixa no topo com "Entrar e gravar" e "Só gravar"; fora de foco, uma notificação do sistema.
5. **O gravar é sempre um toque da pessoa.** O navegador só libera o som da chamada com um gesto, então o broto não começa sozinho; e o som da chamada é pedido antes de tudo, inclusive antes de abrir a janela da chamada, que gastaria o gesto.
6. **A reunião gravada de um evento leva o título, o link e os participantes dele**, que entram no pedido do resumo.

## Consequências

- Cada servidor precisa do próprio app OAuth no Google Cloud. Enquanto o app não passa pela verificação do Google, a tela de consentimento avisa que o app não foi verificado e aceita até 100 pessoas de teste.
- Outlook e outras agendas ficam para depois; o evento já guarda o provedor.
- O aviso depende do app ou da aba abertos: sem o broto aberto, a reunião passa sem aviso.
- O notch do Mac ainda não mostra o aviso de reunião. (Atualização 21/12/2026: mostra desde o ADR 0140; o aviso `reuniao-comecando` vira convite no notch.)

## Notas

- A chave de renovar só vem quando o pedido leva `access_type=offline` e `prompt=consent`; sem o consentimento de novo, o Google não a manda numa segunda ligação.
- O e-mail da conta sai do `id_token` sem conferir a assinatura: ele chega na resposta da troca do código, direto do Google por TLS, e só serve para mostrar qual conta está ligada.
- Os eventos lidos vão da meia-noite do servidor até 24 horas à frente.
- Perguntar de que workspace é um `state` (para a volta saber onde mostrar o erro) não o gasta; só a troca do código gasta.
- O aviso de reunião passou a começar 5 minutos antes do começo (`AVISO_REUNIAO_ANTES_MS`), não 1 minuto, com o ciclo da reunião (ADR 0155, #717); o fim continua 5 minutos depois. O item 4 da decisão foi corrigido em 21/12/2026 para dizer o mesmo.
