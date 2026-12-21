# 0052. O Broto do app e do notch segue o broto-chat-mascot à risca

- Status: aceito
- Data: 2026-12-14
- Substitui: 0048 (preferências do Broto no servidor)

## Contexto

O Broto do app tinha ganhado camadas próprias por cima do mascote: um catálogo de "humores" e poses
(`reacoes.js`), preferências por pessoa (tamanho, olhos que seguem, filtro de reações) guardadas no
servidor, cor livre em `#rrggbb`, cor de chapéu, cinco chapéus a mais e, no notch, uma animação
própria (`vivo.js`) com piscada, respiração, pulos e tonturas feitos à mão. Cada camada duplicava o
que o motor do mascote já faz e deixava o Broto com dois jeitos de se mexer.

## Decisão

**Quem desenha e anima é só o motor do broto-chat-mascot.** O app e o notch usam o `broto-pet.js`,
o `chapeu3d.js` e os chapéus que o mascote gera, sem catálogo nem animação próprios.

- **Gestos:** os 59 do catálogo do mascote (`customElements.get('broto-pet').reacoes`), tocados por
  `el.reage(id)`. O app só decide quando: temperamento por agente, agendador ocioso, prioridade e
  intervalo mínimo, eventos da plataforma, ponteiro e teclado (como já estava).
- **Agenda:** cada Broto recebe `semente` (o id do agente; no notch, o papel), e o motor dá a cada um
  a sua piscada e as suas olhadelas.
- **Aparência por agente:** cor (as 13 do mascote) e chapéu (nenhum, natal, bruxa), que a pessoa
  muda em Aparência. O rosto é automático (`expressaoAutomatica`): um dos menos usados no workspace,
  entre os dez com temperamento próprio; não há tela para escolher. Sai a cor livre e a cor do chapéu (migração apaga `cor_livre` e `chapeu_cor`).
- **Sem preferências do Broto por pessoa:** sai `GET/PUT /api/broto/prefs`, o aviso `broto-prefs`, a
  seção Configurações › Notch e reações e a tabela `broto_prefs`. Movimento reduzido segue o sistema.
- **Notch:** a página só escolhe para onde o Broto olha (`look`, com o mouse que vem do Swift) e qual
  gesto do catálogo tocar (aviso de pedido, entrega e falha; abrir a ilha; cliques seguidos). O
  ajudante Swift ainda aceita a mensagem `prefs` do protocolo v1, mas o app não a manda mais; tirar
  do Swift fica para quando houver Mac na CI. (Atualização 21/12/2026: o app voltou a mandar `prefs`
  com o ADR 0192, #831, agora levando `escala`, o tamanho do notch.)
- **Paridade conferida:** `scripts/confere-mascote.ts` compara ids e o hash do `broto-pet.js` com o
  repositório do mascote. Cores e expressões vêm do `public/broto/tokens.json` do mascote e precisam
  ser iguais; os chapéus vêm do `src/motor/acessorios.ts` e basta o app oferecer um subconjunto
  (ADR 0048). Também confere que o motor copiado em `packages/mascote` é o do mascote (ADR 0116). O
  `broto-pet.js` é um build reproduzível do mascote: mesmo código, mesmo hash. Fica fora do
  `ci:local` e não barra PR, porque depende de rede e de outro repositório: roda no workflow
  `mascote`, toda semana e sob demanda.

## Consequências

- Um jeito só de o Broto se mexer, igual no mascote, no app e no notch.
- Mudança de animação ou de gesto acontece no broto-chat-mascot e chega ao app copiando o build.
- Quem tinha cor livre ou cor de chapéu volta para a cor da paleta e o chapéu na cor natural.
