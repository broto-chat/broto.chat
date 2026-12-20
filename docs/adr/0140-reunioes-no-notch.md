# 0140. As reuniões no notch: gravando, convite para gravar, chamada identificada e notas prontas

Data: 17/12/2026 · Estado: aceito (amplia os ADRs 0039, 0138 e 0139)

## Contexto

As reuniões (ADR 0138) e a agenda (ADR 0139) viviam só na página do broto. Durante uma chamada, a pessoa está na janela da chamada, não no broto: o notch do Mac é onde ela olha sem sair do que está fazendo. Ferramentas como o Granola mostram ali que estão gravando, avisam a reunião da agenda e notam quando uma chamada começou.

## Decisão

1. **O notch mostra a reunião, quem grava é a página.** O microfone e o som da chamada continuam na página do broto (ADR 0138). A página conta ao app o estado (`broto:reuniao:estado`: gravando, terminando ou escrevendo as notas, o título, o tempo, o volume, se o som da chamada chega, as três últimas falas e se ela própria usa o microfone); o app confere no formato do protocolo e repassa ao ajudante. O áudio e o texto inteiro nunca vão ao notch.
2. **Protocolo do notch, versão 1, com mensagens novas** nos dois lados (TypeScript e Swift, com os exemplos em `v1.json`): `reuniao` e `convite` (app → ajudante); `gravar`, `terminar`, `abrirReuniao`, `dispensar` e `microfone` (ajudante → app). Campo a mais ou fora do limite derruba a mensagem, como as outras.
3. **As vistas:**
   - recolhido gravando: o ponto vermelho e as barrinhas no lugar do braço direito, o tempo no lugar do "pede você"; escrevendo as notas, o ponto cinza e "notas…";
   - o aberto ganha a aba **Reunião**: gravando, o título, o tempo, as ondas, as últimas falas (Você e Outros) e Abrir notas e Terminar; sem gravação, "Gravar reunião";
   - **convite** (a reunião da agenda que vai começar, ou a chamada identificada): um aviso que fica até a pessoa decidir; ao passar o mouse, a aba Reunião com Entrar e gravar, Só gravar (ou Gravar) e Agora não;
   - **notas prontas**: o aviso de 3 s do braço direito.
4. **Reunião da agenda:** o aviso `reuniao-comecando` do servidor chega ao app pelo mesmo fluxo de eventos do notch e vira convite, que some 10 minutos depois do começo. Dispensado, não volta.
5. **Chamada identificada:** o ajudante ouve, pelo CoreAudio, se o microfone padrão está em uso por algum app (sem abrir o microfone nem pedir permissão) e avisa o app. Ligado por 20 s, sem o broto gravando nem usando o microfone (ditado, mensagem de voz), vira o convite "Parece uma chamada". Desligou, o convite sai. Dispensado, o broto não pergunta de novo por 30 minutos.
6. **Gravar pelo notch é um toque da pessoa:** o app roda a ação na página com `executeJavaScript(..., userGesture)`, porque o navegador só libera o som da chamada com um gesto. "Entrar e gravar" abre o link da chamada pelo app (só `https`). Sem janela, o app abre uma e espera a página ficar pronta.
7. Fora do Mac, o ajudante em TypeScript (`notchAjudante.ts`) faz o mesmo com a mesma página; só não há a detecção de chamada.

## Consequências

- O notch só segue a agenda com o notch ligado (o fluxo de eventos é dele); a faixa "vai começar" da página continua valendo sem ele.
- A detecção de chamada não sabe qual app usa o microfone: um app de gravação de áudio por 20 s também convida. O "Agora não" silencia por meia hora.
- A página manda o estado umas 8 vezes por segundo enquanto grava (o volume das barrinhas); é uma linha pequena por vez.

## Adendo (2026-12-19): ajustes do notch na página

- Em Este computador, a pessoa escolhe em quais telas o notch aparece (sem escolha, em todas) e o
  tamanho. O notch vem ligado por padrão quando o app traz o ajudante.
- A pessoa pode pedir que o notch não convide para gravar por um app. A página só tira apps dessa
  lista (voltar a perguntar), nunca põe: pôr é só pelo próprio convite.
