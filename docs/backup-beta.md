# Backup manual no beta do Vision X

Integração independente do piloto E2EE. Não instala tabelas nem altera ou apaga
mensagens. A cópia usa as permissões da sessão, cifra no aparelho e restaura um
arquivo local separado, sem reenviar conteúdo ao banco. Não oferece E2EE para
mensagens do app. Inclui texto recente (até 250 DMs e 250 mensagens de canais;
configurar a data de início) e não baixa arquivos anexados.

- Conferir políticas SELECT de `direct_messages` e `messages` no destino.
- O acesso não depende de VIP, confirmação de e-mail ou tipo de conta. O app
  apenas vincula o arquivo à identidade da sessão atual antes de ler ou
  restaurar dados.
- `VITE_BETA_BACKUP_START_AT` é opcional; quando ausente, o backup considera
  todo o histórico permitido pelas políticas do Supabase, respeitando o limite
  de 250 DMs e 250 mensagens de canais.
- Para Drive, configurar projeto Google separado de QA, com Drive API e cliente
  OAuth web. Hospedar a página de consentimento em uma origem HTTPS separada,
  configurar `appOrigin` para o domínio beta, permitir a origem da página no
  Google e definir `VITE_BETA_BACKUP_DRIVE_URL`. O único escopo é
  `drive.appdata`. Não usar as credenciais ou a página do QA.
- Em versão protegida, usar duas contas de teste e um navegador novo para
  gravar e restaurar DMs/canais. Conferir conta diferente, chave incorreta,
  sessões trocadas e ausência de duplicatas. Não promover sem esse teste.
- Para desligar a função, tirar as contas da lista e fazer deploy. Não apagar
  backups, históricos existentes ou arquivos locais durante o rollback.



