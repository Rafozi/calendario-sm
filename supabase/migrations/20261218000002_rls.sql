create function hoje_brasil() returns date language sql stable as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

create function sou_editor() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select n.tipo = 'edicao' from usuarios u join niveis n on n.id = u.nivel_id
    where u.id = auth.uid() and u.ativo), false)
$$;

alter table niveis enable row level security;
alter table usuarios enable row level security;
alter table convites enable row level security;
alter table tipos_registro enable row level security;
alter table registros enable row level security;
alter table aniversarios enable row level security;

create policy niveis_ler on niveis for select to authenticated using (true);
create policy niveis_editar on niveis for update to authenticated using (sou_editor()) with check (sou_editor());

create policy usuarios_ler on usuarios for select to authenticated using (id = auth.uid() or sou_editor());
create policy usuarios_editar on usuarios for update to authenticated using (sou_editor()) with check (sou_editor());

create policy convites_editor on convites for all to authenticated using (sou_editor()) with check (sou_editor());

create policy tipos_ler on tipos_registro for select to authenticated using (true);
create policy tipos_editar on tipos_registro for all to authenticated using (sou_editor()) with check (sou_editor());

create policy aniversarios_editor on aniversarios for all to authenticated using (sou_editor()) with check (sou_editor());

create policy registros_ler on registros for select to authenticated using (
  sou_editor() or exists (
    select 1 from usuarios u join niveis n on n.id = u.nivel_id
    where u.id = auth.uid() and u.ativo
      and (n.horizonte_meses is null
           or registros.data <= (hoje_brasil() + make_interval(months => n.horizonte_meses))::date)
      and (registros.status is null
           or registros.status = 'confirmado'
           or (registros.status = 'pendente' and n.ve_nao_confirmados))
  )
);
create policy registros_inserir on registros for insert to authenticated with check (sou_editor());
create policy registros_atualizar on registros for update to authenticated using (sou_editor()) with check (sou_editor());
create policy registros_excluir on registros for delete to authenticated using (sou_editor());
