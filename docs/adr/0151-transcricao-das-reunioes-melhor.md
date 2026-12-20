# 0151. Transcrição das reuniões: trechos nas pausas naturais, contexto, frases inventadas fora, eco palavra por palavra e refazer depois

Data: 17/12/2026 · Estado: aceito

## Contexto

Antes, a transcrição das reuniões tinha cinco problemas:

- Cada lado era cortado a cada pausa de 600 ms, com no máximo 15 s. Saíam trechos curtos, sem contexto, com palavras cortadas e mais erros do motor de voz.
- Cada trecho era transcrito sozinho, sem saber o que veio antes.
- No silêncio e na música, o Whisper inventa frases ("Legendas pela comunidade Amara.org", "Obrigado por assistir"), e elas entravam na transcrição.
- O eco era decidido pelo trecho inteiro: com 60% das palavras iguais ao som da chamada, o trecho todo saía, inclusive o "beleza" que a pessoa disse no meio.
- Não dava para refazer a transcrição depois.

## Decisão

1. **Corte adaptativo** (`Fatiador`):
   - mínimo de 3 s, mirando 20 s, máximo de 25 s, com 600 ms de som antes da fala;
   - abaixo do mínimo, só uma pausa longa (1,5 s) fecha o trecho;
   - depois, a pausa exigida cai de 1,2 s para 0,3 s conforme o trecho chega ao alvo, e os cortes caem nas pausas naturais.
2. **Contexto para o motor de voz:** o fim do que o mesmo lado disse antes (até 220 caracteres) vai no `prompt`, junto com os nomes do time. Isso ajuda a continuar a frase e a manter a língua.
3. **Limpeza:** uma frase-fantasma sozinha (em português, inglês e espanhol) sai, a mesma frase no fim de uma fala de verdade sai, e laços de repetição ficam uma vez só.
4. **Eco palavra por palavra:** o texto do microfone é alinhado ao som da chamada da mesma hora (1,5 s de folga), pela maior sequência em comum. Saem só as sequências de 2 ou mais palavras seguidas; uma palavra comum solta fica. Se quase nada sobra, o trecho era só eco. Isso vale para os dois lados: se o som da chamada chega depois, o trecho do microfone é limpo de novo.
5. **Refazer a transcrição** no menu da reunião:
   - usa o áudio guardado (ADR 0154), cada lado em ordem, com contexto, limpeza e eco;
   - só troca a antiga se a nova não perder demais (menos da metade do texto e 200 caracteres a menos é recusado);
   - roda em segundo plano, e o resultado chega pelo aviso `reuniao-transcricao`.

## Consequências

- O texto de cada lado chega em blocos maiores e um pouco depois: um trecho de 20 s espera a pausa. A transcrição ao vivo fica mais lenta e mais certa.
- O idioma não é forçado: uma reunião em inglês de uma pessoa que usa o broto em português continua certa. O contexto já puxa a língua.
- A transcrição em tempo real por WebSocket (Deepgram, Soniox) fica para depois: muda o caminho inteiro do áudio e pede uma conta desses serviços.

## Notas

- Palavras curtas que o motor inventa sozinhas ("you", "thank you", "obrigado", "tchau") só saem quando são o trecho inteiro: no fim de uma fala de verdade, ficam. As frases-fantasma longas saem também do fim.
- No eco, hífen e travessão separam palavras: "quinta-feira" e "quinta feira" casam.
- Um trecho de 4 ou mais palavras em que sobra uma palavra só depois de tirar o eco era só eco.
