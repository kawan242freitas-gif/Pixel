# POLCORD Web — Vercel + Supabase

Reconstrução independente da interface do POLCORD para uma nova instalação. O CSS distribuído com o cliente foi usado como referência visual. Este projeto **não acessa nem migra** o banco de dados do site `polcord.up.railway.app`; contas, servidores e mensagens começam vazios no novo Supabase.

## Funciona nesta versão

- Cadastro e login por e-mail e senha pelo Supabase Auth.
- Servidores, convites, categorias, canais, membros, perfil e mensagens de texto no Postgres com RLS.
- Atualização de mensagens por Supabase Realtime.
- Menu de canal com favoritos e silêncio locais, convite, cópia de link e ações de gerenciamento.
- Call pequena ponto a ponto via WebRTC, com sinalização no Supabase, microfone e compartilhamento de tela.
- Layout responsivo e prévia visual sem configurar um backend.

## Limites atuais

A nova aplicação ainda não reproduz todos os recursos do site original. DMs, amigos, anexos, cargos detalhados, pesquisa de todo o servidor, notificações push e moderação avançada ainda não foram implementados. A call usa apenas STUN público: redes que exigem TURN podem impedir a conexão, e salas com muitos participantes precisam de um SFU. A integração não deve ser apresentada como equivalente à infraestrutura de mídia do site original antes desses testes e ajustes.

## Spotify no perfil

Defina `VITE_SPOTIFY_CLIENT_ID` no ambiente do Vercel e localmente. No painel do Spotify, cadastre exatamente estas Redirect URIs:

- produção: `https://polcord.vercel.app/spotify/callback`
- desenvolvimento: `http://127.0.0.1:5173/spotify/callback`

O Client Secret não deve ser enviado ao navegador nem adicionado ao Vercel como variável `VITE_`. A conexão usa Authorization Code com PKCE e salva no perfil apenas os metadados públicos da faixa atual.

## Supabase

Para adicionar recados a um banco já criado, execute [20261124_custom_status.sql](supabase/migrations/20261124_custom_status.sql) no SQL Editor antes de publicar a nova interface. A migração acrescenta texto, emoji e prazo de expiração ao perfil e ativa a atualização em tempo real.

1. Crie um projeto gratuito em [Supabase](https://supabase.com/dashboard).
2. Abra **SQL Editor** e execute [schema.sql](supabase/schema.sql) em um banco novo.
3. Em **Project Settings → API Keys**, copie a URL do projeto e a chave **publishable** (ou `anon`). Nunca use a chave `service_role` no navegador.
4. Em **Authentication → URL Configuration**, configure a **Site URL** com o domínio final da Vercel. Inclua `http://127.0.0.1:5173/**` nos redirects locais durante os testes.

Para habilitar **Login Alternativo → Criar uma conta beta** na publicação, adicione no Vercel a variável server-only `SUPABASE_SECRET_KEY` para Production (sem o prefixo `VITE_`). A chave legada `SUPABASE_SERVICE_ROLE_KEY` também é aceita por compatibilidade. Ela é usada apenas pela rota `/api/beta-auth`, que confirma a conta beta sem enviar e-mail; nunca coloque essa chave no navegador ou no Git.

As tabelas `messages`, `call_peers` e `call_signals` já entram na publicação do Realtime pelo SQL acima. As políticas RLS limitam o acesso a membros do servidor ou participantes da call.

## Desenvolvimento local

```powershell
Copy-Item .env.example .env.local
# Edite .env.local com VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

Sem `.env.local`, o site abre com dados fictícios marcados como **Prévia sem Supabase**. O modo de prévia não grava dados.

## Publicação na Vercel

O projeto `vanillaunicorn/polcord` já foi criado e a prévia está publicada em [polcord.vercel.app](https://polcord.vercel.app). Para ativar os dados reais:

1. Configure `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no projeto Vercel, usando somente a chave publicável.
2. Reimplante com `npx vercel@latest deploy --prod --yes --scope vanillaunicorn` nesta pasta.
3. Ajuste a **Site URL** do Supabase para `https://polcord.vercel.app`.
4. Cadastre uma conta no site e crie o primeiro servidor.

O build local pode ser conferido com `npm run build`. O arquivo `.env.local` é ignorado pelo Git. Como as chaves `VITE_` são incluídas no JavaScript entregue ao navegador, use somente a chave publicável do Supabase; a proteção dos dados está nas políticas RLS.

### Modo Cinema compartilhado

Aplique `supabase/migrations/20261205_cinema_host.sql` no banco do ambiente de testes antes de abrir a interface. Duas contas entram no mesmo canal Modo Cinema. No Chrome/Edge do computador, uma delas clica **Assumir cinema**, abre uma aba com conteúdo que tem permissão para transmitir e clica **Transmitir aba**. No seletor, escolha a aba do conteúdo e marque o áudio. Evite transmitir dados pessoais. Na outra conta, confirme imagem e som no player, sem catálogo/navegador; teste também entrando após a transmissão começar e silenciando o microfone do anfitrião. Se o autoplay for bloqueado, use **Reproduzir transmissão**. Teste dois cliques concorrentes em **Assumir cinema** e, após encerrar ou desconectar, confirme que outra pessoa pode assumir. Navegadores sem captura podem assistir; plataformas com vídeo protegido podem mostrar tela preta. A rede usa o WebRTC existente, indicado para salas pequenas; redes restritivas podem precisar de TURN.

### Início direto do Cinema no Windows (app desktop)

A versão web continua usando **Transmitir aba**. No app com a nova ponte, **Assumir cinema** inicia a transmissão automaticamente e abre uma janela do Vision X que só o anfitrião controla. Essa janela tem um perfil de navegação separado, temporário, e é a única fonte de áudio/vídeo. O app não autoriza captura automática do monitor ou do som do sistema. Fechar a janela ou encerrar a sessão para a captura.

Para validar no Windows: use um build de QA com a migração do Cinema aplicada no banco de testes. No PowerShell, defina `$env:VISION_X_URL = 'https://seu-build-de-qa'` e rode `npx --yes --package=electron@44.3.0 electron desktop/launcher.cjs` (substitua por uma versão de patch recente se necessário). Abra a segunda conta no navegador. Clique **Assumir cinema**, confirme que aparece o cartão de espera do Cinema remotamente sem abrir seletor de mídia e reproduza conteúdo não protegido; navegue para outro site, teste áudio com microfone mudo e feche a janela. Confirme que a outra conta pode assumir e que não captura outras janelas ou notificações. O lançador é para QA, não atualiza o instalador existente.

Para o app oficial, integre `desktop/cinema-capture.cjs` no processo principal e mescle os métodos do `desktop/preload.cjs` à ponte existente em vez de substituí-la. Se já houver um seletor para compartilhamento normal, injete-o como `fallback` ao instalar a ponte. Fixe a origem confiável do Vision X; não a torne configurável por conteúdo remoto. Consulte [Documentação do Electron sobre captura](https://www.electronjs.org/docs/latest/api/session#setdisplaymediarequesthandlerhandler-opts).
