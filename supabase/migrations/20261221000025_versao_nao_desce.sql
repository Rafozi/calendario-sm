-- Auditoria 8 (21/12/2026). Pode ser aplicada mais de uma vez.
-- app_config.versao_banco e app_config.versao_minima nunca descem.
--
-- Por quê: toda migração grava o próprio número em versao_banco (docs/operacao/versao.md). Se uma migração antiga
-- for aplicada de novo (à mão, pelo SQL Editor, ou num `db push --include-all`), ela regravava o número dela: a 23
-- reaplicada num banco que já está na 25 fazia o app avisar "O banco ainda não recebeu a última atualização" e
-- bloquear o Gerar sem motivo. Com versao_minima o efeito era pior: a 20 ou a 22 reaplicadas baixavam a exigência
-- e um app antigo voltava a gerar num banco que ele não entende.
--
-- Como: um gatilho na própria tabela. As migrações continuam escritas do mesmo jeito (`insert … on conflict (chave)
-- do update set valor = excluded.valor`, ou `update`); quando o número novo é menor do que o que já está lá, o
-- gatilho mantém o maior. Vale para qualquer papel, inclusive o das migrações.
-- Para baixar de propósito (desfazer uma migração à mão): apague a linha e insira de novo; o gatilho só olha `update`.

create or replace function app_config_versao_nao_desce() returns trigger language plpgsql as $$
begin
  if new.chave in ('versao_banco', 'versao_minima')
     and new.chave = old.chave
     and old.valor ~ '^[0-9]{1,9}$' and new.valor ~ '^[0-9]{1,9}$'
     and new.valor::int < old.valor::int then
    new.valor := old.valor;
  end if;
  return new;
end $$;

drop trigger if exists app_config_versao_nao_desce on app_config;
create trigger app_config_versao_nao_desce before update on app_config
  for each row execute function app_config_versao_nao_desce();

insert into app_config (chave, valor) values ('versao_banco', '25')
  on conflict (chave) do update set valor = excluded.valor;
