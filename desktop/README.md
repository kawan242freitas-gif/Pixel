# POLCORD Desktop

O aplicativo usa Electron e abre a interface publicada em `https://polcord.vercel.app`. O instalador Windows é publicado pelo workflow do repositório principal.

Para uma nova versão, crie uma tag no formato `desktop-v1.0.2`. A Action roda os testes e o build do site antes de gerar o instalador e os arquivos de atualização do Electron.

O primeiro instalador distribuído antes desta integração ainda aponta para o feed Railway. Ele precisa ser substituído uma vez pelo instalador publicado neste repositório; as versões seguintes serão baixadas automaticamente do GitHub Release.
