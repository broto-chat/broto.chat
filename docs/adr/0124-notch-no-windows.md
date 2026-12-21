# 0124. O notch no Windows é uma janela do app com a mesma página do Mac

Data: 16/12/2026 · Estado: aceito (estende o ADR 0123)

## Contexto

O notch do braço direito (ADR 0123) existia só no Mac, num ajudante em Swift. No Windows não há notch nem Swift, e o desenho aprovado para lá é diferente: a ilha flutua no topo da tela, sem a faixa que no Mac guarda o lugar da câmera.

## Decisão

- **Uma janela do Electron**, sem borda, transparente, sempre na frente e fora da barra de tarefas. Ela fica no topo da tela principal, centrada na área de trabalho, e abre a mesma página do Mac (`notch-web`). O pacote do Windows passa a levar essa pasta.
- **O ajudante roda dentro do app** (`notchAjudante.ts`), com as mesmas regras do ajudante em Swift: vistas, aviso de 3 s, recolher depois de 0,6 s ou de 15 s, uma decisão por vez e a conversa só em memória. Ele fala a mesma ponte. Para a `PonteNotch`, a janela é só mais um processo, então a assinatura do servidor, as decisões e a conversa são as mesmas do Mac. Os testes dele leem os mesmos exemplos de `protocolo/v1.json`.
- **Desenho:** fechado, uma pílula de 150 × 32 a 10 pt do topo. No aviso, 440 × 58. Aberto, 660 × 220 na aba "pede você" e 660 × 290 na conversa, com cantos redondos e sombra. Sem a faixa do notch, as abas e o fechar ficam embaixo do braço direito, dentro do cartão.
- **Mouse e teclado:** fora da ilha, o clique atravessa a janela (`setIgnoreMouseEvents` com `forward`). A página avisa quando o mouse entra e sai. A janela não pega o foco; só o pega enquanto a pessoa está no campo de texto, e devolve ao sair.
- **Sem rede:** a página só abre arquivos da própria pasta, numa sessão que não grava nada. Navegar e abrir janela são recusados. O preload só repassa o que a pessoa fez, e o processo principal confere cada mensagem.
- **O ajuste "Broto no notch"** aparece no Windows e vem ligado. A pessoa pode desligar. No Linux, segue sem notch.

## Consequências

- Uma página para os dois sistemas; o que muda no Windows é a forma da ilha.
- As regras do ajudante existem em dois lugares (Swift e TypeScript). Os mesmos exemplos da ponte e testes parecidos dos dois lados seguram a igualdade.
- Ainda não visto num Windows de verdade: a janela foi aberta num Electron sem tela, no Linux, com o fechado, o aberto respondendo uma pergunta e o aviso.

## Atualização: o texto em dia com o código (21/12/2026)

Decisões seguintes mudaram partes desta. O que vale hoje no Windows:

- **Uma janela por tela, não só na principal.** Desde o ADR 0126 (#670), o notch aparece em todas as telas (ou nas escolhidas em "Telas do notch"), cada uma com a sua janela, centrada no topo da área de trabalho dela. Só a tela do mouse mostra o aberto.
- **Abrir pede uma pausa** de 0,3 s com o mouse sobre a ilha (ADR 0126). Recolher continua em 0,6 s depois que o mouse sai, e só o texto escrito no campo segura o aberto.
- **O aberto tem uma altura só**, 660 × 290 nas abas (ADR 0132, #686): o campo de pedir fica sempre embaixo, e as abas e o fechar ficam à esquerda dele, não embaixo do braço direito. Há também a aba das reuniões (ADR 0140).
- **A largura do aberto segue o "Tamanho do notch"** (ADR 0192, #831): 90%, 100% ou 115% dos 660. A janela transparente tem 900 × 320 para caber a ilha maior. Fechado (150 × 32, a 10 do topo) e aviso (440 × 58) não mudam.
- **O ajudante** mora em `apps/desktop/src/principal/notch/notchAjudante.ts`, com a janela em `notchJanela.ts`.
