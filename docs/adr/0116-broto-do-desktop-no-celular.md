# 0116. O Broto do desktop no app de celular

Data: 16/12/2026 · Estado: aceito (substitui o Broto simplificado do ADR 0115)

## Contexto

O app de celular desenhava um Broto à parte: o contorno parado, dois olhos, respiração e piscada. Na web e no desktop o Broto é o do repositório do mascote (`<broto-pet>`): ações, expressões, o chapéu, a semente de cada agente, as reações aos eventos, os gestos ociosos, o toque e o carinho. A pessoa via dois bichos diferentes para o mesmo agente.

Pôr o `<broto-pet>` numa WebView por Broto pesa demais em lista (um navegador por rosto). O motor do mascote, por outro lado, é TypeScript puro: sem DOM, sem relógio, `Motor.amostra(t)` devolve o quadro pronto para desenhar.

## Decisão

- Novo pacote `packages/mascote` com o motor do mascote copiado sem mudança de uma linha (`packages/mascote/src/motor`, fora do Biome) por `bun scripts/traz-mascote.ts <pasta do mascote>`. O `scripts/confere-mascote.ts` passa a acusar quando a cópia fica para trás.
- Em volta do motor, `Pet` faz o que o Web Component faz, sem tela e com o relógio por fora: reações do catálogo, ações e expressões por um tempo com o pulinho, toques seguidos (feliz, animado, piscadinha, gargalhada, bravo), carinho, olhar parado, o olhar seguindo o dedo e a semente pelo id do agente (o mesmo hash).
- O comportamento que era da web (temperamento, agendador de gestos ociosos, reator, mapa de eventos do servidor, reações à digitação e ao envio) mudou para `@broto/mascote/comportamento`, sem DOM, e a web e o celular usam o mesmo. O catálogo de reações do reator passa a vir do motor.
- No celular, `ui/Broto.tsx` desenha cada quadro com react-native-svg, camada por camada como o `<broto-pet>`: sombra no chão, marcas, corpo com luz, sombra de dentro e aro, olhos com brilho, chapéu e marcas da frente. Pequenos (até 40) a 30 quadros sem filtros, os outros a 60; um relógio só para todos, parado com o app em segundo plano.
- O chapéu vem das fotos que o `<broto-pet>` usa sem 3D (`/chapeus/<id>.json`, do broto da pessoa), baixadas uma vez; o desenho sobe até o teto do chapéu e transborda da caixa, como na web.
- `BrotoDoAgente` leva cor, estado, expressão, chapéu e id do agente a todo lugar que mostra um agente. Os avisos ao vivo e o campo de mensagem tocam os mesmos gestos da web.

## Consequências

- Mudou o mascote, roda `bun scripts/traz-mascote.ts` e o celular acompanha; a rotina semanal avisa se esquecerem.
- O chapéu 3D ao vivo (three.js) fica de fora no celular: as fotos de 33 ângulos dão o giro da cabeça. Sem rede para o broto, o Broto aparece sem chapéu.
- Filtros do SVG (sombra de dentro, aro, desfoque) custam no aparelho; por isso só nos Brotos maiores que 40.

## Nota: detalhes da aplicação

- O `Pet` recebe um relógio em segundos que só anda. O dedo em cima faz o olhar seguir o ponto, de
  -1 a 1 em volta do Broto, com a mesma curva do `<broto-pet>`.
- Carinho conta quando o dedo anda quatro vezes o lado do Broto em 1,6 s; toques seguidos contam
  numa janela de 2,5 s. Uma ação ou expressão tocada como reação vale pelo tempo do Web Component,
  com um pulinho que quem desenha consome.
- O olhar parado aceita um nome (cima, baixo, esquerda, direita, frente) ou "x,y" de -1 a 1; o resto
  é nenhum.
- Fora do navegador (o celular), o comportamento não pergunta nada ao ambiente: sem movimento
  reduzido e a tela sempre à vista, a menos que quem cria o agendador ou o reator diga outra coisa.
