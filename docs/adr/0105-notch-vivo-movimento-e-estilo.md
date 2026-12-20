# 0105. Notch vivo: movimento e estilo da ilha

- Status: aceito
- Data: 2026-12-15
- Relacionados: 0039 (notch do Mac), 0049 (conversa rápida no notch)

## Contexto

A página do notch refazia tudo a cada cena: o conteúdo trocava de uma vez enquanto a ilha ainda
crescia, os Brotos eram remontados a cada atualização (uma execução que muda de passo bastava), a
ilha abria e fechava com a mesma mola, e os cartões eram cinza chapado. As preferências do Broto
da pessoa (`olhosSeguem` e `reacoes`) chegavam na cena e a página não as lia, e o resultado de um
permitir ou recusar (`mudou`, `erro`) também não aparecia no cartão.

## Decisão

Só a página do notch muda (`apps/desktop/notch/web`); o protocolo, a geometria e o Swift ficam.

1. **Duas molas.** Crescer: 520 ms com um pouco de passagem; encolher: 340 ms, direto.
2. **Conteúdo em camadas.** O conteúdo fica centrado no notch e no tamanho final. Ao trocar de vista,
   o velho sai em 160 ms (esmaece, desfoca, encolhe 3%) e o novo entra em 300 ms, 160 ms depois; o
   cabeçalho por último; as pílulas dos agentes, uma a uma (35 ms entre elas).
3. **Brotos como atores.** Os `<broto-pet>` vivem numa camada própria e vão para o lugar que a vista
   reserva. Uma cena nova não os remonta; o Broto do time desliza da aba do notch para o cartão
   vazio, crescendo. O corpo continua só do motor do mascote: aqui se move a caixa, nunca a pose.
4. **Estilo.** Orelhas côncavas de 14 pt nos cantos de cima (a ilha escorre para a borda da tela);
   véu na cor do que cada cartão diz, subindo do pé (atenção, trabalho, pronto, erro); halo na cor
   do estado atrás dos Brotos dos cartões; pílulas dos agentes tingidas com a cor de cada um; botões
   em pílula que afundam ao apertar. As cores vêm só dos tokens; o preto da ilha é o do hardware,
   para ela sumir no notch.
5. **O fio do passo.** O passo atual brilha (uma faixa clara atravessa o texto a cada 2,2 s); quando
   muda, o novo sobe 30 pt em 450 ms e empurra o velho para fora.
6. **Aviso.** Marca na cor do que houve, véu e um traço que conta os 3 s do aviso sem recomeçar a
   cada cena.
7. **Gestos.** Abrir no vazio: ele olha a sala. Um clique: piscada dupla; três em 1,7 s: bravinho;
   ponteiro parado em cima por 1,9 s: tímido. O time que acorda, termina ou volta a trabalhar ganha
   um gesto. Tudo do catálogo do mascote.
8. **Preferências e resultado.** `reacoes: nenhuma` cala os gestos; `poucas` deixa só os dos avisos;
   `olhosSeguem: false` solta o olhar. `mudou` e `erro` aparecem no lugar do texto do pedido.
9. **Chapéu da época** no Broto do time: bruxa em outubro, gorro de dezembro até o dia 26.
10. **Movimento reduzido e economia de energia** desligam deslizes, brilhos, entradas e o traço.

## Consequências

- O notch parece um objeto só: ilha, conteúdo e Brotos andam juntos.
- Medido numa página de bancada no Chrome, com as animações pausadas em 80, 200, 330 e 520 ms.
