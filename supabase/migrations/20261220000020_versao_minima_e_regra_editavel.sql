-- Auditoria 5, decisões do núcleo em 20/12/2026:
-- 1. "Uma sessão por dia" volta a ser parâmetro editável (ligar/desligar, força, descrição). Só a exclusão
--    continua bloqueada: a regra pode ser desligada, mas não some do cadastro.
-- 2. Contrato de versão entre o app e o banco: app_config.versao_minima. Um app instalado mais antigo do que
--    o banco exige pede para atualizar e não deixa gerar o ano (o Gerar antigo não conhece as regras novas).
--    Ao publicar uma mudança no banco que o app antigo não entende, suba versao_minima numa migração nova
--    e VERSAO_APP em src/app/versao.ts para o mesmo número, no mesmo commit (docs/operacao/versao.md).

create or replace function premissas_uma_sessao_fixa() returns trigger language plpgsql as $$
begin
  if old.modelo = 'uma_sessao_por_dia' then
    raise exception 'A premissa "Uma sessão por dia" não pode ser excluída. Se quiser, desligue-a.';
  end if;
  return old;
end $$;

drop trigger if exists premissas_uma_sessao_fixa on premissas;
create trigger premissas_uma_sessao_fixa before delete on premissas
  for each row execute function premissas_uma_sessao_fixa();

create table if not exists app_config (
  chave text primary key,
  valor text not null
);
alter table app_config enable row level security;
-- leitura para quem abriu o app (antes do login também: o aviso de versão não depende da conta);
-- ninguém grava pelo app, só as migrações
drop policy if exists app_config_ler on app_config;
create policy app_config_ler on app_config for select to anon, authenticated using (true);
grant select on app_config to anon, authenticated;

insert into app_config (chave, valor) values ('versao_minima', '20')
  on conflict (chave) do update set valor = excluded.valor;
