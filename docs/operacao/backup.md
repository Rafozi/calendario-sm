# Backup do banco

## O que é salvo e quando
O workflow `.github/workflows/backup.yml` roda toda segunda e quinta às 06:00 (Brasília). Ele lê o banco de **produção** com `scripts/backup.mjs` e salva todas as tabelas (`niveis`, `tipos_registro`, `aniversarios`, `convites`, `usuarios`, `premissas`, `registros`), mais a lista de contas do Auth (id, e-mail e data de criação, só para consulta). O JSON é compactado e criptografado com a senha `BACKUP_SENHA` antes de sair do job; o arquivo `backup.json.gz.enc` fica como artefato da execução por 90 dias. Como o repositório é público, qualquer pessoa logada no GitHub consegue baixar o artefato; por isso ele é criptografado, e sem a senha não abre.

Rodar duas vezes por semana também mantém o projeto gratuito do Supabase ativo (ele pausa depois de uma semana sem uso).

**O agendamento pode parar sozinho.** O GitHub atrasa execuções agendadas em horário de pico e desliga o
agendamento de um repositório público depois de 60 dias sem nenhum commit. Quando isso acontece, ele manda um
e-mail e basta reativar em Actions → Backup → **Enable workflow**. Para não depender do e-mail, cada backup
grava a data em que rodou e o app mostra ao editor, em **Mais**, um aviso quando o último tem mais de 8 dias.

A data só é gravada **depois** de o backup estar concluído: exportado, criptografado, conferido (o workflow abre o
arquivo com a senha e vê que é o JSON do backup) e guardado como artefato. É o último passo do workflow
(`node scripts/backup.mjs --marcar`). Se qualquer passo antes falhar, a data antiga fica e o app passa a avisar.

O export manual, feito pelo próprio app, fica em **Mais → Exportar dados**.

## Segredos (uma vez)
```bash
gh secret set SUPABASE_SERVICE_ROLE_KEY --repo nucleo-samauma/calendario-sm
gh secret set BACKUP_SENHA --repo nucleo-samauma/calendario-sm
```
Os dois comandos pedem o valor sem mostrá-lo na tela.
- `SUPABASE_SERVICE_ROLE_KEY`: painel do Supabase de **produção** → Project Settings → API Keys → `service_role`. Essa chave ignora todas as regras de acesso; ela só existe como segredo do GitHub e nunca vai para o app.
- `BACKUP_SENHA`: escolha uma senha longa e guarde num lugar seguro (gerenciador de senhas). **Sem ela nenhum backup abre**, e o GitHub não deixa ler o segredo depois de cadastrado.

O endereço do banco vem do segredo `VITE_SUPABASE_URL`, que o deploy já usa.

## Rodar na hora
GitHub → **Actions** → **Backup** → **Run workflow**. Ou: `gh workflow run backup.yml --repo nucleo-samauma/calendario-sm`.

## Baixar e abrir
Na execução do workflow, em **Artifacts**, baixe `backup-<número>` (vem num `.zip` com o `backup.json.gz.enc` dentro). Ou: `gh run download <id-da-execução> --repo nucleo-samauma/calendario-sm`.

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in backup.json.gz.enc -pass pass:SUA_SENHA | gunzip > backup.json
```
O `backup.json` tem os dados de todo mundo: não deixe largado nem envie por aí.

## Restaurar
```bash
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<chave service_role do destino> node scripts/restaurar.mjs backup.json
```
- Mostra quantas linhas vai gravar em cada tabela e pede para digitar o ref do projeto de destino. Se não bater, nada é gravado.
- Grava com upsert pelo `id`: o que falta é inserido, o que existe com o mesmo `id` é sobrescrito pela versão do backup. Nada que esteja só no banco é apagado.
- **Contas não são restauradas** (a tabela `usuarios` depende das contas do Auth). As pessoas entram de novo por convite; o editor precisa do bootstrap descrito em `supabase.md`. Quem criou convites ou registros e não existe mais no destino fica em branco nesses campos.
- Em projeto novo (migrações aplicadas e nenhum registro ainda), os tipos de registro e premissas que as migrações criaram e que não estão no backup são apagados antes, para o backup não esbarrar nos nomes nem duplicar as premissas. O script avisa quantos antes de pedir a confirmação.
- Registros que já existiam ganham `atualizado_em` novo (o gatilho do banco marca a hora da gravação).
- Para testar, use o projeto dev com um backup do próprio dev. Em produção, só para recuperar dados.
