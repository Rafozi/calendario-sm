-- Versão das premissas (auditoria 7, Arquitetura M1): `atualizado_em` muda a cada alteração, como em `registros`.
-- O app lê a versão junto com a premissa e só grava se ela ainda for a mesma; se outra pessoa salvou antes,
-- nenhuma linha é alterada e a tela avisa.
--
-- Compatível com o app já publicado: ele altera só pelo id, sem mandar versão, e continua funcionando igual
-- (a coluna tem valor padrão e o gatilho cuida dela). A RLS e as permissões não mudam.
-- Pode ser aplicada mais de uma vez.

alter table premissas add column if not exists atualizado_em timestamptz not null default now();

create or replace function premissas_atualizado_em() returns trigger language plpgsql as $$
begin
  new.atualizado_em := now();
  return new;
end $$;

drop trigger if exists premissas_atualizado_em on premissas;
create trigger premissas_atualizado_em before update on premissas
  for each row execute function premissas_atualizado_em();
