# 0112. App de celular nativo

Data: 16/12/2026 · Estado: aceito

## Contexto

No celular, o broto era o app web instalável (PWA): aviso por Web Push (ADR 0073) e entrada por QR com sessão de 30 dias em cookie (#481). Funciona, mas fica atrás de um app de verdade em coisas que pesam no dia a dia de quem acompanha agentes pelo celular: aviso confiável no iPhone, câmera para o QR dentro do app, compartilhar de outro app para um agente, gravar voz, gestos e listas nativas e estar na loja.

## Decisão

- Um app nativo em `apps/mobile`, com Expo (SDK 58) e expo-router, no mesmo monorepo. Ele só importa `packages/tipos` e `packages/tokens`, como a web, e fala com o servidor só pela API.
- Entrada pelo mesmo QR de Ajustes > Celular. O app lê o QR com a câmera (ou o link colado), separa o endereço do broto e o bilhete, e chama `/api/conta/parear-celular/entrar` com `app: true`. O servidor responde com uma sessão `brs_...` no corpo, sem cookie; o app a guarda no cofre do aparelho (Keychain, Keystore) e manda `Authorization: Bearer brs_...` em cada pedido.
- A sessão do app é uma sessão comum (tipo navegador, 30 dias), com nome "App do broto: <aparelho>", então aparece e fecha em Conta como as outras, e sair no app apaga só ela.
- O ao vivo é o mesmo fluxo de avisos da web (`/eventos`), lido com um cliente de SSE que aceita cabeçalho; ao voltar da queda, o app relê o painel.
- http só para endereços de casa (o próprio aparelho e a rede local); fora disso, só https.
- Cores só dos tokens; as regras de cor, travessão e console do contrato passam a valer para `apps/mobile/src`.
- A primeira versão vem em partes: entrar, conversas e o chat ao vivo; depois Caixa e aprovações com aviso nativo, agentes e tarefas, compartilhar e voz, e o build de teste.

## Consequências

- Sem cookie no app, o pedido do app não depende de CORS nem de cookie de terceiro; a proteção contra CSRF segue sendo o corpo JSON.
- Publicar nas lojas pede contas de desenvolvedor da Apple e do Google; até lá, o Android instala um APK de teste.
- Mais dependências (Expo, React Native e o cliente de SSE), todas com licença compatível.

## Só o último QR vale (19/12/2026)

Cada QR de pareamento vale 2 minutos, uma vez só, e entrega uma sessão de 30 dias. Gerar um QR novo
cancela os anteriores da mesma pessoa: um QR antigo que ficou num print ou à vista na tela deixa de
entrar na conta. Antes, até 5 valiam juntos. O custo é só que, com o pareamento aberto em duas abas,
vale o QR da mais recente.
