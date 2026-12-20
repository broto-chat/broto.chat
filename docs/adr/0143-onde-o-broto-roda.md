# 0143. Onde o broto roda: uma página para o servidor, este computador, as máquinas e o celular, e o app que não fecha quando o servidor local falha

Data: 17/12/2026 · Estado: aceito

## Contexto

Saber onde o broto roda pedia abrir quatro lugares: Servidor, Este computador, Máquinas e o pareamento do celular, que morava dentro de Sua conta. Na tela de uma VPS nova não havia preço, e o texto falava em `PUBLIC_URL`. Uma máquina na nuvem que nunca conectava ficava "criando" para sempre. No app, se o servidor local não subia, a janela fechava sem dar saída. A opção de nuvem no primeiro uso aparecia mesmo com a nuvem fechada. Copiar e restaurar no Este computador não diziam se tinham dado certo.

## Decisão

1. **Uma página, "Onde o broto roda"**, no grupo "Onde roda" das configurações. Ela tem um bloco para cada lugar, e cada bloco diz em uma linha o que está acontecendo e leva para o detalhe:
   - o servidor, com a saúde dele para quem é dono;
   - este computador, só no app;
   - as máquinas dos agentes, quantas estão ligadas e quais estão com erro;
   - o celular, com o QR.
   Para quem não é dono, ela mostra ainda como levar o broto para um servidor. O pareamento do celular sai de Sua conta, que agora tem só um atalho para lá.
2. **Preço na escolha do tamanho da VPS**, lido da DigitalOcean ou da Hetzner com a chave do workspace. Ele fica guardado uma hora. Sem chave, ou se a consulta falhar, a tela mostra os tamanhos sem preço. O preço é por mês, em dólares. Na Hetzner ele muda pela região: fica o menor, como "a partir de".
3. **Uma máquina na nuvem que não conecta vira erro, com o motivo:** 5 minutos sem IP, ou 10 minutos com IP mas sem conectar.
4. **Quando o servidor local falha, o app pergunta em vez de fechar.** As opções são tentar de novo, restaurar a última cópia, abrir o registro ou sair. Restaurar avisa quando há agentes trabalhando.
5. **No primeiro uso, a nuvem aparece "em breve"** enquanto não estiver aberta.
6. **Copiar e restaurar mostram o resultado.** Na web, Este computador vira um convite para baixar o app.

## Consequências

- "Parear celular" na busca leva para Onde o broto roda.
- O preço mostrado é o de tabela do provedor, em dólar por mês, sem imposto nem tráfego.
