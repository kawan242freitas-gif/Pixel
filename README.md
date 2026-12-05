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

## Usar o celular como câmera de uma chamada (experimental)

1. No PC, entre em um canal de voz e clique no ícone **Usar câmera do celular**. Desligue primeiro uma câmera ou compartilhamento que já esteja em uso.
2. Com o telefone no mesmo Wi‑Fi e na mesma conta do Vision X, escaneie o QR Code (ou abra o link). Escolha a câmera, toque em **Ligar câmera** e autorize o uso no navegador.
3. No PC, clique em **Aceitar câmera do celular**. Só o vídeo passa pelo celular; microfone e áudio continuam no PC. O link expira em 5 minutos se o pareamento não for concluído.
4. Mantenha a tela do celular e os controles da chamada abertos. **Desconectar câmera**, sair da chamada ou fechar a tela do celular encerra o pareamento.

Para testar em um Preview próprio, aplique `20261205_phone_camera_realtime.sql` no Supabase de QA antes de abrir o link. O pareamento inicial usa um canal privado do Supabase Realtime; requer que os dois aparelhos possam abrir o Vision X por HTTPS. Depois de conectado, o enlace e os sinais de manutenção vão direto pela rede local. Não há pareamento inicial sem internet nem descoberta nativa por Bluetooth. Redes que isolam dispositivos podem impedir a conexão; não há retransmissor TURN implementado nessa ponte. Teste em iOS/Safari, Android/Chrome e nos navegadores desktop de destino antes de promover.
