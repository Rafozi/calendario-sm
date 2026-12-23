-- Ordem do dia (22/12/2026): quando há mais de um registro no mesmo dia, o nível Edição escolhe qual aparece primeiro.
-- Pode ser aplicada mais de uma vez.
--
-- A ordem fica à parte, numa linha por dia com a lista de ids na ordem escolhida. Os registros não mudam (os calculados e
-- os sugeridos nem podem ser alterados direto). O app mostra primeiro os ids gravados que ainda existem e estão visíveis,
-- na ordem gravada, e depois os outros pela ordem de sempre (hora, depois título). Um id de registro apagado é ignorado.
-- A ordem é do calendário: a mesma para todos. Lê quem lê registros; só o nível Edição grava.
--
-- Não mexe em versao_minima: o app anterior não lê esta tabela e continua mostrando a ordem de sempre.

create table if not exists ordem_do_dia (
  data date primary key,
  ids uuid[] not null,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid default auth.uid()
);

-- gravar de novo o mesmo dia atualiza a hora e quem gravou
create or replace function ordem_do_dia_carimbo() returns trigger language plpgsql as $$
begin
  new.atualizado_em := now();
  new.atualizado_por := coalesce(auth.uid(), new.atualizado_por);
  return new;
end $$;
drop trigger if exists ordem_do_dia_carimbo on ordem_do_dia;
create trigger ordem_do_dia_carimbo before insert or update on ordem_do_dia
  for each row execute function ordem_do_dia_carimbo();

alter table ordem_do_dia enable row level security;

-- leitura: o editor, e quem está ativo e enxerga aquele dia (mesmo horizonte da leitura de registros)
drop policy if exists ordem_do_dia_ler on ordem_do_dia;
create policy ordem_do_dia_ler on ordem_do_dia for select to authenticated using (
  sou_editor() or exists (
    select 1 from usuarios u join niveis n on n.id = u.nivel_id
    where u.id = auth.uid() and u.ativo
      and (n.horizonte_meses is null
           or ordem_do_dia.data <= (hoje_brasil() + make_interval(months => n.horizonte_meses))::date)
  )
);
drop policy if exists ordem_do_dia_editar on ordem_do_dia;
create policy ordem_do_dia_editar on ordem_do_dia for all to authenticated using (sou_editor()) with check (sou_editor());

revoke all on ordem_do_dia from anon;
grant select, insert, update, delete on ordem_do_dia to authenticated;
grant all on ordem_do_dia to service_role;

-- ---------- versão ----------
insert into app_config (chave, valor) values ('versao_banco', '28')
  on conflict (chave) do update set valor = excluded.valor;
