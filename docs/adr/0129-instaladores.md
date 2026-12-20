# 0129. Instaladores: .dmg no Mac, -setup.exe no Windows e .deb no Linux

Data: 16/12/2026 · Estado: aceito

## Contexto

Até a 0.2.16, o lançamento trazia só um `.zip` por sistema. No Windows, a pessoa descompactava a pasta e procurava o `broto.chat.exe`, sem atalho, sem desinstalar e sem saber onde deixar a pasta. No Mac, descompactava o zip e tirava a quarentena pelo Terminal. As notas do lançamento não diziam o que baixar.

## Decisão

- **Windows: instalador NSIS** (`broto.chat-<v>-windows-x64-setup.exe`), feito no Linux do lançamento com o `makensis`.
  - Instala só para a pessoa, sem pedir administrador, em `%LOCALAPPDATA%\Programs\broto.chat`. O app fica na subpasta `app`, que é a pasta que a atualização automática troca. O desinstalador fica fora dela, para não sumir numa atualização.
  - Cria atalhos no menu Iniciar e na área de trabalho e aparece em Aplicativos para desinstalar.
  - Fecha o app aberto antes de trocar os arquivos, e oferece abrir o app no fim.
  - Desinstalar mantém os dados (`%APPDATA%\broto.chat`).
- **Mac: um `.dmg` por arquitetura**, com o app e um atalho para Aplicativos, para arrastar. Ele é feito depois da notarização, com o app já grampeado. Com Developer ID, o dmg também é assinado, notarizado e grampeado.
- **Linux: um `.deb`** que põe o app em `/opt/broto.chat`, o comando `broto.chat`, o atalho no menu e o ícone. O `postinst` deixa o sandbox do Chromium com setuid.
- **A atualização automática continua pelos `.zip`.** Quando a pasta do app não é da pessoa (o `.deb` em `/opt`), o app não tenta se trocar: avisa da versão nova e pede o instalador novo.
- **As notas de cada lançamento começam com "Instalar":** o que baixar e os passos de cada sistema, incluindo, enquanto o Mac não for notarizado, o "Abrir Mesmo Assim" e o `xattr`. O resto das notas o GitHub gera.
- O `SHA256SUMS` cobre também os instaladores.
- O ícone entra no `broto.chat.exe` só quando o pacote é feito no próprio Windows: fora dele o
  rcedit pediria o wine. O instalador leva o `broto.ico` de qualquer jeito.

## Consequências

- Baixar e instalar fica igual ao de qualquer app: abrir o instalador ou arrastar para Aplicativos.
- O instalador do Windows leva alguns minutos para compactar no lançamento (LZMA sólido) e fica com cerca de 200 MB.
- Sem assinatura da Microsoft, o SmartScreen avisa na primeira vez. Sem notarização, o Mac pede o "Abrir Mesmo Assim". Os dois somem quando houver os certificados.
- Linux por `.deb` não se atualiza sozinho. Quem quiser a atualização automática usa o `.zip`.
