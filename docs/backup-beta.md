# Backup manual no beta do Vision X

Integração independente do piloto E2EE. Não instala tabelas nem altera ou apaga
mensagens. A cópia usa as permissões da sessão, cifra no aparelho e restaura um
arquivo local separado, sem reenviar conteúdo ao banco. Não oferece E2EE para
mensagens do app. Inclui texto recente (até 250 DMs e 250 mensagens de canais;
configurar a data de início) e não baixa arquivos anexados.

- Conferir políticas SELECT de `direct_messages` e `messages` no destino.
- Usar somente contas de e-mail confirmado, não as contas beta só por nome.
- Manter desligado sem `VITE_BETA_BACKUP_START_AT` (data ISO 8601 em UTC).
- A loja não ativa assinaturas. Para o beta, conceder acesso temporário somente
  a contas de teste autorizadas, via metadado administrativo do Supabase Auth
  `app_metadata.vision_backup`, com `plan` igual a `plus` ou `pro` e `until` em UTC.
  Não usar `user_metadata`, grupos locais nem o estado da loja. O app revalida
  a conta no Supabase antes de salvar ou restaurar.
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



